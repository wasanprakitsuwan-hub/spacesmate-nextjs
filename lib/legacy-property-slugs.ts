/**
 * Old listing URLs that must not be their own indexed pages.
 *
 * lib/property-data.ts is a hardcoded demo catalogue. The property route still
 * renders it, with a self-pointing canonical, whenever the slug is not an
 * active database row. Several of those slugs are the same room as a live
 * listing under a newer URL, so Google indexed both. The demo pages also link
 * to each other, which is how the old URLs keep getting discovered.
 *
 * Two ways a request is resolved, in order:
 *
 *   1. An entry in LEGACY_LISTINGS. The old static slugs do not contain the
 *      id of the live slug (pasuk-palace-apartment-bang-na vs
 *      pasuk-palace-nvo1o), so the pairing has to be written down. `suffix`
 *      is the stable id the generators append (nvo1o, condo-bmc97 → bmc97).
 *      The redirect target is whichever active row still ends with that id,
 *      so renaming the readable part of the slug does not leave a 308 pointed
 *      at a dead URL. `fallback` is the sitemap slug on the day the entry was
 *      added, used only when that lookup finds nothing.
 *
 *   2. Any other miss whose trailing token looks like a generated id
 *      (5–12 letters or digits) and matches exactly one active row. That is
 *      what makes a later rename redirect: the previous slug still ends with
 *      the same id. Zero matches or several matches do not redirect. A demo
 *      page that is not in the map is never guessed at, even if its last
 *      word would match.
 *
 * A demo slug with no live equivalent is absent from the map and is not
 * guessed. The property page answers noindex for those, and does not link
 * them to each other.
 *
 * This is config, not a table. Nothing here writes to Supabase.
 */
import { cache } from 'react'
import { permanentRedirect } from 'next/navigation'
import { getPropertyBySlug } from '@/lib/property-data'
import { createServerClient } from '@/lib/supabase'

export type LegacyListing = {
  /** Stable id kept when the readable part of the slug changes. */
  suffix: string
  /** Sitemap slug at the time this entry was added. */
  fallback: string
}

export const LEGACY_LISTINGS: Record<string, LegacyListing> = {
  // Demo catalogue → the live listing of the same room.
  'pasuk-palace-apartment-bang-na': {
    suffix: 'nvo1o',
    fallback: 'pasuk-palace-nvo1o',
  },
  'p-apartment-charan-37-mrt-bang-khun-non': {
    suffix: 'g0odx',
    fallback: 'p-apartment-for-rent-studio-unit-at-charansanitwong-37--g0odx',
  },
  'laidback-place-sukhumvit-71': {
    suffix: 'mr4d43l2',
    fallback: 'เลดแบ็ค-เพลส-ที่พักสุขุมวิท-71-mr4d43l2',
  },
  'bannai-ratchada-soi-5-mrt-soonwatthanatham': {
    suffix: 'efa24722',
    fallback: 'บ้านใน-รัชดา-ซอย5-efa24722',
  },
  'metro-luxe-rama-4-unit-314-119-rent-bts-ekkamai': {
    suffix: 'bmc97',
    fallback: 'for-rent-metro-luxe-rama-4-flr-6-near-bts-thong-lor/condo-bmc97',
  },
  // Same unit as the old Thai-stripped slug below (floor 7, room 318/154).
  'metro-luxe-rama-4-unit-318-154-rent-bts-ekkamai': {
    suffix: 'mqzfhp7r',
    fallback: 'เช่าคอนโด-metro-luxe-rama-4-ชั้น-7-ห้องใหม่-mqzfhp7r',
  },
  'domethong-apartment-bts-yaek-kor-por-or-sai-mai': {
    suffix: 'fecvp',
    fallback: 'domethong-apartment-for-rent-near-bts-kor-por-or-fecvp',
  },
  'office-p-park-residence-on-nut-suvarnabhumi': {
    suffix: 'mr4lvzow',
    fallback: 'fully-furnish-office-for-rent-p-park-residence-onnut-suvarnhabhumi-mr4lvzow',
  },
  // Same building (ST Apartment, ซ.ราชพัสดุ, Dusit). The demo was a daily rate;
  // the live listing is the monthly one in the sitemap.
  'st-apartment-daily-rental-sriyan': {
    suffix: 'mrkpl8kz',
    fallback: 'เอสที-อพาร์ทเม้นท์-mrkpl8kz',
  },

  // Previously hardcoded in next.config.js. Thai titles used to be stripped
  // out of the slug; these are the broken URLs that were rebuilt, keeping the
  // original id. The destination is looked up, not frozen.
  '-71-mr4d43l2': {
    suffix: 'mr4d43l2',
    fallback: 'เลดแบ็ค-เพลส-ที่พักสุขุมวิท-71-mr4d43l2',
  },
  '--mr4cgxgy': {
    suffix: 'mr4cgxgy',
    fallback: 'ให้เช่า-คอนโด-ลุมพินี-เพลส-สวนพลู-สาทร-mr4cgxgy',
  },
  '-metro-luxe-rama-4-7-318154-bts-2819--mqzfhp7r': {
    suffix: 'mqzfhp7r',
    fallback: 'เช่าคอนโด-metro-luxe-rama-4-ชั้น-7-ห้องใหม่-mqzfhp7r',
  },
}

