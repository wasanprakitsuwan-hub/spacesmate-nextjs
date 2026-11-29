'use client'

import { useEffect } from 'react'
import { createBrowserClient } from '@/lib/supabase'
import { captureSignupSource, readSignupSource } from '@/lib/funnel'

/**
 * Where a new owner came from, saved on their account once (Founder, 29 Nov
 * 2026: which channel brings owners — Instagram, Facebook Page, groups, ads,
 * LINE).
 *
 * Mounted on every page. On each visit it remembers the latest tagged or
 * referred arrival in this browser (lib/funnel captureSignupSource). When a
 * signed-in session appears it sends that to /api/owner/attribution, which
 * keeps it only for an account made in the last two days and only once, so an
 * old account is never re-labelled by a later visit.
 */
export default function SignupAttribution() {
  useEffect(() => {
    captureSignupSource()
    const supabase = createBrowserClient()
    let sent = false
    const send = async (token: string | undefined, uid: string | undefined) => {
      if (sent || !token || !uid) return
      const flag = `sm_signup_src_sent:${uid}`
      try { if (localStorage.getItem(flag)) return } catch { /* storage blocked */ }
      sent = true
      try {
        const r = await fetch('/api/owner/attribution', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ attribution: readSignupSource() }),
        })
        const d = await r.json().catch(() => ({}))
        // Saved, already saved, or too old to label: never ask again from here.
        if (r.ok && d.done) { try { localStorage.setItem(flag, '1') } catch {} }
      } catch { sent = false }
    }
    supabase.auth.getSession().then(({ data: { session } }) => send(session?.access_token, session?.user?.id))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      send(session?.access_token, session?.user?.id)
    })
    return () => subscription.unsubscribe()
  }, [])
  return null
}
