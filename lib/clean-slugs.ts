/**
 * Readable listing URLs: building or listing name, plus the district.
 *
 * RentHub-style (พชร-อพาร์ทเม้นท์, urban-space-sukhumvit101). No random id,
 * no "for rent" / ให้เช่า / studio / unit number. Thai is kept. About 60
 * characters and at most 8 words. A -2 / -3 suffix is added only when the
 * base is already taken — see allocateListingSlug.
 *
 * CLEAN_SLUG_BY_DB is the one-time map for listings that are live today.
 * The database still holds the coded slug until
 * supabase/migrations/20261213_clean_listing_slugs.sql is run. Public URLs
 * use the clean slug immediately; the coded slug 308s to it. After the
 * migration the database slug IS the clean slug, and previous_slugs keeps
 * the coded one redirecting.
 */
import { slugify } from '@/lib/slug'
import { districtEn, provinceEn, stripDistrictPrefix } from '@/lib/geo-i18n'

const MAX_CHARS = 60
const MAX_WORDS = 8

/** Demo paths that describe the live listing well enough to become its URL. */
const REUSE_LEGACY: Record<string, string> = {
  'pasuk-palace-nvo1o': 'pasuk-palace-apartment-bang-na',
  'p-apartment-for-rent-studio-unit-at-charansanitwong-37--g0odx': 'p-apartment-charan-37-mrt-bang-khun-non',
  'เลดแบ็ค-เพลส-ที่พักสุขุมวิท-71-mr4d43l2': 'laidback-place-sukhumvit-71',
  'บ้านใน-รัชดา-ซอย5-efa24722': 'bannai-ratchada-soi-5-mrt-soonwatthanatham',
  'domethong-apartment-for-rent-near-bts-kor-por-or-fecvp': 'domethong-apartment-bts-yaek-kor-por-or-sai-mai',
  'fully-furnish-office-for-rent-p-park-residence-onnut-suvarnhabhumi-mr4lvzow': 'office-p-park-residence-on-nut-suvarnabhumi',
}

export type CleanSlugInput = {
  titleTh?: string | null
  titleEn?: string | null
  district?: string | null
  province?: string | null
  /** Used when the title is only "room for rent" and the address names the building. */
  address?: string | null
}