/** The id is its own token at the end of a segment, not a substring of a longer id. */
export function slugHasStableSuffix(slug: string, suffix: string): boolean {
  if (!suffix) return false
  return slug === suffix || slug.endsWith('-' + suffix) || slug.endsWith('/' + suffix)
}

/** Reject anything that would make the Location header leave the site. */
export function isSafeListingSlug(slug: string): boolean {
  return !!slug
    && slug.length < 300
    && !slug.startsWith('/')
    && !slug.includes('..')
    && !slug.includes('\\')
    && !slug.includes('://')
    && !/[?#\s]/.test(slug)
}

/**
 * Trailing generated id, for a slug that is no longer the row's current one.
 *
 * Five characters is the shortest id the admin form generates. Shorter
 * tokens are words (na, rent). The caller still requires exactly one active
 * row, so a shared ending does not redirect.
 */
export function trailingListingId(slug: string): string | null {
  const segment = slug.split('/').pop() ?? ''
  const token = segment.split('-').pop() ?? ''
  if (!/^[a-z0-9]{5,12}$/.test(token)) return null
  return token
}

/**
 * The slug to 308 to, or null to leave the request alone.
 * `liveSlugs` is whatever the active-row lookup returned; the caller decides
 * what "active" means (listing_status = active, the same filter as the sitemap).
 */
export function chooseLegacyTarget(
  entry: { suffix: string; fallback: string },
  liveSlugs: string[],
  requested: string,
): string | null {
  const matches = Array.from(new Set(
    liveSlugs.filter(s => isSafeListingSlug(s) && slugHasStableSuffix(s, entry.suffix) && s !== requested),
  ))
  if (matches.length === 1) return matches[0]
  if (entry.fallback && isSafeListingSlug(entry.fallback) && entry.fallback !== requested) {
    return entry.fallback
  }
  return null
}

export function legacyPropertyPath(slug: string, locale: 'th' | 'en'): string {
  // Node rejects a Location header that contains raw Thai (ERR_INVALID_CHAR),
  // which turned these redirects into 500s. Encode each segment; the slash
  // between a building and its unit stays a slash.
  const encoded = slug.split('/').map(segment => encodeURIComponent(segment)).join('/')
  return `${locale === 'en' ? '/en' : ''}/property/${encoded}`
}

const findActiveSlugsBySuffix = cache(async (suffix: string): Promise<string[]> => {
  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('properties')
    .select('slug')
    .eq('listing_status', 'active')
    .or(`slug.ilike.%-${suffix},slug.ilike.%/${suffix},slug.eq.${suffix}`)
    .limit(20)
  if (error) throw new Error(error.message)
  return (data ?? []).map(row => String(row.slug ?? '')).filter(Boolean)
})

/**
 * 308 to the live listing, when this slug is an old URL for one.
 * No-op when the slug should be rendered (or 404) as itself.
 * permanentRedirect throws; do not catch it.
 */
export async function redirectLegacyPropertySlug(slug: string, locale: 'th' | 'en'): Promise<void> {
  const mapped = LEGACY_LISTINGS[slug]
  // An unmapped demo page is noindex. Do not guess a target for it.
  if (!mapped && getPropertyBySlug(slug)) return

  const suffix = mapped?.suffix ?? trailingListingId(slug)
  const entry = mapped ?? (suffix ? { suffix, fallback: '' } : null)
  if (!entry || !/^[a-z0-9]+$/.test(entry.suffix)) return

  let live: string[] = []
  try {
    live = await findActiveSlugsBySuffix(entry.suffix)
  } catch {
    live = []
  }
  const target = chooseLegacyTarget(entry, live, slug)
  if (!target) return
  permanentRedirect(legacyPropertyPath(target, locale))
}
