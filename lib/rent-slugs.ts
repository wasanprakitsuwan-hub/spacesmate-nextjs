/**
 * Slugs, labels and places for the /rent pages — pure, no database or React,
 * so client components, the dashboard and scripts can use them. The pages
 * themselves (listings, wording, indexing) are lib/rent-pages.ts.
 */
import type { PlaceList } from '@/lib/search-places'
import { stationLabel } from '@/lib/search-match'
import { slugify } from '@/lib/slug'
import { STATIONS, type Station } from '@/lib/stations'
import { LANDMARKS, type Landmark } from '@/lib/landmarks'

export type Locale = 'th' | 'en'

export const RADIUS_KM = 2
/**
 * Median rent on the owner guide still ignores a station with only one or two
 * rooms, so a single listing cannot set the number. Indexing does not use this.
 * A landing page is indexed from its own listing count — see isLandingIndexable.
 */
export const INDEX_MIN = 3

/**
 * Index an area or rent page when it has at least one active listing.
 * A page with none stays noindex. The sitemap reads the same flag.
 * A per-page noindex tick in the dashboard still wins over the count.
 */
export function isLandingIndexable(count: number, forcedNoindex?: boolean | null): boolean {
  return count >= 1 && forcedNoindex !== true
}

/**
 * Apartment landing pages lead with อพาร์ทเม้นท์. The shared template is one
 * string for every property type, so it cannot do that for apartments only
 * (the district template starts with เช่า). A per-page title still wins.
 */
export function apartmentLandingCopy(
  locale: Locale,
  place: string,
  mode: 'area' | 'near',
  count: number,
  priceFrom: number | null,
): { title: string; description: string; intro: string } {
  const price = priceFrom ? priceFrom.toLocaleString('en-US') : ''
  if (locale === 'en') {
    const title = mode === 'near' ? `Apartments near ${place}` : `Apartments in ${place}`
    const where = mode === 'near' ? `near ${place}` : `in ${place}`
    if (!count) {
      return {
        title,
        description: `Apartments ${where} on SpacesMate. Contact owners directly.`,
        intro: `No apartments are listed ${where} yet. Try a nearby area below.`,
      }
    }
    const priceBit = price ? `, from ฿${price}/month` : ''
    return {
      title,
      description: `Apartments ${where}: ${count} listing${count === 1 ? '' : 's'}${priceBit}. Compare photos and prices, and contact owners directly on SpacesMate.`,
      intro: `Apartments ${where}${priceBit}. Contact owners directly.`,
    }
  }
  const title = mode === 'near' ? `อพาร์ทเม้นท์ใกล้ ${place}` : `อพาร์ทเม้นท์ย่าน${place}`
  const where = mode === 'near' ? `ใกล้ ${place}` : `ย่าน${place}`
  if (!count) {
    return {
      title,
      description: `อพาร์ทเม้นท์${where} ที่ SpacesMate ติดต่อเจ้าของโดยตรง`,
      intro: `ยังไม่มีอพาร์ทเม้นท์${where} ลองดูทำเลใกล้เคียงด้านล่าง`,
    }
  }
  const priceBit = price ? ` ราคาเริ่มต้น ฿${price}/เดือน` : ''
  const radiusBit = mode === 'near' ? ` ในระยะ ${RADIUS_KM} กม.` : ''
  return {
    title,
    description: `อพาร์ทเม้นท์${where}${radiusBit} รวม ${count} ประกาศ${priceBit} ดูรูป ราคา และติดต่อเจ้าของโดยตรงที่ SpacesMate`,
    intro: `อพาร์ทเม้นท์${where}${radiusBit} ${count} ประกาศ${priceBit} ทุกประกาศติดต่อเจ้าของได้โดยตรง`,
  }
}

/** Stored property_type values, in the order the type links are shown. */
export const RENT_TYPES = ['condo', 'apartment', 'house', 'office', 'coworking'] as const
export type RentType = typeof RENT_TYPES[number]

