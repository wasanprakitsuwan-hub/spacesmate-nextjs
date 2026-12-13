/**
 * Server-side GA4, through the Measurement Protocol.
 *
 * Browser events go through lib/analytics (gtag). The Stripe webhook has no
 * browser: a listing that goes live only after payment would never reach GA4
 * if the buyer closed the tab. This sends that hit directly.
 *
 * No-ops when GA4_API_SECRET is unset. Also no-ops off the live site unless
 * NEXT_PUBLIC_TRACKING_DEBUG=1, the same switch as lib/tracking-config, so a
 * preview deployment does not write into the live property by accident.
 *
 * Env the owner sets in Vercel (never committed, never read into the client):
 *   GA4_API_SECRET       Measurement Protocol API secret for stream G-QBQV320QXT
 *   GA4_MEASUREMENT_ID   optional override; defaults to the public GA_ID
 */
import { GA_ID, TRACKING_DEBUG } from '@/lib/tracking-config'

const PII_KEY = /(^|_)(name|first_name|last_name|full_name|phone|tel|email|line_id|contact_line|contact_phone|contact_name)$/i

export type ServerParams = Record<string, string | number | boolean | undefined>

/** The GA4 client id (`123.456` from the _ga cookie), or '' if it is not one. */
export function cleanGaClientId(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const v = raw.trim()
  return /^\d{1,20}\.\d{1,20}$/.test(v) ? v : ''
}

/** Stable stand-in when the browser cookie never reached the server. */
function fallbackClientId(userId?: string | null): string {
  const src = userId || 'anonymous'
  let h = 2166136261
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const n = h >>> 0
  return `${n}.${n % 1_000_000_000}`
}

export async function trackServerEvent(
  eventName: string,
  params: ServerParams = {},
  opts?: { clientId?: string | null; userId?: string | null },
): Promise<void> {
  const secret = process.env.GA4_API_SECRET
  const live = process.env.VERCEL_ENV === 'production'
  if (!secret || (!live && !TRACKING_DEBUG)) {
    // Loud enough to find in the function log, quiet on every preview request.
    if (!secret && (live || TRACKING_DEBUG)) {
      console.info(`[ga4] ${eventName} not sent — GA4_API_SECRET is not set`)
    }
    return
  }

  const measurementId = process.env.GA4_MEASUREMENT_ID || GA_ID
  const clientId = cleanGaClientId(opts?.clientId) || fallbackClientId(opts?.userId)

  const eventParams: Record<string, string | number | boolean> = {}
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || PII_KEY.test(k)) continue
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') eventParams[k] = v
  }
  // A hit with no engagement time is dropped from some GA4 reports.
  if (eventParams.engagement_time_msec === undefined) eventParams.engagement_time_msec = 1
  // Shows the hit in DebugView on a preview that opted in.
  if (TRACKING_DEBUG) eventParams.debug_mode = 1

  const body: Record<string, unknown> = {
    client_id: clientId,
    events: [{ name: eventName, params: eventParams }],
  }
  // App user id, not an email. Joins server hits to a user in GA4 when set.
  if (opts?.userId) body.user_id = opts.userId

  try {
    const url =
      `https://www.google-analytics.com/mp/collect` +
      `?measurement_id=${encodeURIComponent(measurementId)}` +
      `&api_secret=${encodeURIComponent(secret)}`
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) console.error('[ga4] measurement protocol', eventName, res.status)
  } catch (err) {
    console.error('[ga4] measurement protocol failed', eventName, err instanceof Error ? err.message : err)
  }
}

/** A listing just became live, on a path with no browser. Never throws. */
export function trackListingPublishedServer(input: {
  listingId: string
  publishMethod: 'free' | 'paid'
  plan?: string | null
  source: string
  clientId?: string | null
  userId?: string | null
}): Promise<void> {
  return trackServerEvent('listing_published', {
    listing_id: input.listingId,
    publish_method: input.publishMethod,
    plan: input.plan || undefined,
    source: input.source,
  }, { clientId: input.clientId, userId: input.userId })
}
