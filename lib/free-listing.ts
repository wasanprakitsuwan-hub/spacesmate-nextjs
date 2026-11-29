import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Free first listing (Founder, 29 Nov 2026).
 *
 * Every account created from the launch onward gets its first listing free for
 * 3 months, with no code. The 3 months start when that listing is first
 * published. One per account (unique index on listing_slots.user_id for
 * source = 'welcome') and one per phone number (welcome_phone, written at first
 * publish). Further listings are paid. When the 3 months end unpaid the listing
 * is paused (listing_status 'expired', kept) and the owner extends it with any
 * normal package.
 *
 * The switch and the launch date live in site_settings 'free_first_listing',
 * written by the 20261129a migration the moment it runs. Without that row the
 * offer is off, so nothing is given away before the Founder launches it.
 */
export type FreeListingConfig = {
  enabled: boolean
  /** Accounts created at or after this get the free listing. */
  since: string | null
  /** Length of the free term, from first publish. */
  days: number
}

export const FREE_LISTING_DEFAULT_DAYS = 90
/** The reminder goes out this many days before the free term ends. */
export const FREE_LISTING_REMINDER_DAYS = 14

const OFF: FreeListingConfig = { enabled: false, since: null, days: FREE_LISTING_DEFAULT_DAYS }

export async function getFreeListingConfig(supabase: SupabaseClient): Promise<FreeListingConfig> {
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'free_first_listing')
      .maybeSingle()
    if (error || !data?.value) return OFF
    const v = data.value as Record<string, unknown>
    const since = typeof v.since === 'string' && !Number.isNaN(Date.parse(v.since)) ? v.since : null
    const days = Number(v.days)
    return {
      enabled: v.enabled === true && !!since,
      since,
      days: Number.isFinite(days) && days > 0 && days <= 366 ? Math.round(days) : FREE_LISTING_DEFAULT_DAYS,
    }
  } catch {
    return OFF
  }
}

/**
 * A Thai phone number as digits, national form: "+66 81-234 5678" and
 * "081 234 5678" both become "0812345678". Null when too short to be a number.
 */
export function normalisePhone(raw: string | null | undefined): string | null {
  if (!raw) return null
  let d = String(raw).replace(/\D/g, '')
  if (d.startsWith('66') && d.length >= 10) d = '0' + d.slice(2)
  return d.length >= 9 ? d : null
}

/**
 * For server pages that advertise the offer. Any failure reads as off.
 * Vercel previews (which share the live database, where the offer stays off
 * until launch) advertise it as on, so the Founder can review the launch pages.
 * Display only: claiming the free slot reads getFreeListingConfig directly.
 */
export async function isFreeListingOn(): Promise<boolean> {
  if (process.env.VERCEL_ENV === 'preview') return true
  try {
    const { createServerClient } = await import('@/lib/supabase')
    return (await getFreeListingConfig(createServerClient())).enabled
  } catch {
    return false
  }
}