/** The slug word for each type. The all-types page uses ห้องเช่า. */
const TYPE_SLUG: Record<RentType | 'all', string> = {
  all: 'ห้องเช่า',
  condo: 'คอนโด',
  apartment: 'อพาร์ทเม้นท์',
  house: 'บ้านเช่า',
  office: 'ออฟฟิศ',
  coworking: 'โคเวิร์กกิ้ง',
}

/** {type} in titles and descriptions — the phrase people search with. */
export const TYPE_PHRASE: Record<Locale, Record<RentType, string>> = {
  th: { condo: 'คอนโดให้เช่า', apartment: 'อพาร์ทเม้นท์ให้เช่า', house: 'บ้านเช่า', office: 'ออฟฟิศให้เช่า', coworking: 'โคเวิร์กกิ้งสเปซ' },
  en: { condo: 'Condos for rent', apartment: 'Apartments for rent', house: 'Houses for rent', office: 'Offices for rent', coworking: 'Co-working space' },
}

/** Short type names for chips and cards. */
export const TYPE_NAME: Record<Locale, Record<RentType, string>> = {
  th: { condo: 'คอนโด', apartment: 'อพาร์ทเม้นท์', house: 'บ้าน', office: 'ออฟฟิศ', coworking: 'โคเวิร์กกิ้ง' },
  en: { condo: 'Condo', apartment: 'Apartment', house: 'House', office: 'Office', coworking: 'Co-working' },
}

// ── Places and slugs ─────────────────────────────────────────────────────────

export type RentPlace =
  | { kind: 'station'; id: string; station: Station }
  | { kind: 'landmark'; id: string; landmark: Landmark }

export function rentPlaceKey(p: RentPlace): string {
  return `${p.kind}:${p.id}`
}

export function rentPlacePoint(p: RentPlace): { lat: number; lng: number } {
  return p.kind === 'station' ? p.station : p.landmark
}

/** "BTS อ่อนนุช", "จุฬาลงกรณ์มหาวิทยาลัย" — the {place} placeholder. */
export function rentPlaceLabel(p: RentPlace, locale: Locale): string {
  if (p.kind === 'station') return stationLabel(p.station, locale)
  return locale === 'en' ? p.landmark.en : p.landmark.th
}

const BUILT_IN_STATION = new Map(STATIONS.map(s => [s.id, s]))
const BUILT_IN_LANDMARK = new Map(LANDMARKS.map(l => [l.id, l]))

/**
 * The place half of a slug: bts-อ่อนนุช, จุฬาลงกรณ์มหาวิทยาลัย.
 *
 * Built from the code list's name whenever the place is in it, not from an
 * admin's edit, so renaming a station in /dashboard/places cannot move an
 * indexed URL. Places an admin added have no built-in entry and use their own.
 */
function placeSlugPart(p: RentPlace): string {
  if (p.kind === 'station') {
    const s = BUILT_IN_STATION.get(p.id) ?? p.station
    return `${s.systems[0].toLowerCase()}-${slugify(s.th, 80)}`
  }
  return slugify((BUILT_IN_LANDMARK.get(p.id) ?? p.landmark).th, 80)
}

export function rentSlug(p: RentPlace, type: RentType | null): string {
  return `${TYPE_SLUG[type ?? 'all']}-ใกล้-${placeSlugPart(p)}`
}

/** The Thai path for a page, for LocaleLink and redirects. */
export function rentPath(p: RentPlace, type: RentType | null = null): string {
  return `/rent/${rentSlug(p, type)}`
}

export function rentPlaces(list: PlaceList): RentPlace[] {
  return [
    ...list.stations.map(s => ({ kind: 'station' as const, id: s.id, station: s })),
    ...list.landmarks.map(l => ({ kind: 'landmark' as const, id: l.id, landmark: l })),
  ]
}

