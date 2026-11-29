import sharp from 'sharp'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Duplicate check for the free first listing (Founder, 29 Nov 2026).
 *
 * The free 3 months is one per account and one per phone number
 * (lib/slots claimSlotDetailed). Neither stops the same room coming back free
 * under a new email and a new number. This does, from two signs:
 *
 *   - photos: the listing's photos look like the photos of a listing that
 *     already had a free term on another account. Compared by a 256-bit
 *     difference hash. At least two photos must match (one, if the listing has only
 *     one), so a shared building facade alone is not enough. A re-upload, a
 *     resize, a phone re-save or a slight crop still matches;
 *   - room: same building (building page, or within 40 m on the map), same
 *     floor and the same size to within 1 m².
 *
 * A match does not refuse outright. The free slot is held, the listing is
 * marked for review (properties.free_review = 'pending') and the Founder
 * approves or rejects it in Admin › จัดการประกาศ. The owner can still publish
 * straight away with a paid package.
 *
 * The fingerprint is saved on the welcome slot when its free term starts, so
 * deleting the listing afterwards does not wipe the record.
 */

export type Spot = {
  building: string | null
  lat: number | null
  lng: number | null
  floor: number | null
  area: number | null
}

export type DuplicateCheck = {
  /** Null when nothing matched. */
  reason: 'photos' | 'room' | null
  /** The listing that had the free term already, when it still exists. */
  matchPropertyId: string | null
  hashes: string[]
  spot: Spot | null
}

/** Photos compared per listing. Reused photos are nearly always the first few. */
const MAX_PHOTOS = 12
/**
 * Hash size: 17×16 grey pixels → 16×16 = 256 bits. Tested 29 Nov 2026 on a
 * listing-style photo: our own upload re-encode differs by 23 bits, a phone
 * re-save of the site copy by 27, a 20 px crop by 26. Unrelated photos sit
 * near half the bits (128) apart.
 */
const HASH_W = 17
const HASH_H = 16
const HASH_BITS = (HASH_W - 1) * HASH_H
/** Bits that may differ for two hashes to count as one photo. */
const SAME_PHOTO_BITS = 40
/** Matching photos needed before a listing is held. */
const SAME_PHOTOS_NEEDED = 2
const SAME_BUILDING_METRES = 40

/** Only our own storage is fetched, never an address an owner typed. */
function isOwnStorage(url: string): boolean {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!base) return false
  try {
    const u = new URL(url)
    return u.origin === new URL(base).origin && u.pathname.startsWith('/storage/v1/object/public/')
  } catch {
    return false
  }
}

/** 256-bit difference hash as 64 hex characters, or null when the image cannot be read. */
async function dHash(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) })
    if (!res.ok) return null
    const len = Number(res.headers.get('content-length') || 0)
    if (len > 15_000_000) return null
    const buf = Buffer.from(await res.arrayBuffer())
    const px = await sharp(buf).rotate().greyscale().resize(HASH_W, HASH_H, { fit: 'fill' }).raw().toBuffer()
    let bits = ''
    for (let y = 0; y < HASH_H; y++) {
      for (let x = 0; x < HASH_W - 1; x++) bits += px[y * HASH_W + x] > px[y * HASH_W + x + 1] ? '1' : '0'
    }
    // A plain wall, a white image or a flat graphic hashes to almost all one
    // value and would match every other such image. It says nothing about the room.
    const ones = bits.split('').filter(b => b === '1').length
    if (ones < 40 || ones > HASH_BITS - 40) return null
    let hex = ''
    for (let i = 0; i < HASH_BITS; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16)
    return hex
  } catch {
    return null
  }
}

function bitsApart(a: string, b: string): number {
  if (a.length !== HASH_BITS / 4 || b.length !== HASH_BITS / 4) return HASH_BITS
  let n = 0
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16)
    while (x) { n += x & 1; x >>= 1 }
  }
  return n
}

export async function photoHashes(urls: unknown): Promise<string[]> {
  if (!Array.isArray(urls)) return []
  const own = urls.filter((u): u is string => typeof u === 'string' && isOwnStorage(u)).slice(0, MAX_PHOTOS)
  const hashes = await Promise.all(own.map(dHash))
  return Array.from(new Set(hashes.filter((h): h is string => !!h)))
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function spotOf(p: Record<string, unknown> | null | undefined): Spot | null {
  if (!p) return null
  const spot: Spot = {
    building: typeof p.property_name_id === 'string' ? p.property_name_id : null,
    lat: num(p.lat),
    lng: num(p.lng),
    floor: num(p.floor),
    area: num(p.area_sqm),
  }
  // Without floor and size there is nothing room-specific to compare.
  return spot.floor !== null && spot.area !== null ? spot : null
}

function metresApart(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = 6371000
  const dLat = ((bLat - aLat) * Math.PI) / 180
  const dLng = ((bLng - aLng) * Math.PI) / 180
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return 2 * r * Math.asin(Math.sqrt(h))
}

export function sameRoom(a: Spot, b: Spot): boolean {
  if (a.floor === null || b.floor === null || a.floor !== b.floor) return false
  if (a.area === null || b.area === null || Math.abs(a.area - b.area) > 1) return false
  if (a.building && b.building) return a.building === b.building
  if (a.lat !== null && a.lng !== null && b.lat !== null && b.lng !== null) {
    return metresApart(a.lat, a.lng, b.lat, b.lng) <= SAME_BUILDING_METRES
  }
  return false
}

/**
 * Compare one listing with every free term other accounts have had. Any
 * failure reads as "no match": the check must never stop an honest owner.
 */
export async function findFreeDuplicate(
  supabase: SupabaseClient,
  userId: string,
  listing: Record<string, unknown> | null,
): Promise<DuplicateCheck> {
  const hashes = await photoHashes(listing?.images)
  const spot = spotOf(listing)
  const none: DuplicateCheck = { reason: null, matchPropertyId: null, hashes, spot }
  try {
    const { data, error } = await supabase
      .from('listing_slots')
      .select('property_id, welcome_photo_hashes, welcome_spot')
      .eq('source', 'welcome')
      .neq('user_id', userId)
      .not('expires_at', 'is', null)
    if (error || !data) return none
    for (const row of data as Array<{ property_id: string | null; welcome_photo_hashes: string[] | null; welcome_spot: Spot | null }>) {
      const theirs = row.welcome_photo_hashes ?? []
      const same = hashes.filter(h => theirs.some(t => bitsApart(h, t) <= SAME_PHOTO_BITS)).length
      if (same > 0 && same >= Math.min(SAME_PHOTOS_NEEDED, hashes.length, theirs.length)) {
        return { ...none, reason: 'photos', matchPropertyId: row.property_id }
      }
      if (spot && row.welcome_spot && sameRoom(spot, row.welcome_spot)) {
        return { ...none, reason: 'room', matchPropertyId: row.property_id }
      }
    }
  } catch {
    return none
  }
  return none
}
