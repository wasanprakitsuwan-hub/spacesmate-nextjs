/**
 * Readable listing URLs.
 *
 * Order: building name, then the type keyword, then unit details, then the
 * district. The keyword comes from the type the owner picked:
 *   apartment, condo, house, townhouse, office, commercial-building, coworking.
 * A Thai name uses the Thai keyword (อพาร์ทเม้นท์, คอนโด, บ้าน, ทาวน์เฮ้าส์,
 * ออฟฟิศ, อาคารพาณิชย์, โคเวิร์กกิ้ง). The keyword is left out when the name
 * already contains it or an equivalent (residence counts as apartment).
 *
 *   the-sky-sukhumvit-condo-1-bed-fl-12-bang-na
 *   perfect-park-westgate-house-3-bed-120sqm-bang-yai
 *   p-park-residence-office-on-nut
 *
 * Unit details: a condo adds the room and the floor; a house or townhouse
 * adds bedrooms and a size or unit number (never a street); an office adds
 * size and floor only when it shares a tower with another listing.
 * -2 / -3 is added only when that whole combination is already taken.
 *
 * Project pages live at /condo, /house and /office, so the project slug is
 * name + district and does not repeat the keyword the path already carries.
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

/**
 * A legacy demo path is reused only when it already has the type keyword in
 * the right place. The generator is the default; these overrides are filled
 * after checking the output, not guessed.
 */
const REUSE_LEGACY: Record<string, string> = {}

export type CleanSlugInput = {
  titleTh?: string | null
  titleEn?: string | null
  district?: string | null
  province?: string | null
  /** Used when the title is only "room for rent" and the address names the building. */
  address?: string | null
  propertyType?: string | null
  /** 0 is a studio. */
  bedrooms?: number | null
  floor?: number | null
  areaSqm?: number | null
  /** House or unit number. Never a street address. */
  unitNumber?: string | null
  /**
   * True when this house or office sits in a project that already has another
   * active listing. Condos ignore it — a condo is always a unit.
   */
  sharedProject?: boolean | null
  propertyNameId?: string | null
}

/** อาคารพาณิชย์, a shophouse, or a whole commercial building: one listing, not units. */
export function isCommercialBuilding(input: CleanSlugInput): boolean {
  const text = `${input.titleTh || ''} ${input.titleEn || ''} ${input.address || ''}`.toLowerCase()
  return /อาคารพาณิชย์|ตึกแถว|shophouse|commercial building/.test(text)
}

/**
 * Stored listing types (the form and properties.property_type).
 *   project   — a project page, and unit details in the slug
 *   apartment — name + type keyword + district, no project page
 *   ambiguous — apartment rule until 2+ active listings share the building,
 *               then the project rule. House (standalone vs หมู่บ้าน) and
 *               office (standalone vs a tower) are the ambiguous ones.
 *               อาคารพาณิชย์ is never ambiguous: it stays on the apartment rule.
 */
export const SLUG_RULE_BY_TYPE: Record<string, 'project' | 'apartment' | 'ambiguous'> = {
  condo: 'project',
  apartment: 'apartment',
  house: 'ambiguous',
  office: 'ambiguous',
  coworking: 'apartment',
}

export type TypeKeywordId = 'apartment' | 'condo' | 'house' | 'townhouse' | 'office' | 'commercial-building' | 'coworking'

const TYPE_KEYWORDS: Record<TypeKeywordId, { en: string; th: string; equivalents: string[] }> = {
  apartment: { en: 'apartment', th: 'อพาร์ทเม้นท์', equivalents: ['apartment', 'อพาร์ทเม้นท์', 'อพาร์ตเมนต์', 'residence', 'เรสซิเดนซ์', 'เรสซิเด้นท์', 'เรสซิเดนท์'] },
  condo: { en: 'condo', th: 'คอนโด', equivalents: ['condo', 'คอนโด', 'condominium', 'คอนโดมิเนียม'] },
  house: { en: 'house', th: 'บ้าน', equivalents: ['house', 'บ้าน', 'home'] },
  townhouse: { en: 'townhouse', th: 'ทาวน์เฮ้าส์', equivalents: ['townhouse', 'town-house', 'ทาวน์เฮ้าส์', 'ทาวน์เฮาส์', 'ทาวน์โฮม'] },
  office: { en: 'office', th: 'ออฟฟิศ', equivalents: ['office', 'ออฟฟิศ'] },
  'commercial-building': { en: 'commercial-building', th: 'อาคารพาณิชย์', equivalents: ['commercial-building', 'commercial', 'อาคารพาณิชย์', 'shophouse', 'ตึกแถว'] },
  coworking: { en: 'coworking', th: 'โคเวิร์กกิ้ง', equivalents: ['coworking', 'co-working', 'โคเวิร์ก', 'โคเวิร์กกิ้ง', 'โคเวิร์คกิ้ง'] },
}

