/**
 * Search matching for /search — places (stations, districts), keyword parsing
 * and fuzzy matching. Pure functions, no React, so the rules can be reasoned
 * about and tested on their own.
 *
 * WHY CLIENT-SIDE
 *   /search loads every active listing once and filters in the browser. At
 *   today's inventory that is the fastest option and needs no new
 *   infrastructure. If inventory grows into the thousands, this logic moves
 *   into a Postgres function; the rules here are the spec for it.
 *
 * An English area name is one phrase. "Bang Na" and "Bangna" are the district
 * บางนา; they are not the fragments "bang" and "na".
 */

import { STATIONS, STATION_BY_ID, type Station } from '@/lib/stations'
import { LANDMARKS, LANDMARK_BY_ID, LANDMARK_ICON, type Landmark } from '@/lib/landmarks'
import type { Building, PlaceList } from '@/lib/search-places'
import { DISTRICT_EN_BY_PAIR } from '@/lib/thai-districts.generated'
import { stripDistrictPrefix } from '@/lib/geo-i18n'
import { DEFAULT_AMENITIES } from '@/lib/amenities'

export type Locale = 'th' | 'en'

// ── The place list in use ────────────────────────────────────────────────────
//
// Starts as the built-in lists. /search swaps in the admin-edited list (see
// lib/search-places.ts) once /api/search-places answers; the server merges it
// itself and passes it to the functions that take a `list`.

let STATION_LIST: Station[] = STATIONS
let LANDMARK_LIST: Landmark[] = LANDMARKS
let BUILDING_LIST: Building[] = []
let STATION_INDEX: Record<string, Station> = STATION_BY_ID
let LANDMARK_INDEX: Record<string, Landmark> = LANDMARK_BY_ID
let BUILDING_INDEX: Record<string, Building> = {}

export function setPlaceList(list: PlaceList): void {
  STATION_LIST = list.stations
  LANDMARK_LIST = list.landmarks
  BUILDING_LIST = list.buildings
  STATION_INDEX = Object.fromEntries(list.stations.map(s => [s.id, s]))
  LANDMARK_INDEX = Object.fromEntries(list.landmarks.map(l => [l.id, l]))
  BUILDING_INDEX = Object.fromEntries(list.buildings.map(b => [b.id, b]))
  STATION_ALIASES = list.stations.map(s => [norm(s.th), norm(s.en)])
}

export function stationById(id: string): Station | undefined {
  return STATION_INDEX[id]
}

// ── Distance ─────────────────────────────────────────────────────────────────

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLng = (lng2 - lng1) * Math.PI / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/**
 * Nearest station to a point, or null when none is within `maxKm`. A listing
 * 6 km from the nearest line is not "near BTS" anything, and saying so would be
 * the kind of claim a tenant checks on a map and stops trusting us over.
 */
export function nearestStation(lat: number, lng: number, maxKm = 3): { station: Station; km: number } | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  let best: { station: Station; km: number } | null = null
  for (const s of STATION_LIST) {
    const km = haversineKm(lat, lng, s.lat, s.lng)
    if (!best || km < best.km) best = { station: s, km }
  }
  return best && best.km <= maxKm ? best : null
}

/** Stations within `maxKm`, closest first — what a listing page lists as "nearby". */
export function nearbyStations(
  lat: number, lng: number, maxKm = 2, limit = 3, stations: Station[] = STATION_LIST,
): { station: Station; km: number }[] {
  if (!isFinite(lat) || !isFinite(lng)) return []
  return stations
    .map(s => ({ station: s, km: haversineKm(lat, lng, s.lat, s.lng) }))
    .filter(x => x.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, limit)
}

/** Landmarks within `maxKm`, closest first — the listing page's "What's nearby". */
export function nearbyLandmarks(
  lat: number, lng: number, maxKm = 3, landmarks: Landmark[] = LANDMARK_LIST,
): { landmark: Landmark; km: number }[] {
  if (!isFinite(lat) || !isFinite(lng)) return []
  return landmarks
    .map(l => ({ landmark: l, km: haversineKm(lat, lng, l.lat, l.lng) }))
    .filter(x => x.km <= maxKm)
    .sort((a, b) => a.km - b.km)
}

