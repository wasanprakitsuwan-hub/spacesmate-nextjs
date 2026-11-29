import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase'
import { requireAuth, isErr } from '@/lib/auth-guard'
import { deriveChannel } from '@/lib/signup-channel'

/**
 * Save where a new account came from (components/marketing/SignupAttribution).
 *
 * Written once, and only for an account made in the last two days, so a visit
 * months later cannot re-label an old owner. `done: true` tells the browser to
 * stop sending, whether this call saved it, it was saved already, or the
 * account is too old to label.
 */
const KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'referrer', 'landing', 'landed_at'] as const
const WINDOW_MS = 2 * 86400_000

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (isErr(auth)) return auth

  const body = await req.json().catch(() => ({}))
  const raw = body?.attribution && typeof body.attribution === 'object' ? body.attribution as Record<string, unknown> : {}
  const clean: Record<string, string> = {}
  for (const k of KEYS) {
    const v = raw[k]
    if (typeof v === 'string' && v) clean[k] = v.slice(0, 200)
  }

  const supabase = createServerClient()
  const { data: profile, error } = await supabase
    .from('user_profiles')
    .select('created_at, signup_attribution')
    .eq('id', auth.id)
    .maybeSingle()
  // Column missing (migration not run): try again on a later visit.
  if (error) return NextResponse.json({ done: false })
  if (!profile || profile.signup_attribution) return NextResponse.json({ done: true })
  if (Date.now() - new Date(profile.created_at as string).getTime() > WINDOW_MS) return NextResponse.json({ done: true })

  const value = { ...clean, channel: deriveChannel(clean) }
  const { error: upErr } = await supabase
    .from('user_profiles')
    .update({ signup_attribution: value })
    .eq('id', auth.id)
    .is('signup_attribution', null)
  if (upErr) {
    console.error('[attribution] save failed —', upErr.message)
    return NextResponse.json({ done: false })
  }
  return NextResponse.json({ done: true })
}