function cleanup(raw: string): string {
  let t = String(raw ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[！!｜|]/g, ' ')
  const phrases = [
    /ให้เช่า/g,
    /ปล่อยเช่า/g,
    /สตูดิโอ/g,
    /ห้องพัก/g,
    /ห้องใหม่/g,
    /หอพัก/g,
    /ใกล้\s+\S+(?:\s+\S+){0,4}/g,
    /\bfor[\s-]+rent\b/gi,
    /\bstudio\b/gi,
    /\bfully[\s-]?furnish(?:ed)?\b/gi,
    /\bnew\s+unit\b/gi,
    /\bhome\s+office\b/gi,
    /\bnear\s+\S+(?:\s+\S+){0,3}/gi,
    /(?:unit|ห้อง)\s*\d+(?:\/\d+)?/gi,
    /\bunit\b/gi,
    /\balley\b/gi,
    /\bopposite\b.*/gi,
    /\b\d+-storey\b/gi,
    /\b\d{2,}\/\d{2,}\b/g,
    /\d{1,3}(?:,\d{3})+(?:\s*(?:บาท|thb))?/gi,
    /\d+\s*(?:ห้องนอน|ห้องน้ำ|bed|bath)s?\b/gi,
    /\b(?:บาท\/เดือน|thb\/month|thb|month|เดือน)\b/gi,
    /\b\d+\s*ชั้น\b/g,
  ]
  for (const re of phrases) t = t.replace(re, ' ')
  // A floor number tells two units in one building apart. "ชั้น 6" / "flr. 6"
  // becomes fl-6. "3 ชั้น" (a 3-storey building) was already removed above.
  t = t.replace(/\bflr\.?\s*(\d+)/gi, ' fl-$1 ')
  t = t.replace(/\bfloor\s*(\d+)/gi, ' fl-$1 ')
  t = t.replace(/ชั้น\s*(\d+)/g, ' fl-$1 ')
  t = t.replace(/^(?:house|condo|apartment|office|room)\b\s*/i, '')
  t = t.replace(/^(?:คอนโด|อพาร์ทเม้นท์|อพาร์ตเมนต์|บ้าน|ออฟฟิศ)\s*/, '')
  t = t.replace(/\bat\b/gi, ' ')
  return t.replace(/[,./]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function looksNamed(name: string): boolean {
  const words = name.split(/\s+/).filter(Boolean)
  if (words.length < 1 || words.length > 8) return false
  return /[A-Za-z฀-๿]{2,}/.test(name)
}

/** The building name to put in the URL, in the script it is already written in. */
export function listingNameForSlug(input: CleanSlugInput): string {
  const en = cleanup(input.titleEn || '')
  const th = cleanup(input.titleTh || '')
  const addr = cleanup(String(input.address ?? '').split(/[,，]/)[0] || '')
  if (/[A-Za-z]{3,}/.test(en) && looksNamed(en) && en.split(/\s+/).length >= 2) return en
  if (looksNamed(th) && th.split(/\s+/).filter(Boolean).length >= 2) return th
  if (looksNamed(addr)) return addr
  return th || en || addr || 'listing'
}

function areaFor(nameSlug: string, district?: string | null, province?: string | null): string {
  const bare = stripDistrictPrefix(district || '')
  const latin = !/[฀-๿]/.test(nameSlug)
  if (bare && bare !== 'กรุงเทพมหานคร') {
    const label = latin ? (districtEn(bare, province) || bare) : bare
    return slugify(label, 30)
  }
  const prov = String(province || '').trim()
  if (prov && prov !== 'กรุงเทพมหานคร') {
    const label = latin ? (provinceEn(prov) || prov) : prov
    return slugify(label, 30)
  }
  return ''
}

/** Cap length on a word boundary. `maxChars` lets the area keep its place. */
export function capSlug(slug: string, maxChars = MAX_CHARS, maxWords = MAX_WORDS): string {
  const words = slug.split('-').filter(Boolean).slice(0, maxWords)
  let out = ''
  for (const word of words) {
    const next = out ? `${out}-${word}` : word
    if (next.length > maxChars) break
    out = next
  }
  return out.replace(/-+$/g, '')
}

/**
 * Clean slug for a new listing, before the uniqueness suffix.
 * Does not add -2/-3 and does not apply the one-time legacy reuse.
 * The district is kept even when the name is long.
 */
export function proposeCleanSlug(input: CleanSlugInput): string {
  const name = listingNameForSlug(input)
  const named = slugify(name, 80)
  const area = areaFor(named, input.district, input.province)
  const areaWords = area ? area.split('-').filter(Boolean).length : 0
  const room = area && !named.includes(area) ? MAX_CHARS - area.length - 1 : MAX_CHARS
  const words = area && !named.includes(area) ? MAX_WORDS - areaWords : MAX_WORDS
  let base = capSlug(named, Math.max(room, 12), Math.max(words, 2))
  if (area && !base.includes(area)) base = base ? `${base}-${area}` : area
  return capSlug(base) || 'listing'
}

export type PlannedListing = CleanSlugInput & {
  /** The slug stored today. */
  slug: string
  createdAt?: string | null
}

/**
 * One clean slug per listing. Legacy demo paths that still describe the
 * room are reused. Anything else comes from the current name and district.
 * The older listing keeps the unsuffixed slug when two would collide.
 */
export function planCleanSlugs(listings: PlannedListing[]): Map<string, string> {
  const ordered = [...listings].sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0
    if (ta !== tb) return ta - tb
    return a.slug < b.slug ? -1 : 1
  })
  const taken = new Set<string>()
  const plan = new Map<string, string>()
  for (const row of ordered) {
    const preferred = REUSE_LEGACY[row.slug]
    const base = preferred || proposeCleanSlug(row)
    let candidate = base
    let n = 1
    while (taken.has(candidate) || (candidate !== row.slug && ordered.some(o => o.slug === candidate && o.slug !== row.slug))) {
      n += 1
      candidate = `${base}-${n}`
    }
    taken.add(candidate)
    if (candidate !== row.slug) plan.set(row.slug, candidate)
  }
  return plan
}

/**
 * Coded slug → clean slug, for every listing that was active on 13 Dec 2026.
 * Produced by planCleanSlugs. Identity pairs are omitted. Do not regenerate
 * this by hand: a later title edit must not move a URL that is already in
 * the migration.
 */
export const CLEAN_SLUG_BY_DB: Record<string, string> = {
  'เช่าคอนโด-metro-luxe-rama-4-ชั้น-7-ห้องใหม่-mqzfhp7r': 'metro-luxe-rama-4-fl-7-khlong-toei',
  'ให้เช่า-คอนโด-ลุมพินี-เพลส-สวนพลู-สาทร-mr4cgxgy': 'lpn-condo-suanplu-sathon',
  'เลดแบ็ค-เพลส-ที่พักสุขุมวิท-71-mr4d43l2': 'laidback-place-sukhumvit-71',
  'fully-furnish-office-for-rent-p-park-residence-onnut-suvarnhabhumi-mr4lvzow': 'office-p-park-residence-on-nut-suvarnabhumi',
  'domethong-apartment-for-rent-near-bts-kor-por-or-fecvp': 'domethong-apartment-bts-yaek-kor-por-or-sai-mai',
  'p-apartment-for-rent-studio-unit-at-charansanitwong-37--g0odx': 'p-apartment-charan-37-mrt-bang-khun-non',
  'for-rent-metro-luxe-rama-4-flr-6-near-bts-thong-lor/condo-bmc97': 'metro-luxe-rama-4-fl-6-khlong-toei',
  'บ้านใน-รัชดา-ซอย5-efa24722': 'bannai-ratchada-soi-5-mrt-soonwatthanatham',
  'เอสที-อพาร์ทเม้นท์-mrkpl8kz': 'st-apartment-dusit',
  'aguston-sukhumvit-22/condo-0j4gd': 'aguston-sukhumvit-22-khlong-toei',
  'the-sky-sukhumvit/condo-dbd7h': 'the-sky-sukhumvit-bang-na',
  'the-sky-sukhumvit/condo-wxbl0': 'the-sky-sukhumvit-bang-na-2',
  'pasuk-palace-nvo1o': 'pasuk-palace-apartment-bang-na',
  'แอท-ลาซาล-อพาร์ทเม้นท์': 'lasalle-apartment-bang-na',
  'อีสท์-วิวล์-เรสซิเด้นท์-eastville-residence-ms1yiei3': 'eastville-residence-lat-phrao',
  'นาราดา-เรสซิเดนซ์/condo-sapfz': 'narada-residence-pak-kret',
  'ศ/condo-7itdg': 'สโมสรพัทยา-บางละมุง',
  'ทาวน์เฮ้าส์-เสรีไทย/house-ucebn': 'ทาวน์เฮ้าส์-เสรีไทย-บึงกุ่ม',
  'ใ/house-2z3d2': 'casa-city-ramkhamhaeng-bang-kapi',
  'ให้เช่าบ้าน-เพอร์เฟค-พาร์ค-เวสต์เกต-3-ห้องนอน-2-ห้องน้ำ/house-cg6c8': 'perfect-park-westgate-bang-yai',
  'เช่าหอพัก-ห้องพัก-mxft1nld': 'ฟีนิกซ์-สวีท-ศรีนครินทร์-สวนหลวง',
}

