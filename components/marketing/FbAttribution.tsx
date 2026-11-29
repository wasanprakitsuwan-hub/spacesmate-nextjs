'use client'

import { useEffect } from 'react'
import { readConsent, onConsentChange } from '@/lib/consent'
import { captureAttribution, dropClickId } from '@/lib/funnel'

const PASS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const

/**
 * Keeps the ad's UTM tags (and fbclid, with marketing consent) for the listing,
 * and carries the UTM tags on to /list-your-property/new in the URL, so the
 * form page reports the same campaign in GA4.
 */
export default function FbAttribution() {
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search)
    const carry = new URLSearchParams()
    for (const k of PASS) { const v = qs.get(k); if (v) carry.set(k, v) }
    if ([...carry.keys()].length) {
      document.querySelectorAll<HTMLAnchorElement>('a[href^="/list-your-property/new"]').forEach(a => {
        const u = new URL(a.getAttribute('href') || '', window.location.origin)
        carry.forEach((v, k) => { if (!u.searchParams.has(k)) u.searchParams.set(k, v) })
        a.setAttribute('href', u.pathname + u.search + u.hash)
      })
    }
    captureAttribution(readConsent()?.marketing === true)
    return onConsentChange(c => {
      if (c?.marketing) captureAttribution(true)
      else dropClickId()
    })
  }, [])
  return null
}
