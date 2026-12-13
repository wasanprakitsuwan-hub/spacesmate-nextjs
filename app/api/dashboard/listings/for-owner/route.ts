import { NextRequest, NextResponse } from 'next/server'
import { rentalUnitNumber } from '@/lib/clean-slugs'
import { allocateListingSlug } from '@/lib/listing-slug-server'
import { createServerClient } from '@/lib/supabase'
import { requireAdmin, isErr } from '@/lib/auth-guard'
import { claimSlotDetailed, syncListingFromSlot } from '@/lib/slots'
import { normalisePhone } from '@/lib/free-listing'
import { cleanEmail, findOrCreateOwner, claimLinkIfUnclaimed } from '@/lib/owner-claim'
import { sendListedForOwner } from '@/lib/email'

/**
 * POST /api/dashboard/listings/for-owner
 *
 * The admin lists a room for its owner, by the owner's email (Founder,
 * 1 Dec 2026). Body: the listing form, plus
 *   owner_email    the owner's email, required
 *   owner_name     optional, used for a new account and the email greeting
 *   owner_consent  must be true: the owner agreed to be listed (PDPA)
 *   consent_note   optional, how they agreed ("LINE 1 Dec", "phone call")
 *
 * The listing belongs to the owner (landlord_id), not to the admin. A new
 * address gets an account with no password. The owner's free first listing
 * (3 months, lib/free-listing) is used, without the email-code step or the
 * duplicate-room hold, because the admin knows the owner. One free listing per
 * phone still holds; when it blocks, or the owner already used their free
 * listing, the listing is saved as a draft and the admin is told why.
 *
 * Then one email to the owner: "your listing is live", with a link to set a
 * password while the account has none.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (isErr(auth)) return auth
  if (auth.id === 'automation') {
    // Consent is a person's statement; a machine key cannot give it.
    return NextResponse.json({ error: 'A signed-in admin must list for an owner.' }, { status: 403 })
  }

  let body: Record<string, any>
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }

  const email = cleanEmail(body.owner_email)
  if (!email) return NextResponse.json({ error: 'owner_email', message: 'กรุณากรอกอีเมลเจ้าของให้ถูกต้อง' }, { status: 400 })
  if (body.owner_consent !== true) {
    return NextResponse.json({ error: 'owner_consent', message: 'ต้องได้รับความยินยอมจากเจ้าของก่อนลงประกาศ' }, { status: 400 })
  }
  if (!String(body.title_th ?? '').trim()) {
    return NextResponse.json({ error: 'title_th', message: 'กรุณากรอกชื่อประกาศ' }, { status: 400 })
  }

  const supabase = createServerClient()
  const ownerName = String(body.owner_name ?? '').trim().slice(0, 120) || null
  const phone = normalisePhone(body.contact_phone)

  const owner = await findOrCreateOwner(supabase, email, { name: ownerName ?? body.contact_name, phone })
  if (!owner.ok) {
    const message = {
      not_owner_account: 'อีเมลนี้เป็นบัญชีแอดมินหรือผู้เช่า ไม่ใช่บัญชีเจ้าของ ใช้อีเมลอื่น',
      migration_missing: 'ยังไม่ได้รัน SQL 20261201a ใน Supabase กรุณารันก่อนใช้ฟีเจอร์นี้',
      create_failed: 'สร้างบัญชีเจ้าของไม่สำเร็จ',
    }[owner.error]
    console.error('[for-owner] owner lookup failed —', owner.error, owner.detail ?? '')
    // Founder, 4 Dec 2026: common causes in plain Thai, plus Supabase's own
    // words, so a failure can be understood from the screen.
    const full = owner.error === 'create_failed' ? `${message}: ${explainCreateError(owner.detail)}` : message
    return NextResponse.json({ error: owner.error, message: full }, { status: owner.error === 'not_owner_account' ? 409 : 500 })
  }

  const pType = String(body.property_type || 'condo')
  const payload: Record<string, unknown> = {
    slug:           await allocateListingSlug({
      titleTh: body.title_th,
      titleEn: body.title_en,
      district: body.district,
      province: body.province,
      address: body.address_th,
      propertyType: pType,
      bedrooms: parseInt(body.bedrooms),
      floor: body.floor ? parseInt(body.floor) : null,
      areaSqm: body.area_sqm ? parseFloat(body.area_sqm) : null,
      propertyNameId: body.property_name_id || null,
      unitNumber: rentalUnitNumber(body.room_types),
    }),
    landlord_id:    owner.userId,
    title_th:       String(body.title_th).trim(),
    title_en:       body.title_en || null,
    description_th: body.description_th || null,
    description_en: body.description_en || null,
    property_type:  pType,
    status:         'for_rent',
    price_from:     parseInt(body.price_from) || 0,
    price_to:       body.price_to ? parseInt(body.price_to) : null,
    area_sqm:       body.area_sqm ? parseFloat(body.area_sqm) : null,
    bedrooms:       parseInt(body.bedrooms) || 1,
    bathrooms:      parseInt(body.bathrooms) || 1,
    floor:          body.floor ? parseInt(body.floor) : null,
    address_th:     body.address_th || null,
    district:       body.district || null,
    sub_district:   body.sub_district || null,
    province:       body.province || 'กรุงเทพมหานคร',
    postcode:       body.postcode || null,
    lat:            body.lat ? parseFloat(body.lat) : null,
    lng:            body.lng ? parseFloat(body.lng) : null,
    amenities:      Array.isArray(body.amenities) ? body.amenities : [],
    rental_term:    body.rental_term || '1_month',
    // Draft first; the slot decides whether it goes live, as for an owner's own listing.
    package_type:   'standard',
    listing_status: 'draft',
    expires_at:     null,
    verified:       true,
    verified_at:    new Date().toISOString(),
    contact_name:   body.contact_name || ownerName,
    contact_phone:  body.contact_phone || null,
    contact_line:   body.contact_line || null,
    contact_email:  body.contact_email || email,
    owner_consent:  {
      admin_id:    auth.id,
      admin_email: auth.email ?? null,
      at:          new Date().toISOString(),
      note:        String(body.consent_note ?? '').trim().slice(0, 300) || null,
    },
  }
  if (Array.isArray(body.room_types) && body.room_types.length) payload.room_types = body.room_types
  if (Array.isArray(body.images) && body.images.length) payload.images = body.images
  if (body.video_url) payload.video_url = body.video_url
  if (body.property_name_id) payload.property_name_id = body.property_name_id

  const { data: listing, error } = await supabase.from('properties').insert(payload).select().single()
  if (error || !listing) {
    console.error('[for-owner] insert failed —', error?.message)
    return NextResponse.json({ error: 'insert_failed', message: error?.message ?? 'บันทึกประกาศไม่สำเร็จ' }, { status: 500 })
  }

  // The owner's free 3 months, or nothing: an admin listing is never charged.
  const claim = await claimSlotDetailed(supabase, owner.userId, listing.id as string, { adminListed: true })
  if (claim.slot) await syncListingFromSlot(supabase, claim.slot)
  const published = !!claim.slot
  const blocked = published ? null : (claim.blocked ?? 'no_free_slot')

  // The email: "it is live" with a claim link while the account has no password.
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://spacesmate.com'
  let emailSent = false
  try {
    const claimUrl = await claimLinkIfUnclaimed(supabase, owner.userId, { siteUrl, next: '/owner-dashboard' })
    emailSent = await sendListedForOwner({
      contactEmail: email,
      ownerName,
      listingTitle: listing.title_th as string,
      listingUrl:   listing.slug ? `${siteUrl}/property/${listing.slug}` : null,
      expiresAt:    published ? claim.slot!.expires_at : null,
      claimUrl,
      dashboardUrl: `${siteUrl}/owner-dashboard`,
    })
  } catch (err) {
    console.error('[for-owner] email failed (non-fatal) —', err)
  }

  return NextResponse.json({
    success: true,
    listing: { id: listing.id, slug: listing.slug },
    owner: { id: owner.userId, created: owner.created },
    published,
    expires_at: published ? claim.slot!.expires_at : null,
    blocked,
    email_sent: emailSent,
  })
}

/** Supabase's reason for refusing a new sign-in, in plain Thai where we know it. */
function explainCreateError(detail: string | undefined): string {
  const d = (detail ?? '').toLowerCase()
  let why = 'ไม่ทราบสาเหตุ'
  if (/already (been )?registered|email_exists|already exists/.test(d)) {
    why = 'อีเมลนี้มีบัญชีในระบบอยู่แล้ว แต่ดึงบัญชีมาใช้ไม่ได้ ลองใหม่อีกครั้ง หรือแจ้งทีมพัฒนา'
  } else if (/database error/.test(d)) {
    why = 'ฐานข้อมูลไม่ยอมสร้างโปรไฟล์เจ้าของ (มักเกิดจากข้อมูลซ้ำ เช่น เบอร์โทร)'
  } else if (/invalid.*email|email.*invalid|unable to validate email/.test(d)) {
    why = 'รูปแบบอีเมลไม่ถูกต้อง ตรวจสอบตัวสะกดอีกครั้ง'
  } else if (/rate limit|too many/.test(d)) {
    why = 'สร้างบัญชีบ่อยเกินไป รอสักครู่แล้วลองใหม่'
  }
  return detail ? `${why} (${detail})` : why
}