// The real table is assigned after the helpers that do not depend on it.
// See the bottom of this file.

/** Demo paths that are not a live listing and must stay noindex. */
export const ORPHAN_DEMO_SLUGS = new Set([
  'flexi-sathorn-charoennakorn-phase-1',
  'flexi-sathorn-charoennakorn-phase-2',
  'flexi-rattanathibet-nonthaburi',
  'flexi-mega-space-bangna',
  'lumpini-place-pinklao-2-rent',
])

/**
 * Old paths that are not the database slug and not the clean slug, but still
 * belong to a live listing. The value is the database slug; the redirect
 * target is its clean slug.
 */
export const EXTRA_SLUG_ALIASES: Record<string, string> = {
  'metro-luxe-rama-4-unit-314-119-rent-bts-ekkamai': 'for-rent-metro-luxe-rama-4-flr-6-near-bts-thong-lor/condo-bmc97',
  'metro-luxe-rama-4-unit-318-154-rent-bts-ekkamai': 'เช่าคอนโด-metro-luxe-rama-4-ชั้น-7-ห้องใหม่-mqzfhp7r',
  'st-apartment-daily-rental-sriyan': 'เอสที-อพาร์ทเม้นท์-mrkpl8kz',
  '-71-mr4d43l2': 'เลดแบ็ค-เพลส-ที่พักสุขุมวิท-71-mr4d43l2',
  '--mr4cgxgy': 'ให้เช่า-คอนโด-ลุมพินี-เพลส-สวนพลู-สาทร-mr4cgxgy',
  '-metro-luxe-rama-4-7-318154-bts-2819--mqzfhp7r': 'เช่าคอนโด-metro-luxe-rama-4-ชั้น-7-ห้องใหม่-mqzfhp7r',
}

/** Public URL slug. The database slug until a clean one is planned, then the clean one. */
export function publicListingSlug(dbSlug: string): string {
  return CLEAN_SLUG_BY_DB[dbSlug] || dbSlug
}

const CLEAN_TO_DB: Record<string, string> = {}
for (const [db, clean] of Object.entries(CLEAN_SLUG_BY_DB)) {
  if (clean !== db) CLEAN_TO_DB[clean] = db
}

/** Database slug for a clean URL, when the row has not been renamed yet. */
export function dbSlugForPublic(publicSlug: string): string | null {
  return CLEAN_TO_DB[publicSlug] ?? null
}

/** Every slug a new listing must not take: current rows and planned clean URLs. */
export function reservedListingSlugs(): Set<string> {
  const taken = new Set<string>()
  for (const [db, clean] of Object.entries(CLEAN_SLUG_BY_DB)) {
    taken.add(db)
    taken.add(clean)
  }
  for (const clean of Object.values(REUSE_LEGACY)) taken.add(clean)
  return taken
}

export function isSafeListingSlug(slug: string): boolean {
  return !!slug
    && slug.length < 300
    && !slug.startsWith('/')
    && !slug.includes('..')
    && !slug.includes('\\')
    && !slug.includes('://')
    && !/[?#\s]/.test(slug)
}

export function listingPropertyPath(slug: string, locale: 'th' | 'en'): string {
  const encoded = slug.split('/').map(segment => encodeURIComponent(segment)).join('/')
  return `${locale === 'en' ? '/en' : ''}/property/${encoded}`
}

/** Next free slug: base, then base-2, base-3, … */
export function uniqueSlug(base: string, taken: Set<string>): string {
  const root = capSlug(base) || 'listing'
  if (!taken.has(root)) return root
  let n = 2
  while (taken.has(`${root}-${n}`)) n += 1
  return `${root}-${n}`
}
