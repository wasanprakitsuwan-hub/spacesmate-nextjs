import { createHash, randomBytes } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Accounts the admin makes for an owner, and the link that hands them over
 * (Founder, 1 Dec 2026).
 *
 * The admin lists a room for an owner who agreed to it, by the owner's email.
 * If that email has no account, one is made with no password. Every email we
 * then send that owner carries a claim link: /claim?t=<token>. Opening it and
 * choosing a password is "claiming" the account. After that it is an ordinary
 * owner account.
 *
 * Tokens: 32 random bytes, only the SHA-256 kept. Each email gets its own link,
 * valid for CLAIM_LINK_DAYS, so the day-0 email still works when the 14-day
 * reminder arrives. Claiming through any of them marks all of them used.
 */
export const CLAIM_LINK_DAYS = 180

export function hashClaimToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** A fresh claim link for this account, or null if it could not be stored. */
export async function newClaimLink(
  supabase: SupabaseClient,
  userId: string,
  opts: { siteUrl: string; next?: string },
): Promise<string | null> {
  const token = randomBytes(32).toString('base64url')
  const { error } = await supabase.from('owner_claim_tokens').insert({
    token_hash: hashClaimToken(token),
    user_id: userId,
    expires_at: new Date(Date.now() + CLAIM_LINK_DAYS * 86400_000).toISOString(),
  })
  if (error) {
    console.error('[owner-claim] storing the link failed —', error.message)
    return null
  }
  const next = opts.next && safeNext(opts.next) ? `&next=${encodeURIComponent(opts.next)}` : ''
  return `${opts.siteUrl}/claim?t=${token}${next}`
}

/** Only a path on this site: no scheme, no host, no "//evil.com". */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || typeof next !== 'string') return null
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null
  return next.slice(0, 300)
}

/**
 * Still waiting to be claimed: made by the admin, never claimed, never signed
 * in. An owner who got in another way (Google with the same address, or
 * "forgot password") counts as claimed. Any doubt reads as claimed, so nobody
 * who already has the account is sent a "set your password" link.
 */
export async function isUnclaimed(supabase: SupabaseClient, userId: string | null): Promise<boolean> {
  if (!userId) return false
  try {
    const { data: profile, error } = await supabase
      .from('user_profiles')
      .select('listed_by_admin_at, claimed_at')
      .eq('id', userId)
      .maybeSingle()
    if (error || !profile?.listed_by_admin_at || profile.claimed_at) return false
    const { data, error: uErr } = await supabase.auth.admin.getUserById(userId)
    if (uErr || !data?.user) return false
    return !data.user.last_sign_in_at
  } catch {
    return false
  }
}

/** A claim link for an owner who still needs one, else null. */
export async function claimLinkIfUnclaimed(
  supabase: SupabaseClient,
  userId: string | null,
  opts: { siteUrl: string; next?: string },
): Promise<string | null> {
  if (!userId || !(await isUnclaimed(supabase, userId))) return null
  return newClaimLink(supabase, userId, opts)
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function cleanEmail(raw: unknown): string | null {
  const e = String(raw ?? '').trim().toLowerCase()
  return EMAIL_RE.test(e) && e.length <= 254 ? e : null
}

export type OwnerLookup =
  | { ok: true; userId: string; created: boolean }
  | { ok: false; error: 'not_owner_account' | 'migration_missing' | 'create_failed'; detail?: string }

/**
 * The owner account for this email: the existing one, or a new one with no
 * password. An address that belongs to an admin or tenant account is refused,
 * so an admin cannot accidentally hang a listing on a staff login.
 */
export async function findOrCreateOwner(
  supabase: SupabaseClient,
  email: string,
  details: { name?: string | null; phone?: string | null },
): Promise<OwnerLookup> {
  // The column is the migration's canary: without it nothing below can record
  // that the admin made the account.
  const { error: colErr } = await supabase.from('user_profiles').select('listed_by_admin_at').limit(1)
  if (colErr) return { ok: false, error: 'migration_missing', detail: colErr.message }
  const { error: tokErr } = await supabase.from('owner_claim_tokens').select('token_hash').limit(1)
  if (tokErr) return { ok: false, error: 'migration_missing', detail: tokErr.message }

  const existing = await profileByEmail(supabase, email)
  if (existing) {
    if (existing.role !== 'landlord') return { ok: false, error: 'not_owner_account' }
    return { ok: true, userId: existing.id, created: false }
  }

  const meta = {
    full_name: details.name?.trim() || '',
    ...(details.phone ? { phone: details.phone } : {}),
    listed_by_admin: true,
  }
  // The address is ours to vouch for only because the owner gave it to us;
  // isOwnerVerified still asks for proof until they claim through the email.
  let { data, error } = await supabase.auth.admin.createUser({ email, email_confirm: true, user_metadata: meta })

  // "Database error creating new user": the auth trigger (handle_new_user)
  // refused the profile row, most often over the phone number. Try once more
  // without it; the phone stays on the listing.
  if (error && details.phone && /database error/i.test(error.message)) {
    const { phone: _p, ...noPhone } = meta as Record<string, unknown>
    ;({ data, error } = await supabase.auth.admin.createUser({ email, email_confirm: true, user_metadata: noPhone }))
  }

  if (error || !data?.user) {
    // The email already has a sign-in but no profile row (or the row's email
    // differs). generateLink returns that user without sending anything.
    const existingAuth = await authUserByEmail(supabase, email)
    if (existingAuth) {
      const again = await profileById(supabase, existingAuth)
      if (again && again.role !== 'landlord') return { ok: false, error: 'not_owner_account' }
      if (!again) {
        await supabase.from('user_profiles').upsert(
          { id: existingAuth, email, full_name: details.name?.trim() || '', role: 'landlord' },
          { onConflict: 'id', ignoreDuplicates: true },
        )
      }
      return { ok: true, userId: existingAuth, created: false }
    }
    console.error('[owner-claim] createUser failed —', error?.message)
    return { ok: false, error: 'create_failed', detail: error?.message }
  }

  const userId = data.user.id
  // The auth trigger (handle_new_user) writes the profile as a landlord. Upsert
  // in case it is slow or missing, then stamp it as admin-made.
  await supabase.from('user_profiles').upsert(
    { id: userId, email, full_name: details.name?.trim() || '', phone: details.phone || null, role: 'landlord' },
    { onConflict: 'id', ignoreDuplicates: true },
  )
  await supabase.from('user_profiles')
    .update({ listed_by_admin_at: new Date().toISOString() })
    .eq('id', userId)
  return { ok: true, userId, created: true }
}

async function profileById(supabase: SupabaseClient, id: string) {
  const { data } = await supabase.from('user_profiles').select('id, role').eq('id', id).maybeSingle()
  return (data as { id: string; role: string } | null) ?? null
}

/** The auth user id for an email, without sending any email. Null when there is none. */
async function authUserByEmail(supabase: SupabaseClient, email: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.auth.admin.generateLink({ type: 'magiclink', email })
    if (error) return null
    return data?.user?.id ?? null
  } catch {
    return null
  }
}

async function profileByEmail(supabase: SupabaseClient, email: string) {
  // ilike for case, with its wildcards escaped so "a_b@x.com" matches only itself.
  const pattern = email.replace(/[\\%_]/g, m => '\\' + m)
  const { data } = await supabase
    .from('user_profiles')
    .select('id, role')
    .ilike('email', pattern)
    .limit(1)
  return (data?.[0] as { id: string; role: string } | undefined) ?? null
}
