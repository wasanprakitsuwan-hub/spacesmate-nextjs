/**
 * Project pages: one URL for a building that holds several units.
 *
 * The route carries the type, so the slug does not repeat it:
 *   /condo/the-sky-sukhumvit-bang-na
 *   /house/<village>-<district>   only when 2+ houses share the village
 *   /office/<tower>-<district>    only when 2+ offices share the tower
 * Townhouses use /house/, because the stored type is house. /building stays
 * the older property-name registry.
 *
 * Who gets a page
 *   Condos always do, even with one unit.
 *   Houses and townhouses do when 2 or more active listings resolve to the
 *   same project (a หมู่บ้าน). Offices do when 2 or more resolve to the same
 *   tower. A single house, a single office, an apartment, a co-working space
 *   and a shophouse (อาคารพาณิชย์) do not.
 *
 * Grouping
 *   property_name_id when the listing is linked to a registered building.
 *   Otherwise the normalized project name plus the district. Listings that
 *   share that key share the page.
 */
import { cache } from 'react'
import { createServerClient } from '@/lib/supabase'
import {
  projectGroupKey, projectKind, projectRouteSlug, publicListingSlug,
  type CleanSlugInput,
} from '@/lib/clean-slugs'
import { hreflang } from '@/lib/hreflang'
import type { Metadata } from 'next'
import { DEFAULT_OG_IMAGE } from '@/lib/root-metadata'

export type ProjectKind = 'condo' | 'house' | 'office'

export type ProjectUnit = {
  slug: string
  titleTh: string
  titleEn: string | null
  priceFrom: number
  bedrooms: number | null
  floor: number | null
  areaSqm: number | null
  image: string
}

export type ProjectView = {
  kind: ProjectKind
  slug: string
  nameTh: string
  nameEn: string | null
  district: string | null
  count: number
  indexable: boolean
  priceFrom: number | null
  lat: number | null
  lng: number | null
  units: ProjectUnit[]
  nameId: string | null
}

type Row = {
  slug: string
  title_th: string
  title_en: string | null
  property_type: string
  district: string | null
  province: string | null
  address_th: string | null
  bedrooms: number | null
  floor: number | null
  area_sqm: number | null
  price_from: number | null
  lat: number | null
  lng: number | null
  images: string[] | null
  property_name_id: string | null
  created_at: string | null
  property_names: { name_th: string | null; name_en: string | null; lat: number | null; lng: number | null } | { name_th: string | null; name_en: string | null; lat: number | null; lng: number | null }[] | null
}

function nameRow(row: Row) {
  const n = row.property_names
  if (!n) return null
  return Array.isArray(n) ? n[0] ?? null : n
}

function asInput(row: Row): CleanSlugInput {
  const named = nameRow(row)
  return {
    titleTh: named?.name_th || row.title_th,
    titleEn: named?.name_en || row.title_en,
    district: row.district,
    province: row.province,
    address: row.address_th,
    propertyType: row.property_type,
    bedrooms: row.bedrooms,
    floor: row.floor,
    areaSqm: row.area_sqm,
    propertyNameId: row.property_name_id,
  }
}

function cover(images: string[] | null): string {
  const list = Array.isArray(images) ? images : []
  return list.find(i => i.startsWith('https://') || i.startsWith('/')) || ''
}

export const loadProjectPages = cache(async (): Promise<ProjectView[]> => {
  try {
    const { data, error } = await createServerClient()
      .from('properties')
      .select('slug, title_th, title_en, property_type, district, province, address_th, bedrooms, floor, area_sqm, price_from, lat, lng, images, property_name_id, created_at, property_names(name_th, name_en, lat, lng)')
      .eq('listing_status', 'active')
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .limit(5000)
    if (error || !data) return []
    const rows = data as unknown as Row[]
    const counts = new Map<string, number>()
    for (const row of rows) {
      const key = projectGroupKey(asInput(row))
      counts.set(key, (counts.get(key) || 0) + 1)
    }
    const groups = new Map<string, Row[]>()
    for (const row of rows) {
      const input = asInput(row)
      const shared = (counts.get(projectGroupKey(input)) || 0) >= 2
      const kind = projectKind({ ...input, sharedProject: shared })
      if (!kind) continue
      const key = projectGroupKey(input)
      const list = groups.get(key) || []
      list.push(row)
      groups.set(key, list)
    }
    const used = new Set<string>()
    const pages: ProjectView[] = []
    const ordered = Array.from(groups.entries()).sort((a, b) => {
      const ta = Date.parse(a[1][0]?.created_at || '') || 0
      const tb = Date.parse(b[1][0]?.created_at || '') || 0
      return ta - tb
    })
    for (const [key, list] of ordered) {
      const input = asInput(list[0])
      const shared = list.length >= 2
      const kind = projectKind({ ...input, sharedProject: shared })
      if (!kind) continue
      const base = projectRouteSlug(input, kind)
      let slug = base
      let n = 1
      while (used.has(`${kind}:${slug}`)) {
        n += 1
        slug = `${base}-${n}`
      }
      used.add(`${kind}:${slug}`)
      const named = nameRow(list[0])
      const prices = list.map(r => Number(r.price_from) || 0).filter(n => n > 0)
      const pin = list.find(r => r.lat && r.lng) || null
      const namedPin = named?.lat && named?.lng ? named : null
      pages.push({
        kind,
        slug,
        nameTh: named?.name_th || list[0].title_th,
        nameEn: named?.name_en || list[0].title_en,
        district: list[0].district,
        count: list.length,
        indexable: list.length >= 1,
        priceFrom: prices.length ? Math.min(...prices) : null,
        lat: pin ? Number(pin.lat) : (namedPin ? Number(namedPin.lat) : null),
        lng: pin ? Number(pin.lng) : (namedPin ? Number(namedPin.lng) : null),
        nameId: key.startsWith('id:') ? key.slice(3) : null,
        units: list
          .map(r => ({
            slug: publicListingSlug(r.slug),
            titleTh: r.title_th,
            titleEn: r.title_en,
            priceFrom: Number(r.price_from) || 0,
            bedrooms: r.bedrooms,
            floor: r.floor,
            areaSqm: r.area_sqm == null ? null : Number(r.area_sqm),
            image: cover(r.images),
          }))
          .sort((a, b) => (a.priceFrom || Infinity) - (b.priceFrom || Infinity)),
      })
    }
    return pages
  } catch (err) {
    console.error('project pages:', err instanceof Error ? err.message : err)
    return []
  }
})