export function stationLabel(s: Station, locale: Locale): string {
  return `${s.systems.join('/')} ${locale === 'en' ? s.en : s.th}`
}

/** "450 m" under a kilometre, "1.2 km" above — how people say walking distance. */
export function distanceLabel(km: number, locale: Locale): string {
  if (km < 1) return `${Math.max(50, Math.round(km * 1000 / 50) * 50)} ${locale === 'en' ? 'm' : 'ม.'}`
  return `${km.toFixed(1)} ${locale === 'en' ? 'km' : 'กม.'}`
}

// ── Normalising text ─────────────────────────────────────────────────────────

/**
 * Lower-case, drop spaces and punctuation, and fold the common Thai spelling
 * slips (เเ typed for แ). "On Nut", "onnut" and "On-Nut" all become "onnut".
 */
export function norm(s: string): string {
  return String(s ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/เเ/g, 'แ')
    .replace(/[\s\-_.,/()'"’]+/g, '')
}

/** Edit distance, capped: returns cap+1 as soon as it is exceeded. */
function editDistance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      rowMin = Math.min(rowMin, cur[j])
    }
    if (rowMin > cap) return cap + 1
    prev = cur
  }
  return prev[b.length]
}

/**
 * Does `term` appear in `hay`?
 *
 * `hay` is a `|`-joined list of whole words and short phrases (see haystack).
 * A Latin term has to equal one of those, not sit inside a longer word: "na"
 * is not "near" or "Narada", and "bang" is not "Bang Na" or "Bangkok". Thai
 * still matches as a substring, because Thai has no spaces to split words on.
 * One typo is allowed only for a longer Latin word, and only against a whole
 * token — a sliding window made "bangna" match "Bang Yai" and "Bang Lamung".
 */
function fuzzyIncludes(hay: string, term: string): boolean {
  if (!term) return true
  const parts = hay.split('|').filter(Boolean)
  const latin = /^[a-z0-9]+$/.test(term)
  if (!latin) return parts.some(p => p.includes(term))
  if (parts.some(p => p === term)) return true
  // "sukhumvit22" and "rama4" are the place plus a number, still that place.
  if (parts.some(p => p.startsWith(term) && /^\d+$/.test(p.slice(term.length)))) return true
  if (term.length < 5) return false
  const allowed = term.length >= 8 ? 2 : 1
  return parts.some(p => Math.abs(p.length - term.length) <= allowed && editDistance(p, term, allowed) <= allowed)
}

// ── Synonyms ─────────────────────────────────────────────────────────────────

/** Different words people type for the same property type. Keys are Property['propertyType']. */
const TYPE_WORDS: Record<string, string[]> = {
  Condo:      ['คอนโด', 'คอนโดมิเนียม', 'condo', 'condominium'],
  Apartment:  ['อพาร์ทเม้นท์', 'อพาร์ตเมนต์', 'อพาร์ทเมนท์', 'อพาร์ทเมนต์', 'apartment', 'apt', 'หอพัก', 'หอ', 'ห้องเช่า', 'บ้าน', 'house'],
  Office:     ['ออฟฟิศ', 'ออฟฟิส', 'สำนักงาน', 'office'],
  'Co-Working': ['โคเวิร์กกิ้ง', 'โคเวิร์คกิ้ง', 'coworking', 'cowork'],
}

/** Extra words that mean an amenity, beyond its Thai and English names. */
const AMENITY_WORDS: Record<string, string[]> = {
  'เลี้ยงสัตว์ได้': ['pet', 'pets', 'petfriendly', 'สัตว์เลี้ยง', 'หมา', 'แมว'],
  'สระว่ายน้ำ':   ['pool', 'swimming', 'สระ'],
  'ห้องออกกำลังกาย (GYM)': ['gym', 'fitness', 'ฟิตเนส', 'ยิม'],
  'ที่จอดรถ':     ['parking', 'carpark', 'จอดรถ'],
  'เฟอร์นิเจอร์พร้อมอยู่': ['furnished', 'fullyfurnished'],
}

/**
 * Thai ↔ English spellings of roads and neighbourhoods people search by, beyond
 * station names (those come from lib/stations). An owner writes "สุขุมวิท" in
 * the address; a tenant types "sukhumvit"; both should meet.
 */