/** Every slug → its place and type. A clash keeps the first, stations before landmarks. */
export function slugIndex(places: RentPlace[]): Map<string, { place: RentPlace; type: RentType | null }> {
  const index = new Map<string, { place: RentPlace; type: RentType | null }>()
  for (const place of places) {
    for (const type of [null, ...RENT_TYPES]) {
      const slug = rentSlug(place, type)
      if (!index.has(slug)) index.set(slug, { place, type })
    }
  }
  return index
}

/** Route params arrive percent-encoded; decode once, tolerating a bad escape. */
export function decodeSlug(raw: string): string {
  try { return decodeURIComponent(raw) } catch { return raw }
}

// ── The 16 hand-written /area pages, folded in ───────────────────────────────

/**
 * Old /area slug → the rent page that now holds its keyword. next.config.js
 * 301s each one (both locales), and the rent page shows the old page's
 * hand-written text so nothing written for it is lost. Approved by the
 * Founder on 24 Oct 2026.
 */
export const FOLDED_AREAS: Record<string, { place: string; type: RentType }> = {
  'condo-rent-bts-asok':          { place: 'station:E4',   type: 'condo' },
  'apartment-rent-sukhumvit':     { place: 'station:BL22', type: 'apartment' },
  'condo-rent-bts-ekkamai':       { place: 'station:E7',   type: 'condo' },
  'house-rent-lat-phrao':         { place: 'station:BL15', type: 'house' },
  'condo-rent-bts-thonglor':      { place: 'station:E6',   type: 'condo' },
  'office-rent-silom':            { place: 'station:S2',   type: 'office' },
  'condo-rent-bts-on-nut':        { place: 'station:E9',   type: 'condo' },
  'apartment-rent-ratchada':      { place: 'station:BL16', type: 'apartment' },
  'house-rent-rama-9':            { place: 'station:BL20', type: 'house' },
  'condo-rent-mrt-lat-phrao':     { place: 'station:BL15', type: 'condo' },
  'coworking-rent-sukhumvit':     { place: 'station:BL22', type: 'coworking' },
  'condo-rent-bts-saphan-kwai':   { place: 'station:N7',   type: 'condo' },
  'condo-rent-bts-ari':           { place: 'station:N5',   type: 'condo' },
  'apartment-rent-bang-na':       { place: 'station:E13',  type: 'apartment' },
  'condo-rent-mrt-phahon-yothin': { place: 'station:BL14', type: 'condo' },
  'office-rent-sathorn':          { place: 'station:S3',   type: 'office' },
}

// ── Wording types, shared with the dashboard (client) ───────────────────────

export type TemplateStrings = {
  title_all: string
  title_type: string
  desc_all: string
  desc_type: string
  intro_all: string
  intro_type: string
}
export type RentTemplate = Record<Locale, TemplateStrings>

/** Used for any field the dashboard template leaves empty. */
export const DEFAULT_TEMPLATE: RentTemplate = {
  th: {
    title_all: 'ห้องเช่า คอนโด อพาร์ทเม้นท์ ใกล้{place}',
    title_type: '{type} ใกล้{place}',
    desc_all: 'รวม {count} ประกาศห้องเช่า คอนโด และอพาร์ทเม้นท์ใกล้{place} ในระยะ {radius} กม. ราคาเริ่มต้น ฿{price_from}/เดือน ดูรูป ราคา และติดต่อเจ้าของโดยตรงที่ SpacesMate',
    desc_type: 'รวม {count} ประกาศ{type}ใกล้{place} ในระยะ {radius} กม. ราคาเริ่มต้น ฿{price_from}/เดือน ดูรูป ราคา และติดต่อเจ้าของโดยตรงที่ SpacesMate',
    intro_all: 'ที่พักให้เช่าทุกประเภทในระยะ {radius} กม. จาก{place} เรียงจากใกล้ที่สุด ราคาเริ่มต้น ฿{price_from}/เดือน ทุกประกาศติดต่อเจ้าของได้โดยตรง',
    intro_type: '{type}ในระยะ {radius} กม. จาก{place} เรียงจากใกล้ที่สุด ราคาเริ่มต้น ฿{price_from}/เดือน ทุกประกาศติดต่อเจ้าของได้โดยตรง',
  },
  en: {
    title_all: 'Rooms, condos and apartments for rent near {place}',
    title_type: '{type} near {place}',
    desc_all: '{count} rentals within {radius} km of {place}, from ฿{price_from}/month. Compare photos and prices, and contact owners directly on SpacesMate.',
    desc_type: '{count} {type_lower} within {radius} km of {place}, from ฿{price_from}/month. Compare photos and prices, and contact owners directly on SpacesMate.',
    intro_all: 'Every rental within {radius} km of {place}, closest first, from ฿{price_from}/month. Contact owners directly.',
    intro_type: '{type} within {radius} km of {place}, closest first, from ฿{price_from}/month. Contact owners directly.',
  },
}