export async function loadProject(slug: string, kind: ProjectKind): Promise<ProjectView | null> {
  let decoded = slug
  try { decoded = decodeURIComponent(slug) } catch { /* keep */ }
  const pages = await loadProjectPages()
  return pages.find(p => p.kind === kind && p.slug === decoded) ?? null
}

/** The project page a unit belongs on, or null for a standalone listing. */
export async function projectForListing(raw: {
  slug?: string
  property_name_id?: string | null
}): Promise<ProjectView | null> {
  if (!raw?.slug && !raw?.property_name_id) return null
  const pages = await loadProjectPages()
  const pub = raw.slug ? publicListingSlug(String(raw.slug)) : ''
  return pages.find(p =>
    (raw.property_name_id && p.nameId === raw.property_name_id) ||
    (pub && p.units.some(u => u.slug === pub)),
  ) ?? null
}

export function projectPath(kind: ProjectKind, slug: string, locale: 'th' | 'en'): string {
  const path = `/${kind}/${encodeURI(slug)}`
  return locale === 'en' ? `/en${path}` : path
}

const COPY = {
  th: {
    notFound: 'ไม่พบโครงการ',
    condo: 'คอนโด',
    house: 'โครงการบ้าน',
    office: 'อาคารสำนักงาน',
    forRent: 'ให้เช่า',
    units: (n: number) => `${n} ห้องที่ลงประกาศ`,
    from: (price: string) => `เริ่มต้น ${price}/เดือน`,
    intro: (name: string, place: string, n: number) =>
      `${name}${place ? ` ย่าน${place}` : ''} มี ${n} ประกาศที่เปิดอยู่ ดูห้อง ราคา และติดต่อเจ้าของได้โดยตรง`,
    empty: 'ยังไม่มีห้องที่เปิดอยู่',
    map: 'เปิดแผนที่',
    bed: (n: number) => n === 0 ? 'สตูดิโอ' : `${n} ห้องนอน`,
    floor: (n: number) => `ชั้น ${n}`,
    size: (n: string) => `${n} ตร.ม.`,
    ask: 'สอบถามราคา',
  },
  en: {
    notFound: 'Project not found',
    condo: 'Condo',
    house: 'Housing project',
    office: 'Office building',
    forRent: 'for rent',
    units: (n: number) => `${n} ${n === 1 ? 'listing' : 'listings'}`,
    from: (price: string) => `from ${price}/month`,
    intro: (name: string, place: string, n: number) =>
      `${name}${place ? ` in ${place}` : ''} has ${n} live ${n === 1 ? 'listing' : 'listings'}. See the rooms, the rent, and contact the owner directly.`,
    empty: 'No live listings',
    map: 'Open map',
    bed: (n: number) => n === 0 ? 'Studio' : `${n} bed`,
    floor: (n: number) => `Floor ${n}`,
    size: (n: string) => `${n} m²`,
    ask: 'Ask for the rent',
  },
}

export function projectCopy(locale: 'th' | 'en') {
  return COPY[locale]
}

export function buildProjectMetadata(view: ProjectView | null, locale: 'th' | 'en'): Metadata {
  const t = COPY[locale]
  if (!view) return { title: t.notFound, robots: { index: false, follow: false } }
  const name = locale === 'en' && view.nameEn ? view.nameEn : view.nameTh
  const kind = t[view.kind]
  const title = locale === 'en'
    ? `${name} ${t.forRent} — ${kind}`
    : `${kind} ${name} ${t.forRent}`
  const place = view.district || ''
  const price = view.priceFrom ? `฿${view.priceFrom.toLocaleString('en-US')}` : ''
  const description = `${t.intro(name, place, view.count)}${price ? ` ${t.from(price)}` : ''}`
  const path = projectPath(view.kind, view.slug, 'th')
  return {
    title,
    description,
    robots: view.indexable ? { index: true, follow: true } : { index: false, follow: true },
    openGraph: {
      title, description, type: 'website',
      images: view.units.find(u => u.image)?.image ? [{ url: view.units.find(u => u.image)!.image }] : [DEFAULT_OG_IMAGE],
    },
    alternates: hreflang(path, locale),
  }
}