const PLACE_ALIASES: string[][] = [
  ['สุขุมวิท', 'sukhumvit'], ['สีลม', 'silom'], ['สาทร', 'sathorn', 'sathon'],
  ['พระราม9', 'rama9', 'ramaix'], ['พระราม4', 'rama4'], ['พระราม3', 'rama3'],
  ['รัชดา', 'ratchada', 'ratchadaphisek'], ['ลาดพร้าว', 'ladprao', 'latprao', 'latphrao'],
  ['ทองหล่อ', 'thonglor', 'thonglo', 'thonglo'], ['เอกมัย', 'ekkamai', 'ekamai'],
  ['อารีย์', 'ari', 'aree'], ['พหลโยธิน', 'phahonyothin', 'phaholyothin'],
  ['อ่อนนุช', 'onnut'], ['บางนา', 'bangna'], ['พร้อมพงษ์', 'phromphong', 'phrompong'],
  ['อโศก', 'asok', 'asoke'], ['รามคำแหง', 'ramkhamhaeng'], ['ห้วยขวาง', 'huaikhwang', 'huaykwang'],
  ['จตุจักร', 'chatuchak', 'jatujak'], ['เพชรบุรี', 'phetchaburi', 'petchaburi'],
  ['เพลินจิต', 'ploenchit', 'phloenchit'], ['ชิดลม', 'chidlom', 'chitlom'], ['สยาม', 'siam'],
  ['ราชเทวี', 'ratchathewi'], ['บางซื่อ', 'bangsue'], ['วงเวียนใหญ่', 'wongwianyai'],
  ['ประตูน้ำ', 'pratunam'], ['พญาไท', 'phayathai'], ['สะพานควาย', 'saphankhwai', 'saphankwai'],
  ['อุดมสุข', 'udomsuk'], ['แบริ่ง', 'bearing'], ['ศรีนครินทร์', 'srinakarin', 'srinagarindra'],
  ['บางกะปิ', 'bangkapi'], ['ลาดกระบัง', 'latkrabang', 'ladkrabang'], ['นนทบุรี', 'nonthaburi'],
]

let STATION_ALIASES: string[][] = STATIONS.map(s => [norm(s.th), norm(s.en)])

const AMENITY_EN_TO_TH: Record<string, string> = Object.fromEntries(
  DEFAULT_AMENITIES.map(a => [norm(a.name_en), a.name_th]),
)

// ── Places: stations, landmarks, districts and map points ───────────────────

export type Place =
  | { kind: 'station'; station: Station }
  | { kind: 'landmark'; landmark: Landmark }
  /** A property name with coordinates, from the admin list. */
  | { kind: 'building'; building: Building }
  | { kind: 'district'; th: string; en: string }
  /** Found by the map lookup for something we have no list entry for. */
  | { kind: 'point'; name: string; lat: number; lng: number }

/** The point a place's distance is measured from, or null for a district (an area, not a point). */
export function placePoint(p: Place): { lat: number; lng: number } | null {
  if (p.kind === 'station') return { lat: p.station.lat, lng: p.station.lng }
  if (p.kind === 'landmark') return { lat: p.landmark.lat, lng: p.landmark.lng }
  if (p.kind === 'building') return { lat: p.building.lat, lng: p.building.lng }
  if (p.kind === 'point') return { lat: p.lat, lng: p.lng }
  return null
}

export function placeIcon(p: Place): string {
  if (p.kind === 'station') return 'train'
  if (p.kind === 'landmark') return LANDMARK_ICON[p.landmark.kind]
  if (p.kind === 'building') return 'apartment'
  return 'location_on'
}

/**
 * Roughly Bangkok and its suburbs. A map-lookup result outside it is a
 * same-named place elsewhere in Thailand, not what a renter here meant.
 */
export function inGreaterBangkok(lat: number, lng: number): boolean {
  return lat >= 13.45 && lat <= 14.15 && lng >= 100.25 && lng <= 100.95
}

const BKK_DISTRICTS: { th: string; en: string }[] = Object.entries(DISTRICT_EN_BY_PAIR)
  .filter(([pair]) => pair.startsWith('กรุงเทพมหานคร|'))
  .map(([pair, en]) => ({ th: pair.split('|')[1], en }))