function isTownhouse(input: CleanSlugInput): boolean {
  const text = `${input.titleTh || ''} ${input.titleEn || ''}`
  return /ทาวน์เฮ้าส์|ทาวน์เฮาส์|ทาวน์โฮม|townhouse|town house/i.test(text)
}

/** The keyword the selected type puts in the slug. Thai when the name is Thai. */
export function typeKeyword(input: CleanSlugInput): TypeKeywordId {
  if (isCommercialBuilding(input)) return 'commercial-building'
  const t = String(input.propertyType || '').toLowerCase()
  if (t === 'house' && isTownhouse(input)) return 'townhouse'
  if (t in TYPE_KEYWORDS) return t as TypeKeywordId
  return 'apartment'
}

function keywordToken(nameSlug: string, id: TypeKeywordId): string {
  const spec = TYPE_KEYWORDS[id]
  const latin = !/[฀-๿]/.test(nameSlug)
  const token = latin ? spec.en : spec.th
  return containsKeyword(nameSlug, spec.equivalents) ? '' : token
}

function containsKeyword(slug: string, equivalents: string[]): boolean {
  const tokens = slug.toLowerCase().split('-').filter(Boolean)
  const joined = tokens.join('-')
  for (const eq of equivalents) {
    const s = slugify(eq, 40).toLowerCase()
    if (!s) continue
    if (tokens.includes(s) || joined.includes(s)) return true
  }
  return false
}

/**
 * Unit details, or none.
 * Condo: room + floor. House and townhouse: bedrooms, then a unit number or
 * the size, never a street. Office tower (2+ listings): size + floor.
 * Apartment, co-working, shophouse, and a standalone office: none.
 */
function detailMode(input: CleanSlugInput): 'condo' | 'house' | 'office' | 'none' {
  if (isCommercialBuilding(input)) return 'none'
  const t = String(input.propertyType || '').toLowerCase()
  if (t === 'condo') return 'condo'
  if (t === 'house') return 'house'
  if (t === 'office' && input.sharedProject) return 'office'
  return 'none'
}

/** Project page route. Null when this listing does not belong on one. */
export function projectKind(input: CleanSlugInput): 'condo' | 'house' | 'office' | null {
  if (isCommercialBuilding(input)) return null
  const t = String(input.propertyType || '').toLowerCase()
  if (t === 'condo') return 'condo'
  if (t === 'house' && input.sharedProject) return 'house'
  if (t === 'office' && input.sharedProject) return 'office'
  return null
}

/** @deprecated use detailMode via proposeCleanSlug. Kept so older call sites compile. */
export function slugMode(input: CleanSlugInput): 'condo' | 'house' | 'office' | 'apartment' {
  const kind = projectKind(input)
  if (kind) return kind
  if (detailMode(input) === 'house') return 'house'
  return 'apartment'
}

/** studio / 1-bed / 2-bed from the bedrooms field. */
export function roomTypeSlug(bedrooms?: number | null): string {
  const n = Number(bedrooms)
  if (!Number.isFinite(n) || n < 0) return ''
  if (n === 0) return 'studio'
  return `${Math.floor(n)}-bed`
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
    /\bflr\.?\s*\d+\b/gi,
    /\bfloor\s*\d+\b/gi,
    /ชั้น\s*\d+/g,
    /-?fl-\d+/g,
  ]
  for (const re of phrases) t = t.replace(re, ' ')
  t = t.replace(/[,./]+/g, ' ').replace(/\s+/g, ' ').trim()
  // A type word the title leads with is added back, once, in keyword position.
  t = t.replace(/^(?:house|condo|apartment|office|room|home)(?:\s+|-)/i, '')
  t = t.replace(/^(?:คอนโด|อพาร์ทเม้นท์|อพาร์ตเมนต์|บ้าน|ออฟฟิศ|โคเวิร์ก)\s*/, '')
  t = t.replace(/\bat\b/gi, ' ')
  return t.replace(/\s+/g, ' ').trim()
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