/** A per-page override row from seo_pages. */
export type RentOverride = {
  title_th?: string | null
  title_en?: string | null
  meta_description?: string | null
  meta_description_en?: string | null
  intro_th?: string | null
  intro_en?: string | null
  /** One point per line. */
  highlights_th?: string | null
  highlights_en?: string | null
  /** Paragraphs separated by a blank line. */
  body_th?: string | null
  body_en?: string | null
  noindex?: boolean | null
}

export type RentPageSummary = {
  slug: string
  /** Thai path: /rent/<slug> for places, /area/<slug> for districts. */
  path: string
  placeKey: string
  placeKind: 'station' | 'landmark' | 'district'
  placeTh: string
  placeEn: string
  type: RentType | null
  count: number
  indexable: boolean
  override: RentOverride | null
}

/**
 * District pages (/area/<slug>) say "in", not "near", so they have their own
 * template. Same fields and placeholders; {radius} is unused.
 */
export const DEFAULT_DISTRICT_TEMPLATE: RentTemplate = {
  th: {
    title_all: 'ห้องเช่า คอนโด อพาร์ทเม้นท์ เขต{place}',
    title_type: 'เช่า{type_short} {place}',
    desc_all: 'รวม {count} ประกาศห้องเช่า คอนโด และอพาร์ทเม้นท์ในเขต{place} ราคาเริ่มต้น ฿{price_from}/เดือน ดูรูป ราคา และติดต่อเจ้าของโดยตรงที่ SpacesMate',
    desc_type: 'รวม {count} ประกาศ{type}ในเขต{place} ราคาเริ่มต้น ฿{price_from}/เดือน ดูรูป ราคา และติดต่อเจ้าของโดยตรงที่ SpacesMate',
    intro_all: 'ที่พักให้เช่าทุกประเภทในเขต{place} ราคาเริ่มต้น ฿{price_from}/เดือน ทุกประกาศติดต่อเจ้าของได้โดยตรง',
    intro_type: '{type}ในเขต{place} ราคาเริ่มต้น ฿{price_from}/เดือน ทุกประกาศติดต่อเจ้าของได้โดยตรง',
  },
  en: {
    title_all: 'Rooms, condos and apartments for rent in {place}',
    title_type: '{type_short} for rent in {place}',
    desc_all: '{count} rentals in {place}, Bangkok, from ฿{price_from}/month. Compare photos and prices, and contact owners directly on SpacesMate.',
    desc_type: '{count} {type_lower} in {place}, Bangkok, from ฿{price_from}/month. Compare photos and prices, and contact owners directly on SpacesMate.',
    intro_all: 'Every rental in {place}, from ฿{price_from}/month. Contact owners directly.',
    intro_type: '{type} in {place}, from ฿{price_from}/month. Contact owners directly.',
  },
}

/**
 * The other spelling people search with. Google treats อพาร์ทเม้นท์ and
 * อพาร์ตเมนต์ as partly different words, so the FAQ text carries both.
 */
export const TYPE_ALT_TH: Record<RentType, string> = {
  condo: 'คอนโดมิเนียม',
  apartment: 'อพาร์ตเมนต์',
  house: 'บ้านเดี่ยวและทาวน์โฮม',
  office: 'สำนักงาน',
  coworking: 'co-working space',
}