/** Other spellings of a station's English name, e.g. Asok → asoke. */
function aliasesFor(enNorm: string): string[] {
  const group = PLACE_ALIASES.find(g => g.includes(enNorm))
  return group ? group.filter(w => w !== enNorm) : []
}

export function placeKey(p: Place): string {
  if (p.kind === 'station') return `station:${p.station.id}`
  if (p.kind === 'landmark') return `landmark:${p.landmark.id}`
  if (p.kind === 'building') return `building:${p.building.id}`
  if (p.kind === 'point') return `point:${p.lat},${p.lng}`
  return `district:${p.th}`
}

export function placeLabel(p: Place, locale: Locale): string {
  if (p.kind === 'station') return stationLabel(p.station, locale)
  if (p.kind === 'landmark') return locale === 'en' ? p.landmark.en : p.landmark.th
  if (p.kind === 'building') return locale === 'en' && p.building.en ? p.building.en : p.building.th
  if (p.kind === 'point') return p.name
  return locale === 'en' ? p.en : `เขต${p.th}`
}

/** URL form: ?station=E4, ?landmark=chula, ?building=<id>, ?district=บางนา or ?at=13.74,100.53&name=… */
export function placeFromParams(
  station: string | null, district: string | null,
  landmark: string | null = null, at: string | null = null, name: string | null = null,
  building: string | null = null,
): Place | null {
  if (station && STATION_INDEX[station]) return { kind: 'station', station: STATION_INDEX[station] }
  if (landmark && LANDMARK_INDEX[landmark]) return { kind: 'landmark', landmark: LANDMARK_INDEX[landmark] }
  if (building && BUILDING_INDEX[building]) return { kind: 'building', building: BUILDING_INDEX[building] }
  if (at) {
    const [lat, lng] = at.split(',').map(Number)
    if (isFinite(lat) && isFinite(lng) && inGreaterBangkok(lat, lng)) return { kind: 'point', name: name || at, lat, lng }
  }
  if (district) {
    const bare = stripDistrictPrefix(district)
    const d = BKK_DISTRICTS.find(x => x.th === bare)
    if (d) return { kind: 'district', ...d }
  }
  return null
}

/**
 * Places matching what has been typed so far, best first: names that start
 * with the text before names that merely contain it; stations, then property
 * names and landmarks, then districts.
 */
export function suggestPlaces(q: string, limit = 8): Place[] {
  const n = norm(q).replace(/^(bts|mrt|arl|srt|เขต)/, '')
  if (!n) return []
  // One- and two-letter input matches the start of a name only; anything
  // looser lists half the network.
  const loose = n.length >= 3
  const scored: { place: Place; score: number }[] = []
  const candidates: { place: Place; names: string[]; base: number }[] = [
    ...STATION_LIST.map(s => ({ place: { kind: 'station' as const, station: s }, names: [norm(s.th), norm(s.en), ...aliasesFor(norm(s.en))], base: 0 })),
    ...BUILDING_LIST.map(b => ({ place: { kind: 'building' as const, building: b }, names: [norm(b.th), norm(b.en), ...(b.aliases ?? []).map(norm)].filter(Boolean), base: 0.5 })),
    ...LANDMARK_LIST.map(l => ({ place: { kind: 'landmark' as const, landmark: l }, names: [norm(l.th), norm(l.en), ...(l.aliases ?? []).map(norm)], base: 0.5 })),
    ...BKK_DISTRICTS.map(d => ({ place: { kind: 'district' as const, ...d }, names: [norm(d.th), norm(d.en)], base: 1 })),
  ]
  for (const c of candidates) {
    if (c.names.some(x => x.startsWith(n))) scored.push({ place: c.place, score: c.base })
    else if (loose && c.names.some(x => x.includes(n))) scored.push({ place: c.place, score: 2 + c.base })
  }
  // A typo only when nothing matched as typed — otherwise "thong" would also
  // offer every station with "phong" in it.
  if (!scored.length && n.length >= 5) {
    for (const c of candidates) if (c.names.some(x => fuzzyIncludes(x, n))) scored.push({ place: c.place, score: 4 + c.base })
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, limit).map(x => x.place)
}

// ── Areas: a romanized name is the whole district ───────────────────────────
//
// "Bang Na", "Bangna" and "บางนา" are one place. Matching each Latin piece as
// a substring is what made "Bang Na" return Bangkok Noi, Din Daeng, Sathon
// and Bang Kapi, and what made a one-character slip in "bangna" hit Bang Yai.