/** District already written into the name, including sathorn vs sathon. */
function areaAlreadyIn(nameSlug: string, area: string): boolean {
  if (!area) return true
  if (nameSlug.includes(area)) return true
  const areaTokens = area.split('-')
  if (areaTokens.length !== 1) return false
  return nameSlug.split('-').some(token => {
    const n = Math.min(token.length, area.length, 5)
    return n >= 5 && token.slice(0, n) === area.slice(0, n)
  })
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
/**
 * Project URL for a condo or house: the building name and the district,
 * without the room or the floor. Unit slugs hang the room and floor on this.
 */
export function proposeProjectSlug(input: CleanSlugInput): string {
  const name = listingNameForSlug(input)
  const named = slugify(name, 80).replace(/-?fl-\d+/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '')
  const area = areaFor(named, input.district, input.province)
  const present = areaAlreadyIn(named, area)
  const areaWords = area ? area.split('-').filter(Boolean).length : 0
  const room = area && !present ? MAX_CHARS - area.length - 1 : MAX_CHARS
  const words = area && !present ? MAX_WORDS - areaWords : MAX_WORDS
  let base = capSlug(named, Math.max(room, 12), Math.max(words, 2))
  if (area && base && !areaAlreadyIn(base, area)) base = `${base}-${area}`
  else if (area && !base) base = area
  return capSlug(base) || 'listing'
}

function stripToken(slug: string, token: string): string {
  const parts = slug.split('-')
  const i = parts.findIndex(p => p.toLowerCase() === token.toLowerCase())
  if (i < 0) return slug
  parts.splice(i, 1)
  return parts.filter(Boolean).join('-')
}

/**
 * Project-page slug. The route is /condo, /house or /office, so the type
 * keyword is not repeated in the slug. Listing slugs still carry it.
 */
export function projectRouteSlug(input: CleanSlugInput, kind: 'condo' | 'house' | 'office'): string {
  const spec = TYPE_KEYWORDS[kind]
  const stripped = stripToken(stripToken(proposeProjectSlug(input), spec.en), spec.th)
  return stripped || 'listing'
}

function floorBit(floor?: number | null): string {
  const n = Number(floor)
  if (!Number.isFinite(n) || n <= 0) return ''
  return `fl-${Math.floor(n)}`
}

function sizeBit(area?: number | null): string {
  const n = Number(area)
  if (!Number.isFinite(n) || n <= 0) return ''
  const rounded = Math.round(n * 10) / 10
  const text = Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', '-')
  return `${text}sqm`
}

/** Unit or house number from the condo/house rental detail. Never the street address. */
export function rentalUnitNumber(roomTypes: unknown): string | null {
  if (!Array.isArray(roomTypes)) return null
  for (const row of roomTypes) {
    if (!row || typeof row !== 'object') continue
    const rec = row as { _type?: string; unit_number?: unknown }
    if (rec._type !== 'rental_detail') continue
    const n = String(rec.unit_number ?? '').trim()
    return n || null
  }
  return null
}

/** A house or unit number, rejected when it looks like a street address. */
function unitBit(unit?: string | null): string {
  const raw = String(unit ?? '').trim()
  if (!raw || raw.length > 16) return ''
  if (/ซอย|ถนน|ซ\.|ถ\.|soi|road|street|alley/i.test(raw)) return ''
  const slug = slugify(raw, 16)
  if (!slug || slug.length > 16) return ''
  return slug
}

/**
 * Clean slug before the -2/-3 suffix.
 * Apartments, shophouses and standalone houses or offices are name + district.
 * A condo unit adds the room and the floor. A house in a shared project adds
 * bedrooms and a size or unit number. An office unit in a shared tower adds
 * the size and the floor.
 */
function assemble(name: string, input: CleanSlugInput, middle: string[]): string {
  const area = areaFor(name, input.district, input.province)
  const head = area && name.endsWith(`-${area}`) ? name.slice(0, -(area.length + 1)) : name
  const keyword = keywordToken(head || name, typeKeyword(input))
  const parts = [head, keyword, ...middle].filter(Boolean)
  let body = parts.join('-')
  if (area && !areaAlreadyIn(body, area)) {
    const room = Math.max(MAX_CHARS - area.length - 1, 12)
    body = capSlug(body, room, 14)
    body = body ? `${body}-${area}` : area
  }
  return capSlug(body, MAX_CHARS, 16) || 'listing'
}

export function proposeCleanSlug(input: CleanSlugInput): string {
  const name = proposeProjectSlug({ ...input, district: null, province: null })
  const mode = detailMode(input)
  const middle: string[] = []
  if (mode === 'condo') {
    const room = roomTypeSlug(input.bedrooms)
    if (room) middle.push(room)
    const fl = floorBit(input.floor)
    if (fl) middle.push(fl)
  } else if (mode === 'house') {
    const room = roomTypeSlug(input.bedrooms)
    if (room) middle.push(room)
    const unit = unitBit(input.unitNumber)
    if (unit) middle.push(unit)
    else {
      const size = sizeBit(input.areaSqm)
      if (size) middle.push(size)
    }
  } else if (mode === 'office') {
    const size = sizeBit(input.areaSqm)
    if (size) middle.push(size)
    const fl = floorBit(input.floor)
    if (fl) middle.push(fl)
  }
  return assemble(name, input, middle)
}

/** Key that says "these listings are the same project", before the URL slug. */
export function projectGroupKey(input: CleanSlugInput & { slug?: string }): string {
  if (input.propertyNameId) return `id:${input.propertyNameId}`
  const t = String(input.propertyType || '').toLowerCase()
  return `name:${t}:${proposeProjectSlug(input)}`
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
  const counts = new Map<string, number>()
  for (const row of ordered) {
    const key = projectGroupKey(row)
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  const taken = new Set<string>()
  const plan = new Map<string, string>()
  for (const row of ordered) {
    const preferred = REUSE_LEGACY[row.slug]
    const shared = (counts.get(projectGroupKey(row)) || 0) >= 2
    const base = preferred || proposeCleanSlug({ ...row, sharedProject: shared })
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
  'เช่าคอนโด-metro-luxe-rama-4-ชั้น-7-ห้องใหม่-mqzfhp7r': 'metro-luxe-rama-4-condo-1-bed-fl-7-khlong-toei',
  'ให้เช่า-คอนโด-ลุมพินี-เพลส-สวนพลู-สาทร-mr4cgxgy': 'lpn-condo-suanplu-2-bed-fl-6-sathon',
  'เลดแบ็ค-เพลส-ที่พักสุขุมวิท-71-mr4d43l2': 'laidback-place-apartment-watthana',
  'fully-furnish-office-for-rent-p-park-residence-onnut-suvarnhabhumi-mr4lvzow': 'p-park-residence-office-prawet',
  'domethong-apartment-for-rent-near-bts-kor-por-or-fecvp': 'domethong-apartment-sai-mai',
  'p-apartment-for-rent-studio-unit-at-charansanitwong-37--g0odx': 'p-apartment-charansanitwong-37-bangkok-noi',
  'for-rent-metro-luxe-rama-4-flr-6-near-bts-thong-lor/condo-bmc97': 'metro-luxe-rama-4-condo-1-bed-fl-6-khlong-toei',
  'บ้านใน-รัชดา-ซอย5-efa24722': 'bannai-rachada-soi-5-apartment-din-daeng',
  'เอสที-อพาร์ทเม้นท์-mrkpl8kz': 'st-apartment-dusit',
  'aguston-sukhumvit-22/condo-0j4gd': 'aguston-sukhumvit-22-condo-2-bed-fl-30-khlong-toei',
  'the-sky-sukhumvit/condo-dbd7h': 'the-sky-sukhumvit-condo-1-bed-bang-na',
  'the-sky-sukhumvit/condo-wxbl0': 'the-sky-sukhumvit-condo-1-bed-bang-na-2',
  'pasuk-palace-nvo1o': 'pasuk-palace-apartment-bang-na',
  'แอท-ลาซาล-อพาร์ทเม้นท์': 'lasalle-apartment-bang-na',
  'อีสท์-วิวล์-เรสซิเด้นท์-eastville-residence-ms1yiei3': 'eastville-residence-lat-phrao',
  'นาราดา-เรสซิเดนซ์/condo-sapfz': 'narada-residence-pak-kret',
  'ศ/condo-7itdg': 'สโมสรพัทยา-ออฟฟิศ-บางละมุง',
  'ทาวน์เฮ้าส์-เสรีไทย/house-ucebn': 'ทาวน์เฮ้าส์-เสรีไทย-1-bed-63-7sqm-บึงกุ่ม',
  'ใ/house-2z3d2': 'casa-city-ramkhamhaeng-house-3-bed-185sqm-bang-kapi',
  'ให้เช่าบ้าน-เพอร์เฟค-พาร์ค-เวสต์เกต-3-ห้องนอน-2-ห้องน้ำ/house-cg6c8': 'perfect-park-westgate-house-3-bed-120sqm-bang-yai',
  'เช่าหอพัก-ห้องพัก-mxft1nld': 'ฟีนิกซ์-สวีท-ศรีนครินทร์-อพาร์ทเม้นท์-สวนหลวง',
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
  // Earlier public slugs from this PR. Each value is the database slug, so
  // the redirect lands on the final public slug in one hop.
  'metro-luxe-rama-4-fl-7-khlong-toei': 'เช่าคอนโด-metro-luxe-rama-4-ชั้น-7-ห้องใหม่-mqzfhp7r',
  'metro-luxe-rama-4-1-bed-fl-7-khlong-toei': 'เช่าคอนโด-metro-luxe-rama-4-ชั้น-7-ห้องใหม่-mqzfhp7r',
  'metro-luxe-rama-4-fl-6-khlong-toei': 'for-rent-metro-luxe-rama-4-flr-6-near-bts-thong-lor/condo-bmc97',
  'metro-luxe-rama-4-1-bed-fl-6-khlong-toei': 'for-rent-metro-luxe-rama-4-flr-6-near-bts-thong-lor/condo-bmc97',
  'the-sky-sukhumvit-bang-na': 'the-sky-sukhumvit/condo-dbd7h',
  'the-sky-sukhumvit-1-bed-bang-na': 'the-sky-sukhumvit/condo-dbd7h',
  'the-sky-sukhumvit-bang-na-2': 'the-sky-sukhumvit/condo-wxbl0',
  'the-sky-sukhumvit-1-bed-bang-na-2': 'the-sky-sukhumvit/condo-wxbl0',
  'aguston-sukhumvit-22-khlong-toei': 'aguston-sukhumvit-22/condo-0j4gd',
  'aguston-sukhumvit-22-2-bed-fl-30-khlong-toei': 'aguston-sukhumvit-22/condo-0j4gd',
  'lpn-condo-suanplu-sathon': 'ให้เช่า-คอนโด-ลุมพินี-เพลส-สวนพลู-สาทร-mr4cgxgy',
  'laidback-place-sukhumvit-71': 'เลดแบ็ค-เพลส-ที่พักสุขุมวิท-71-mr4d43l2',
  'office-p-park-residence-on-nut-suvarnabhumi': 'fully-furnish-office-for-rent-p-park-residence-onnut-suvarnhabhumi-mr4lvzow',
  'domethong-apartment-bts-yaek-kor-por-or-sai-mai': 'domethong-apartment-for-rent-near-bts-kor-por-or-fecvp',
  'p-apartment-charan-37-mrt-bang-khun-non': 'p-apartment-for-rent-studio-unit-at-charansanitwong-37--g0odx',
  'bannai-ratchada-soi-5-mrt-soonwatthanatham': 'บ้านใน-รัชดา-ซอย5-efa24722',
  'สโมสรพัทยา-บางละมุง': 'ศ/condo-7itdg',
  'ทาวน์เฮ้าส์-เสรีไทย-บึงกุ่ม': 'ทาวน์เฮ้าส์-เสรีไทย/house-ucebn',
  'casa-city-ramkhamhaeng-bang-kapi': 'ใ/house-2z3d2',
  'perfect-park-westgate-bang-yai': 'ให้เช่าบ้าน-เพอร์เฟค-พาร์ค-เวสต์เกต-3-ห้องนอน-2-ห้องน้ำ/house-cg6c8',
  'ฟีนิกซ์-สวีท-ศรีนครินทร์-สวนหลวง': 'เช่าหอพัก-ห้องพัก-mxft1nld',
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
  for (const alias of Object.keys(EXTRA_SLUG_ALIASES)) taken.add(alias)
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
