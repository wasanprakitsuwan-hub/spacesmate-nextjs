/**
 * Resolve a /property URL and mint a clean slug for a new listing.
 *
 * Works before and after supabase/migrations/20261213_clean_listing_slugs.sql:
 *
 *   Before: the row's slug is still the coded one. The clean URL is served
 *   from the map in lib/clean-slugs.ts, and the coded URL 308s to it.
 *   After: the row's slug is the clean one and previous_slugs holds the
 *   coded one, so the same 308 keeps working if the map is ever removed.
 *   A later rename records the old slug in previous_slugs (see the admin PATCH).
 *
 * Nothing here writes. allocateListingSlug only reads which slugs are taken.
 */
import { cache } from 'react'
import { permanentRedirect } from 'next/navigation'
import { getPropertyBySlug } from '@/lib/property-data'
import { createServerClient } from '@/lib/supabase'
import type { CleanSlugInput } from '@/lib/clean-slugs'
import {
  CLEAN_SLUG_BY_DB,
  EXTRA_SLUG_ALIASES,
  dbSlugForPublic,
  isSafeListingSlug,
  listingPropertyPath,
  isCommercialBuilding,
  projectGroupKey,
  proposeCleanSlug,
  publicListingSlug,
  reservedListingSlugs,
  uniqueSlug,
} from '@/lib/clean-slugs'

export type ResolvedListing =
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | { kind: 'listing'; raw: any; publicSlug: string }
  | { kind: 'demo' }
  | { kind: 'missing' }

type SupabaseLike = ReturnType<typeof createServerClient>

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function activeBySlug(slug: string): Promise<any | null> {
  try {
    const { data, error } = await createServerClient()
      .from('properties')
      .select('*')
      .eq('slug', slug)
      .eq('listing_status', 'active')
      .maybeSingle()
    if (error || !data) return null
    return data
  } catch {
    return null
  }
}

async function findByPreviousSlug(requested: string): Promise<string | null> {
  try {
    const { data, error } = await createServerClient()
      .from('properties')
      .select('slug')
      .contains('previous_slugs', [requested])
      .eq('listing_status', 'active')
      .limit(1)
    if (error || !data?.length) return null
    const slug = String((data[0] as { slug?: string }).slug || '')
    return slug || null
  } catch {
    return null
  }
}

export const resolveListingSlug = cache(async (requested: string): Promise<
  ResolvedListing | { kind: 'redirect'; to: string }
> => {
  if (!requested || !isSafeListingSlug(requested)) return { kind: 'missing' }

  const direct = await activeBySlug(requested)
  if (direct) {
    const pub = publicListingSlug(String(direct.slug || requested))
    if (pub !== requested && isSafeListingSlug(pub)) return { kind: 'redirect', to: pub }
    return { kind: 'listing', raw: direct, publicSlug: pub }
  }

  const viaClean = dbSlugForPublic(requested)
  if (viaClean) {
    const row = await activeBySlug(viaClean)
    if (row) {
      const pub = publicListingSlug(String(row.slug || viaClean))
      if (pub !== requested && isSafeListingSlug(pub)) return { kind: 'redirect', to: pub }
      return { kind: 'listing', raw: row, publicSlug: requested }
    }
    // Known clean URL, but the row could not be read. Do not fall through to
    // the old demo page that happens to share this path.
    return { kind: 'missing' }
  }

  const renamed = CLEAN_SLUG_BY_DB[requested]
  if (renamed && renamed !== requested && isSafeListingSlug(renamed)) {
    return { kind: 'redirect', to: renamed }
  }

  const aliasDb = EXTRA_SLUG_ALIASES[requested]
  if (aliasDb) {
    const pub = publicListingSlug(aliasDb)
    if (pub !== requested && isSafeListingSlug(pub)) return { kind: 'redirect', to: pub }
  }

  const previous = await findByPreviousSlug(requested)
  if (previous) {
    const pub = publicListingSlug(previous)
    if (pub !== requested && isSafeListingSlug(pub)) return { kind: 'redirect', to: pub }
  }

  if (getPropertyBySlug(requested)) return { kind: 'demo' }
  return { kind: 'missing' }
})

/** 308 when this URL is an old slug. Otherwise the same result the page renders. */
export async function redirectLegacyPropertySlug(slug: string, locale: 'th' | 'en'): Promise<ResolvedListing> {
  const resolved = await resolveListingSlug(slug)
  if (resolved.kind === 'redirect') permanentRedirect(listingPropertyPath(resolved.to, locale))
  return resolved
}

/**
 * Clean slug for a brand-new listing. Reads which slugs are already used
 * (database rows, plus the planned clean URLs) and appends -2, -3, … only
 * when the base is taken.
 */
export async function allocateListingSlug(input: CleanSlugInput): Promise<string> {
  const shared = await sharesAProject(input)
  const base = proposeCleanSlug({ ...input, sharedProject: shared })
  const taken = reservedListingSlugs()
  try {
    const supabase = createServerClient()
    const { data } = await supabase.from('properties').select('slug').limit(5000)
    for (const row of data ?? []) {
      if (row.slug) taken.add(String(row.slug))
    }
    const prev = await supabase.from('properties').select('previous_slugs').limit(5000)
    if (!prev.error) {
      for (const row of prev.data ?? []) {
        const list = (row as { previous_slugs?: string[] | null }).previous_slugs
        if (Array.isArray(list)) for (const s of list) if (s) taken.add(s)
      }
    }
  } catch {
    // The reserved clean URLs are still protected. A database miss must not
    // mint a slug that the migration is about to give to an existing listing.
  }
  return uniqueSlug(base, taken)
}

/**
 * A house or an office gets a project page only when another active listing
 * already resolves to the same building. A condo always does, so this returns
 * false and the condo path ignores the flag. House slugs still carry bedrooms
 * either way. A shophouse never shares.
 */
async function sharesAProject(input: CleanSlugInput): Promise<boolean> {
  const t = String(input.propertyType || '').toLowerCase()
  if (t !== 'house' && t !== 'office') return false
  if (isCommercialBuilding(input)) return false
  try {
    const { data, error } = await createServerClient()
      .from('properties')
      .select('title_th, title_en, property_type, district, province, address_th, property_name_id')
      .eq('listing_status', 'active')
      .limit(5000)
    if (error || !data) return false
    const key = projectGroupKey(input)
    return data.some(row => projectGroupKey({
      titleTh: row.title_th as string,
      titleEn: row.title_en as string,
      propertyType: row.property_type as string,
      district: row.district as string,
      province: row.province as string,
      address: row.address_th as string,
      propertyNameId: row.property_name_id as string | null,
    }) === key)
  } catch {
    return false
  }
}

/**
 * When an admin changes a slug, keep the old one redirecting.
 * No-op until the previous_slugs column exists, so a save still works
 * before the migration has been run.
 */
export async function attachPreviousSlug(
  supabase: SupabaseLike,
  id: string,
  update: Record<string, unknown>,
): Promise<void> {
  const next = update.slug
  if (typeof next !== 'string' || !next) return
  const read = await supabase.from('properties').select('slug, previous_slugs').eq('id', id).maybeSingle()
  if (read.error || !read.data) return
  const current = String((read.data as { slug?: string }).slug || '')
  if (!current || current === next) return
  const prevRaw = (read.data as { previous_slugs?: string[] | null }).previous_slugs
  const prev = Array.isArray(prevRaw) ? prevRaw.filter(Boolean) : []
  if (!prev.includes(current)) update.previous_slugs = [...prev, current]
}