const DISTRICT_TH_BY_KEY: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>()
  const blocked = new Set<string>()
  const add = (key: string, th: string) => {
    const k = norm(key)
    if (!k || blocked.has(k)) return
    const prev = map.get(k)
    if (!prev) { map.set(k, th); return }
    // Two different districts share this spelling ("Bang Sai" is both บางซ้าย
    // and บางไทร). Don't guess; let the text match either listing.
    if (prev !== th) { map.delete(k); blocked.add(k) }
  }
  const thaiNames = new Set<string>()
  for (const [pair, en] of Object.entries(DISTRICT_EN_BY_PAIR)) {
    const th = pair.slice(pair.indexOf('|') + 1)
    thaiNames.add(th)
    add(th, th)
    add(en, th)
  }
  for (const group of PLACE_ALIASES) {
    const ths = group.filter(w => thaiNames.has(w))
    if (ths.length !== 1) continue
    for (const w of group) add(w, ths[0])
  }
  return map
})()

/** A single very short Latin word ("Li", "Pai", "Song") is a district somewhere, but also just a word. */
function isDistrictQuery(key: string, spanLen: number): boolean {
  if (!DISTRICT_TH_BY_KEY.has(key)) return false
  if (/[ก-๙]/.test(key)) return true
  if (spanLen >= 2) return true
  return key.length >= 5
}

/** Spellings of one station or neighbourhood, or null when `key` isn't one. */
function placeGroup(key: string): string[] | null {
  if (!key) return null
  for (const group of [...PLACE_ALIASES, ...STATION_ALIASES]) {
    if (group.some(w => norm(w) === key)) return group.map(w => norm(w)).filter(Boolean)
  }
  return null
}

/**
 * Words, plus each run of 2–4 consecutive words joined. "Thong Lo" can then
 * be found as "thonglo", while the description is not crushed into one string
 * — crushing it is what made "bang" at the end of one word and "na" at the
 * start of the next look like Bang Na.
 */
function textTokens(value: string): string[] {
  const words = String(value ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/เเ/g, 'แ')
    // Split on punctuation only. Thai vowels and tone marks sit in the same
    // block as the consonants; treating "non-letters" as a gap turns ผาสุข into ผาส + ข.
    .split(/[^0-9a-z\u0E00-\u0E7F]+/)
    .filter(Boolean)
  const out = [...words]
  for (let i = 0; i < words.length; i++) {
    let joined = words[i]
    const limit = Math.min(4, words.length - i)
    for (let n = 1; n < limit; n++) {
      joined += words[i + n]
      out.push(joined)
    }
  }
  return out
}

/** Latin phrases match a whole token; Thai still matches inside an unspaced phrase. */
function tokenHasPhrase(token: string, phrase: string): boolean {
  if (token === phrase) return true
  if (!/^[a-z0-9]+$/.test(phrase)) return phrase.length >= 2 && token.includes(phrase)
  return phrase.length >= 4 && token.startsWith(phrase) && /^\d+$/.test(token.slice(phrase.length))
}

// ── Keyword parsing ──────────────────────────────────────────────────────────

export type ParsedQuery = {
  types: string[]
  priceMin?: number
  priceMax?: number
  beds?: number
  terms: string[]
}

function toBaht(num: string, k?: string): number {
  const n = parseFloat(num.replace(/,/g, ''))
  return k ? n * 1000 : n
}

/**
 * Pull the structured parts out of a free-text query, and leave the rest as
 * terms to match against the listing text:
 *   "คอนโด อโศก ไม่เกิน 15000"  → type Condo, max ฿15,000, terms [อโศก]
 *   "2 bed under 20k pet"      → 2 bedrooms, max ฿20,000, terms [pet]
 */
