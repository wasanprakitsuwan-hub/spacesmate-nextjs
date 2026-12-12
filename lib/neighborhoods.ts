/**
 * Neighborhoods that renters search as an area, but that are not one of
 * Bangkok's 50 districts — so /area never built a page for them.
 *
 * บางขุนนนท์ is the case that 404s. It is an MRT Blue Line station and a
 * neighborhood in เขตบางกอกน้อย, not a district. Listings are stored under
 * the parent district (the owner's P Apartment is district บางกอกน้อย,
 * subdistrict บางขุนศรี, and the title says บางขุนนนท์), so the district
 * loop never created /area/ห้องเช่า-บางขุนนนท์.
 *
 * A listing is on the neighborhood page when its text names the neighborhood,
 * or it is filed under one of the parent districts and a listed subdistrict,
 * or it sits within the rent-page radius of the neighborhood's station and
 * is in a parent district. It stays on the parent district page too.
 */
import { STATIONS } from '@/lib/stations'
import { haversineKm } from '@/lib/search-match'
import { stripDistrictPrefix } from '@/lib/areas'
import { RADIUS_KM } from '@/lib/rent-slugs'

export type NeighborhoodListing = {
  district: string | null
  sub_district?: string | null
  address_th?: string | null
  title_th?: string | null
  title_en?: string | null
  lat: number | null
  lng: number | null
}

export type Neighborhood = {
  key: string
  labelEn: string
  centre: { lat: number; lng: number }
  /** Districts this neighborhood sits inside. */
  parentDistricts: string[]
  /** Subdistricts that belong here even when the title does not say the name. */
  subDistricts: string[]
}

const bangKhunNon = STATIONS.find(s => s.id === 'BL04')

export const NEIGHBORHOODS: Neighborhood[] = [
  {
    key: 'บางขุนนนท์',
    labelEn: 'Bang Khun Non',
    centre: bangKhunNon
      ? { lat: bangKhunNon.lat, lng: bangKhunNon.lng }
      : { lat: 13.763217, lng: 100.473271 },
    parentDistricts: ['บางกอกน้อย'],
    subDistricts: ['บางขุนนนท์', 'บางขุนศรี'],
  },
]

export function listingMatchesNeighborhood(n: Neighborhood, l: NeighborhoodListing): boolean {
  const blob = [l.district, l.sub_district, l.address_th, l.title_th, l.title_en]
    .filter(Boolean)
    .join(' ')
  if (blob.includes(n.key)) return true

  const district = stripDistrictPrefix(String(l.district ?? ''))
  const sub = stripDistrictPrefix(String(l.sub_district ?? ''))
  if (!n.parentDistricts.includes(district)) return false
  if (n.subDistricts.some(s => sub === s || sub.includes(s))) return true
  if (l.lat != null && l.lng != null && isFinite(l.lat) && isFinite(l.lng)) {
    return haversineKm(n.centre.lat, n.centre.lng, l.lat, l.lng) <= RADIUS_KM
  }
  return false
}
