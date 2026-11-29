import type { Metadata } from 'next'
import FbLandingBody, { type SampleCard } from '@/components/marketing/FbLandingBody'
import { getCheckoutPromo } from '@/lib/promo-server'
import { isFreeListingOn } from '@/lib/free-listing'
import { createServerClient } from '@/lib/supabase'
import { PROPERTY_TYPE_LABELS } from '@/lib/constants'

/**
 * Facebook / Instagram ad landing page for owners (Founder, 27 Nov 2026).
 *
 * Thai only, single purpose, not indexed: it duplicates /list-your-property for
 * search and exists only for paid traffic. Cached for five minutes, so it costs
 * two small database reads per five minutes however much traffic the ads send
 * (the site is on Vercel Hobby with server CPU near its limit).
 */
export const revalidate = 300
// The Supabase server client fetches with no-store, which would otherwise make
// this page render on every ad click. Force the page static and its two reads
// cached, refreshed every 5 minutes.
export const dynamic = 'force-static'
export const fetchCache = 'force-cache'

export const metadata: Metadata = {
  title: 'ลงประกาศให้เช่า ประกาศแรกฟรี 3 เดือน',
  description: 'เจ้าของห้องเช่า คอนโด อพาร์ทเมนท์ ลงประกาศบน SpacesMate บัญชีใหม่ลงประกาศแรกฟรี 3 เดือน ไม่ต้องใช้โค้ด ไม่มีค่าคอมมิชชัน',
  robots: { index: false, follow: false },
  alternates: { canonical: '/list-your-property' },
}

async function getSamples(): Promise<SampleCard[]> {
  try {
    const { data } = await createServerClient()
      .from('properties')
      .select('title_th, property_type, district, price_from, images')
      .eq('listing_status', 'active')
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .gt('price_from', 0)
      // Ads target Bangkok owners: show Bangkok rooms only, condos and
      // apartments first (what most of them are listing).
      .eq('province', 'กรุงเทพมหานคร')
      .order('created_at', { ascending: false })
      .limit(24)
    const withPhoto = (data ?? []).filter(r => Array.isArray(r.images) && typeof r.images[0] === 'string')
    const rooms = withPhoto.filter(r => r.property_type === 'condo' || r.property_type === 'apartment')
    return [...rooms, ...withPhoto.filter(r => !rooms.includes(r))]
      .slice(0, 2)
      .map(r => ({
        title: String(r.title_th ?? ''),
        meta: [PROPERTY_TYPE_LABELS[r.property_type as keyof typeof PROPERTY_TYPE_LABELS]?.th ?? '', r.district ?? ''].filter(Boolean).join(' · '),
        price: Number(r.price_from) || 0,
        image: r.images[0] as string,
      }))
  } catch {
    return []
  }
}

export default async function Page() {
  const [promo, freeOn, samples] = await Promise.all([getCheckoutPromo(), isFreeListingOn(), getSamples()])
  return <FbLandingBody freeOn={freeOn} promoCode={promo.enabled ? promo.code : null} promoTitle={promo.title_th} samples={samples} />
}