export function parseQuery(raw: string): ParsedQuery {
  let q = ` ${String(raw ?? '').toLowerCase()} `
  const out: ParsedQuery = { types: [], terms: [] }

  const range = q.match(/(\d[\d,.]*)\s*(k)?\s*(?:-|–|ถึง|to)\s*(\d[\d,.]*)\s*(k)?/)
  if (range) {
    out.priceMin = toBaht(range[1], range[2] || range[4])
    out.priceMax = toBaht(range[3], range[4])
    q = q.replace(range[0], ' ')
  }
  const max = q.match(/(?:ไม่เกิน|ต่ำกว่า|under|below|max|<)\s*฿?\s*(\d[\d,.]*)\s*(k)?/)
  if (max) { out.priceMax = toBaht(max[1], max[2]); q = q.replace(max[0], ' ') }
  const min = q.match(/(?:มากกว่า|ขั้นต่ำ|over|above|from|min|>)\s*฿?\s*(\d[\d,.]*)\s*(k)?/)
  if (min) { out.priceMin = toBaht(min[1], min[2]); q = q.replace(min[0], ' ') }

  const beds = q.match(/(\d)\s*(?:ห้องนอน|นอน|bed(?:room)?s?|br)(?=\s|$)/)
  if (beds) { out.beds = Number(beds[1]); q = q.replace(beds[0], ' ') }
  if (/(?:สตูดิโอ|studio)/.test(q)) { out.beds = 0; q = q.replace(/สตูดิโอ|studio/g, ' ') }

  for (const [type, words] of Object.entries(TYPE_WORDS)) {
    // Longest first, so "คอนโดมิเนียม" is consumed whole rather than leaving "มิเนียม".
    for (const w of [...words].sort((a, b) => b.length - a.length)) {
      if (q.includes(w)) {
        if (!out.types.includes(type)) out.types.push(type)
        q = q.split(w).join(' ')
      }
    }
  }

  // Words that only glue a query together and would otherwise have to match.
  // Kept when they are part of a real name: "Bangkok Noi" is a district, and
  // dropping "bangkok" would leave the fragment "noi".
  const STOP = new Set(['เช่า', 'ให้เช่า', 'ใกล้', 'แถว', 'ย่าน', 'rent', 'forrent', 'for', 'near', 'in', 'the', 'a', 'bts', 'mrt', 'บาท', 'thb', 'baht', '฿', 'bangkok', 'กรุงเทพ', 'กรุงเทพฯ', 'กรุงเทพมหานคร', 'กทม', 'thailand'])
  const tokens = q.split(/\s+/).map(norm).filter(Boolean)
  const keep = new Set<number>()
  for (let len = tokens.length; len >= 1; len--) {
    for (let i = 0; i + len <= tokens.length; i++) {
      const key = tokens.slice(i, i + len).join('')
      const area = isDistrictQuery(key, len) || (placeGroup(key) !== null && !DISTRICT_TH_BY_KEY.has(key))
      if (!area) continue
      for (let k = i; k < i + len; k++) keep.add(k)
    }
  }
  out.terms = tokens.filter((t, i) => keep.has(i) || !STOP.has(t))
  return out
}

// ── Matching a listing ───────────────────────────────────────────────────────

export type Searchable = {
  title: string
  titleEn?: string
  excerpt?: string
  address?: string
  district?: string
  districtEn?: string | null
  amenities?: string[]
  nearest?: { station: Station; km: number } | null
}

/** Everything a tenant might type that should find this listing, normalised once. */
export function haystack(l: Searchable): string {
  const parts = [l.title, l.titleEn, l.excerpt, l.address]
  for (const a of l.amenities ?? []) {
    parts.push(a)
    parts.push(...(AMENITY_WORDS[a] ?? []))
    const en = DEFAULT_AMENITIES.find(x => x.name_th === a)?.name_en
    if (en) parts.push(en)
  }
  const seen = new Set<string>()
  const tokens: string[] = []
  const add = (t: string) => {
    if (!t || seen.has(t)) return
    seen.add(t)
    tokens.push(t)
  }
  for (const p of parts) if (p) for (const t of textTokens(String(p))) add(t)
  // The district and the nearest station are stored as one phrase each.
  // Splitting "Bang Na" into the words "bang" and "na" is the bug.
  if (l.district) add(norm(stripDistrictPrefix(l.district)))
  if (l.districtEn) add(norm(l.districtEn))
  if (l.nearest && l.nearest.km <= 1.5) {
    add(norm(l.nearest.station.th))
    add(norm(l.nearest.station.en))
    for (const w of textTokens(l.nearest.station.th)) add(w)
    // "bang" is the first word of Bang Phlat, Bang Kapi, Bangkok Noi… Keeping
    // only the longer words stops that fragment matching every one of them,
    // while "Sirikit" or "Phrao" still finds the station.
    for (const w of textTokens(l.nearest.station.en)) {
      if (/^[a-z0-9]+$/.test(w) && w.length >= 5) add(w)
    }
  }
  for (const group of [...PLACE_ALIASES, ...STATION_ALIASES]) {
    const phrases = group.map(w => norm(w)).filter(w => w.length >= 4)
    if (!phrases.some(w => tokens.some(t => tokenHasPhrase(t, w)))) continue
    for (const w of group) add(norm(w))
  }
  return tokens.join('|')
}

