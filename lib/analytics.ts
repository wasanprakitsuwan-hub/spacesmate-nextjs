/**
 * SpacesMate analytics: one helper for every event.
 *
 * trackEvent() sends the same event to:
 *   - GA4, through gtag (Consent Mode decides what Google may store)
 *   - the Meta pixel, for the events in META_MAP, only if the pixel was
 *     loaded, which happens only with marketing consent
 *   - Vercel Web Analytics, as a cookieless custom event
 *
 * Never pass a name, phone number, email or LINE ID. As a safety net, keys
 * that look like personal data are dropped before anything is sent.
 */
import { track as vercelTrack } from '@vercel/analytics'
import '@/lib/tracking-config'   // Window typings

const META_MAP: Record<string, string> = {
  listing_submit:     'Lead',
  manage_lead_submit: 'Lead',
  sign_up:            'CompleteRegistration',
  purchase:           'Purchase',
  line_click:         'Contact',
}

const PII_KEY = /(^|_)(name|first_name|last_name|full_name|phone|tel|email|line_id|contact_line|contact_phone|contact_name)$/i

type Params = Record<string, unknown>

export function trackEvent(eventName: string, params: Params = {}) {
  if (typeof window === 'undefined') return

  const p: Params = { page_path: window.location.pathname }
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || PII_KEY.test(k)) continue
    p[k] = v
  }

  // GA4. window.gtag exists only on the live site (see ConsentDefaults).
  window.gtag?.('event', eventName, p)

  // Meta. window.fbq exists only once marketing consent was given.
  const meta = META_MAP[eventName]
  if (meta && window.fbq) {
    const fb: Params = { content_name: eventName }
    if (typeof p.value === 'number') fb.value = p.value
    if (typeof p.currency === 'string') fb.currency = p.currency
    // One id for the browser pixel and the server copy, so Meta counts the
    // event once (deduplication on event_name + event_id).
    const eventId = newEventId()
    window.fbq('track', meta, fb, { eventID: eventId })
    sendServerCopy(meta, eventId, fb)
  }

  // Vercel accepts flat string / number / boolean values only.
  if (window.__smTrack) {
    const flat: Record<string, string | number | boolean> = {}
    for (const [k, v] of Object.entries(p)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') flat[k] = v
    }
    try { vercelTrack(eventName, flat) } catch { /* never break the page for analytics */ }
  }
}

/** Alias matching the tracking spec's name. */
export const track = trackEvent

/**
 * GA4 client id from the `_ga` cookie (`GA1.1.123.456` → `123.456`).
 *
 * Sent with checkout so the webhook's Measurement Protocol hit can join the
 * same browser. Absent when analytics cookies were never stored — the server
 * then uses its own stand-in id and the hit still counts, just not on this
 * session.
 */
export function readGaClientId(): string | undefined {
  if (typeof document === 'undefined') return
  const raw = document.cookie.split('; ').find(c => c.startsWith('_ga='))?.split('=').slice(1).join('=')
  if (!raw) return
  try {
    const parts = decodeURIComponent(raw).split('.')
    if (parts.length >= 4 && /^\d{1,20}$/.test(parts[2]) && /^\d{1,20}$/.test(parts[3])) {
      return `${parts[2]}.${parts[3]}`
    }
  } catch { /* a malformed cookie is not an id */ }
  return
}

export type UploadFailReason = 'too_large' | 'network' | 'server' | 'unsupported_format'

/** Map a photo-upload error onto the four reasons GA4 is given. Never the raw text. */
export function classifyUploadFailure(message: string, status?: number): UploadFailReason {
  const m = (message || '').toLowerCase()
  if (
    status === 0 || status === 408 ||
    /failed to fetch|networkerror|network request failed|load failed|timeout|aborted|could not connect/.test(m)
  ) return 'network'
  // "30 MB" covers the Thai size error from the upload route ("รูปภาพใหญ่เกิน 30 MB")
  // without putting Thai text in this module (the English-coverage check).
  if (status === 413 || /too large|payload too large|entity too large|file size|\d+\s*mb\b/.test(m)) return 'too_large'
  if (/unsupported|invalid image|input buffer|mime type|file type|filetype|heic/.test(m)) return 'unsupported_format'
  return 'server'
}

/**
 * A listing save or publish that did not go through.
 *
 * Reasons are a short fixed set: network, server, unauthorized, no_slot,
 * phone_used, free_review, email_unverified. The raw API text is dropped —
 * it can carry a database message, and it is never what we want in GA4.
 */
export function classifyListingFailure(input: { error?: unknown; status?: number; thrown?: unknown }): string {
  const code = typeof input.error === 'string' ? input.error : ''
  if (code === 'no_slot' || code === 'phone_used' || code === 'free_review' || code === 'email_unverified') return code
  const thrownMsg = input.thrown instanceof Error
    ? input.thrown.message
    : typeof input.thrown === 'string' ? input.thrown : ''
  const blob = `${code} ${thrownMsg}`.toLowerCase()
  if (
    input.status === 0 ||
    /failed to fetch|networkerror|network request failed|load failed|aborted|could not connect/.test(blob)
  ) return 'network'
  if (/\bno_slot\b/.test(blob)) return 'no_slot'
  if (/\bphone_used\b/.test(blob)) return 'phone_used'
  if (/\bfree_review\b/.test(blob)) return 'free_review'
  if (input.status === 401 || input.status === 403) return 'unauthorized'
  if (input.status === 402) return 'no_slot'
  return 'server'
}

function newEventId(): string {
  try { return crypto.randomUUID() } catch { return `${Date.now()}-${Math.random().toString(36).slice(2)}` }
}

/**
 * Meta Conversions API, browser → /api/meta/event → Meta.
 *
 * Only ever called next to a pixel event, and the pixel loads only with
 * marketing consent, so the server copy exists for exactly the visitors the
 * pixel already covers. It recovers events the pixel loses to ad blockers and
 * iOS browser limits. Visitors who declined or ignored the banner send
 * nothing to Meta from either side (PDPA; privacy policy section 2).
 */
function sendServerCopy(event: string, eventId: string, data: Params) {
  try {
    const cookie = (name: string) => document.cookie.split('; ').find(c => c.startsWith(name + '='))?.split('=')[1]
    const body = JSON.stringify({
      event, event_id: eventId, url: window.location.href,
      value: data.value, currency: data.currency, content_name: data.content_name,
      fbp: cookie('_fbp'), fbc: cookie('_fbc'),
    })
    if (navigator.sendBeacon) navigator.sendBeacon('/api/meta/event', new Blob([body], { type: 'application/json' }))
    else void fetch('/api/meta/event', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true })
  } catch { /* never break the page for analytics */ }
}
