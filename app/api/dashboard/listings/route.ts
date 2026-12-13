import { NextRequest, NextResponse } from 'next/server'
import { rentalUnitNumber } from '@/lib/clean-slugs'
import { allocateListingSlug, attachPreviousSlug } from '@/lib/listing-slug-server'
import { createServerClient } from '@/lib/supabase'
import { requireAdmin, isErr } from '@/lib/auth-guard'
import { claimSlotDetailed, syncListingFromSlot } from '@/lib/slots'

// ── GET — fetch all properties from Supabase ─────────────────────────────────
/**
 * GUARDED. This returns properties.* with the service-role client, which
 * includes contact_name, contact_phone, contact_email, contact_line and
 * landlord_id for every listing, drafts included. It ran unauthenticated until
 * 30 Jul 2026 — anyone who knew the path could retrieve every owner's contact
 * details. Do not remove the guard, and do not narrow it to a select() list and
 * call that a fix: the guard is the fix.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (isErr(auth)) return auth

  try {
    const supabase = createServerClient()
    const { data, error } = await supabase
      .from('properties')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) throw error

    // Views and contact clicks over the last 30 Bangkok days, per listing, for
    // the admin list. A stats failure leaves the numbers out, not the list.
    const since = new Date(Date.now() + 7 * 3600_000 - 29 * 86400_000).toISOString().slice(0, 10)
    const totals = new Map<string, { views: number; contacts: number }>()
    const { data: stats, error: statsErr } = await supabase
      .from('listing_stats_daily')
      .select('property_id, views, line_clicks, phone_clicks')
      .gte('day', since)
    if (statsErr) console.error('listings GET stats:', statsErr)
    for (const r of stats ?? []) {
      const t = totals.get(r.property_id) ?? { views: 0, contacts: 0 }
      t.views += r.views ?? 0
      t.contacts += (r.line_clicks ?? 0) + (r.phone_clicks ?? 0)
      totals.set(r.property_id, t)
    }

    const listings = (data ?? []).map(p => ({
      ...p,
      views_30d: statsErr ? null : totals.get(p.id)?.views ?? 0,
      contacts_30d: statsErr ? null : totals.get(p.id)?.contacts ?? 0,
    }))
    return NextResponse.json({ listings })
  } catch (err) {
    console.error('listings GET error:', err)
    return NextResponse.json({ listings: [] }, { status: 500 })
  }
}

// ── POST — create a new property ─────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (isErr(auth)) return auth

  // Guard: service role key must be set or we cannot write to the DB
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      {
        error:
          'Server config error: SUPABASE_SERVICE_ROLE_KEY is not set. ' +
          'Go to Vercel → Project → Settings → Environment Variables and add it, then redeploy.',
      },
      { status: 500 }
    )
  }

  try {
    const body = await req.json()
    const supabase = createServerClient()

    // Use verified identity from JWT — never trust client-supplied userId
    const userId    = auth.id
    const userEmail = auth.email

    // Upsert user_profile so landlord_id FK is satisfied (best-effort — don't fail the whole request)
    if (userId) {
      const { error: profileErr } = await supabase.from('user_profiles').upsert(
        { id: userId, email: userEmail, full_name: 'SpacesMate Admin', role: 'admin' },
        { onConflict: 'id', ignoreDuplicates: true }
      )
      if (profileErr) {
        // Log but continue — landlord_id will be null if profile upsert fails
        console.warn('user_profiles upsert warning (non-fatal):', profileErr.message)
      }
    }

    // Always the clean name-and-area slug. The form shows a preview of the
    // same function; -2/-3 is decided here, where we can see what is taken.
    const rawSlug = await allocateListingSlug({
      titleTh: body.title_th,
      titleEn: body.title_en,
      district: body.district,
      province: body.province,
      address: body.address_th,
      propertyType: body.property_type,
      bedrooms: parseInt(body.bedrooms),
      floor: body.floor ? parseInt(body.floor) : null,
      areaSqm: body.area_sqm ? parseFloat(body.area_sqm) : null,
      propertyNameId: body.property_name_id || null,
      unitNumber: rentalUnitNumber(body.room_types),
    })

    // Pass room_types as-is (JSONB — contains _type markers for apt_unit, charges, rental_detail)
    const roomTypes = Array.isArray(body.room_types) ? body.room_types : []

    const insertPayload: Record<string, unknown> = {
      slug:           rawSlug,
      title_th:       body.title_th,
      title_en:       body.title_en  || null,
      description_th: body.description_th || null,
      description_en: body.description_en || null,
      property_type:  body.property_type,
      status:         body.status    || 'for_rent',
      price_from:     parseInt(body.price_from) || 0,
      price_to:       body.price_to  ? parseInt(body.price_to)  : null,
      area_sqm:       body.area_sqm  ? parseFloat(body.area_sqm) : null,
      bedrooms:       parseInt(body.bedrooms)  || 1,
      bathrooms:      parseInt(body.bathrooms) || 1,
      floor:          body.floor     ? parseInt(body.floor) : null,
      address_th:     body.address_th    || null,
      district:       body.district      || null,
      sub_district:   body.sub_district  || null,
      province:       body.province      || 'กรุงเทพมหานคร',
      postcode:       body.postcode      || null,
      lat:            body.lat   ? parseFloat(body.lat) : null,
      lng:            body.lng   ? parseFloat(body.lng) : null,
      amenities:      body.amenities || [],
      rental_term:    body.rental_term   || '1_month',
      package_type:   body.package_type  || 'admin',
      expires_at:     body.expires_at    || null,
      listing_status:  'active',
      verified:        true,
      verified_at:     new Date().toISOString(),
      contact_name:    body.contact_name  || null,
      contact_phone:   body.contact_phone || null,
      contact_line:    body.contact_line  || null,
    }

    // Only add landlord_id if userId exists (FK may be optional)
    if (userId) insertPayload.landlord_id = userId

    // Optional columns — added only when non-empty so they don't break
    // if the column doesn't exist yet (run supabase/fix-permissions.sql first)
    if (roomTypes.length > 0)          insertPayload.room_types = roomTypes
    if (Array.isArray(body.images) && body.images.length > 0) insertPayload.images = body.images
    if (body.video_url)                insertPayload.video_url = body.video_url

    const { data, error } = await supabase
      .from('properties')
      .insert(insertPayload)
      .select()
      .single()

    if (error) {
      console.error('properties insert error:', error)

      // Surface a human-readable fix for the most common error
      if (error.code === '42501') {
        return NextResponse.json(
          {
            error:
              'DB permission denied. Run this SQL in Supabase → SQL Editor:\n' +
              'GRANT ALL ON public.properties TO service_role;\n' +
              'GRANT ALL ON public.user_profiles TO service_role;',
          },
          { status: 500 }
        )
      }
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, listing: data })
  } catch (err: any) {
    console.error('listings POST error:', err)
    return NextResponse.json({ error: 'Failed to create listing' }, { status: 500 })
  }
}

// ── PATCH — update an existing property ──────────────────────────────────────
export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (isErr(auth)) return auth

  try {
    const body = await req.json()
    const { id, ...fields } = body
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

    const supabase = createServerClient()

    // Founder's decision on a free listing held by the duplicate check
    // (lib/free-listing-duplicates). Approve gives it the owner's free 3 months
    // and puts it live; reject leaves it a draft the owner can still pay for.
    if (fields.free_review_decision === 'approved' || fields.free_review_decision === 'rejected') {
      const decision = fields.free_review_decision as 'approved' | 'rejected'
      const { data: row, error: rowErr } = await supabase
        .from('properties').select('landlord_id, listing_status, free_review').eq('id', id).single()
      if (rowErr) throw rowErr
      const { error: setErr } = await supabase
        .from('properties').update({ free_review: decision, updated_at: new Date().toISOString() }).eq('id', id)
      if (setErr) throw setErr
      if (decision === 'rejected' || row?.listing_status === 'active') {
        return NextResponse.json({ success: true, published: row?.listing_status === 'active' })
      }
      const { slot, blocked } = await claimSlotDetailed(supabase, row.landlord_id, id)
      if (!slot) return NextResponse.json({ success: true, published: false, blocked: blocked ?? 'no_slot' })
      await syncListingFromSlot(supabase, slot)
      return NextResponse.json({ success: true, published: true })
    }

    const ALLOWED = [
      'slug',
      'title_th', 'title_en', 'description_th', 'description_en', 'property_type', 'status',
      'price_from', 'price_to', 'area_sqm', 'bedrooms', 'bathrooms', 'floor',
      'address_th', 'district', 'sub_district', 'province', 'postcode',
      'lat', 'lng', 'amenities', 'listing_status', 'rental_term',
      'package_type', 'expires_at',
      // extended columns (run supabase/fix-permissions.sql to enable)
      'room_types', 'images', 'video_url',
      // links the listing to a building page — see lib/buildings.ts
      'property_name_id',
      // contact fields (run supabase/migrations/20260703_contact_fields.sql)
      'contact_name', 'contact_phone', 'contact_line',
    ]

    const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
    for (const k of ALLOWED) {
      if (fields[k] !== undefined) {
        update[k] = fields[k] === '' ? null : fields[k]
      }
    }
    // A renamed slug keeps the old URL working once previous_slugs exists.
    // Before that migration, this is a no-op and the save still goes through.
    if (typeof update.slug === 'string') await attachPreviousSlug(supabase, id, update)

    // room_types passed as-is (JSONB with _type markers) — no normalisation needed

    // Giving an expired listing a new package must bring it back. The daily
    // expiry job sets listing_status = 'expired'; changing the package only
    // rewrote expires_at, so a listing moved to the never-expiring admin
    // package showed "ไม่จำกัด" next to a red หมดอายุ and stayed off the site.
    // The edit form sends back the listing_status it loaded ('expired'), so
    // that value is treated as "unchanged" here, not as a decision.
    const newExpiry = update.expires_at
    const renewed = 'expires_at' in update && (newExpiry === null || new Date(String(newExpiry)).getTime() > Date.now())
    if (renewed && (update.listing_status === undefined || update.listing_status === 'expired')) {
      const { data: current, error: readErr } = await supabase
        .from('properties').select('listing_status').eq('id', id).single()
      if (readErr) throw readErr
      if (current?.listing_status === 'expired') update.listing_status = 'active'
      else if (update.listing_status === 'expired') delete update.listing_status
    }

    const { data, error } = await supabase
      .from('properties')
      .update(update)
      .eq('id', id)
      .select()
      .single()

    if (error) throw error
    return NextResponse.json({ success: true, listing: data })
  } catch (err: any) {
    console.error('listings PATCH error:', err)
    return NextResponse.json({ error: 'Update failed' }, { status: 500 })
  }
}

// ── DELETE — remove a property ────────────────────────────────────────────────
export async function DELETE(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (isErr(auth)) return auth

  try {
    const { id } = await req.json()
    const supabase = createServerClient()
    const { error } = await supabase.from('properties').delete().eq('id', id)
    if (error) throw error
    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('listings DELETE error:', err)
    return NextResponse.json({ error: 'Delete failed' }, { status: 500 })
  }
}