function termOk(hay: string, term: string): boolean {
  if (fuzzyIncludes(hay, term)) return true
  const th = AMENITY_EN_TO_TH[term]
  return !!th && fuzzyIncludes(hay, norm(th))
}

/**
 * `enforceDistrict` is the search filter: a query that names a district
 * matches that district only. Ranking passes false and just looks at the text
 * it was given (a building name, usually).
 */
function matchTerms(hay: string, terms: string[], district: string, enforceDistrict: boolean): boolean {
  if (!terms.length) return true

  // Longest run of words first, so "Lat Phrao 71" is that station and
  // "Lat Phrao" is the district, rather than "lat" and "phrao" separately.
  for (let len = terms.length; len >= 1; len--) {
    for (let i = 0; i + len <= terms.length; i++) {
      const key = terms.slice(i, i + len).join('')
      const rest = terms.slice(0, i).concat(terms.slice(i + len))
      if (isDistrictQuery(key, len)) {
        const area = DISTRICT_TH_BY_KEY.get(key)
        if (!area) continue
        if (enforceDistrict && stripDistrictPrefix(district) !== area) return false
        if (!enforceDistrict && !fuzzyIncludes(hay, key)) return false
        return matchTerms(hay, rest, district, enforceDistrict)
      }
      // A short district word ("Song", "Li") stays an ordinary word.
      if (DISTRICT_TH_BY_KEY.has(key)) continue
      const group = placeGroup(key)
      if (!group) continue
      if (!group.some(w => fuzzyIncludes(hay, w))) return false
      return matchTerms(hay, rest, district, enforceDistrict)
    }
  }

  return terms.every(t => termOk(hay, t))
}

/**
 * Does this listing answer the query?
 * An area name ("Bang Na", "Bangna", "Lat Phrao", "ลาดพร้าว") matches the
 * listing's district. Anything else has to appear as a whole word, so a short
 * piece of one word cannot hit a different word.
 */
export function matchesListing(hay: string, terms: string[], district: string | null | undefined): boolean {
  return matchTerms(hay, terms, district ?? '', true)
}

/** Text match only — name ranking has no district to enforce. */
export function matchesTerms(hay: string, terms: string[]): boolean {
  return matchTerms(hay, terms, '', false)
}

// ── Ranking by relevance ─────────────────────────────────────────────────────

/** A listing's names (Thai and English), normalised, for name-first ranking. */
export function nameKey(titleTh?: string | null, titleEn?: string | null): string {
  return [titleTh, titleEn].filter(Boolean).map(t => norm(String(t))).join('|')
}

/**
 * How well a listing's name answers what was typed; lower ranks higher.
 *   0  a name starts with the whole phrase ("st apartment" → ST Apartment)
 *   1  a name contains the whole phrase
 *   2  a name contains every leftover word
 *   3  the words only appear elsewhere (description, address, amenities)
 * The whole phrase is matched before type words are taken out, because a
 * building is often named after its type ("ST Apartment", "P Apartment").
 * Fair Rotation still orders listings within a tier.
 */
export function relevanceTier(names: string, raw: string, terms: string[]): number {
  const phrase = norm(raw)
  if (phrase.length >= 2) {
    const parts = names.split('|')
    if (parts.some(p => p.startsWith(phrase))) return 0
    if (parts.some(p => p.includes(phrase))) return 1
  }
  // Names are stored as one compacted string per language, so "every word"
  // is still a substring here. The strict whole-word rule is for filtering.
  if (terms.length && terms.every(t => names.split('|').some(p => p.includes(t)))) return 2
  return 3
}
