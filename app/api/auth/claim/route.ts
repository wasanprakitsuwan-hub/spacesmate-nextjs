import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase'
import { checkRate } from '@/lib/rate-limit'
import { hashClaimToken } from '@/lib/owner-claim'
import { TERMS_VERSION } from '@/lib/terms-consent'

export const runtime = 'nodejs'

/**
 * The claim link the admin-listed owner gets by email (lib/owner-claim).
 *
 * GET  ?t=<token>  → { ok, email } or { error: 'invalid' | 'used' | 'expired' }
 * POST { token, password, accepted, marketing }
 *                  → { ok, email }: password set, every link for the account
 *                    marked used, email counted as proven (it came through
 *                    the inbox), terms recorded. The page then signs in with
 *                    the new password.
 */
type TokenRow = { user_id: string; expires_at: string; used_at: string | null }

async function readToken(token: string) {
  if (!token || token.length < 20 || token.length > 100) return { error: 'invalid' as const }
  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('owner_claim_tokens')
    .select('user_id, expires_at, used_at')
    .eq('token_hash', hashClaimToken(token))
    .maybeSingle()
  if (error || !data) return { error: 'invalid' as const }
  const row = data as TokenRow
  if (row.used_at) return { error: 'used' as const }
  if (Date.parse(row.expires_at) < Date.now()) return { error: 'expired' as const }
  const { data: u } = await supabase.auth.admin.getUserById(row.user_id)
  if (!u?.user?.email) return { error: 'invalid' as const }
  return { row, email: u.user.email, supabase }
}

export async function GET(req: NextRequest) {
  const rl = checkRate(req, 'claim-read', 30, 15 * 60_000)
  if (!rl.allowed) return NextResponse.json({ error: 'too_many' }, { status: 429 })
  const r = await readToken(req.nextUrl.searchParams.get('t') ?? '')
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: 400 })
  return NextResponse.json({ ok: true, email: r.email })
}

export async function POST(req: NextRequest) {
  const rl = checkRate(req, 'claim-write', 10, 15 * 60_000)
  if (!rl.allowed) return NextResponse.json({ error: 'too_many' }, { status: 429 })

  const body = await req.json().catch(() => ({} as Record<string, unknown>))
  const password = String(body.password ?? '')
  if (password.length < 8 || password.length > 72) return NextResponse.json({ error: 'password' }, { status: 400 })
  if (body.accepted !== true) return NextResponse.json({ error: 'terms' }, { status: 400 })

  const r = await readToken(String(body.token ?? ''))
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: 400 })
  const { row, email, supabase } = r
  const now = new Date().toISOString()

  // Spend the link first, so two quick presses cannot both set a password.
  const { data: spent } = await supabase
    .from('owner_claim_tokens')
    .update({ used_at: now })
    .eq('token_hash', hashClaimToken(String(body.token)))
    .is('used_at', null)
    .select('user_id')
  if (!spent?.length) return NextResponse.json({ error: 'used' }, { status: 400 })

  const { error: pwErr } = await supabase.auth.admin.updateUserById(row.user_id, { password })
  if (pwErr) {
    // Give the link back so the owner can try again.
    await supabase.from('owner_claim_tokens').update({ used_at: null }).eq('token_hash', hashClaimToken(String(body.token)))
    console.error('[claim] setting the password failed —', pwErr.message)
    return NextResponse.json({ error: 'password', message: pwErr.message }, { status: 400 })
  }

  await Promise.all([
    supabase.from('owner_claim_tokens').update({ used_at: now }).eq('user_id', row.user_id).is('used_at', null),
    supabase.from('user_profiles').update({ claimed_at: now }).eq('id', row.user_id),
    // The link arrived in this inbox: the email is proven (lib/email-verify).
    supabase.from('owner_email_verification').upsert(
      { user_id: row.user_id, email, verified_at: now, code_hash: null, code_expires_at: null },
      { onConflict: 'user_id' },
    ),
    supabase.from('consent_records').insert({
      kind: 'signup_terms',
      subject_ref: row.user_id,
      user_id: row.user_id,
      notice_version: TERMS_VERSION,
      granted: { terms: true, privacy: true, marketing: body.marketing === true, source: 'claim' },
      action: 'granted',
    }),
  ]).catch(err => console.error('[claim] follow-up writes (non-fatal) —', err))

  return NextResponse.json({ ok: true, email })
}
