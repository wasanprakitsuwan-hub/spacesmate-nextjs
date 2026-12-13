import { NextRequest, NextResponse } from 'next/server'
import { rentalUnitNumber } from '@/lib/clean-slugs'
import { allocateListingSlug } from '@/lib/listing-slug-server'
import { createServerClient } from '@/lib/supabase'
import { claimSlotDetailed, countFreeSlots, listSlots, ensureWelcomeSlot, heldSlotsByListing, retireListingSlot, syncListingFromSlot } from '@/lib/slots'
import { requireAuth, isErr } from '@/lib/auth-guard'
import { sendNewListingAlert, sendListingConfirmation } from '@/lib/email'

const PACKAGE_DAYS: Record<string, number> = {
  basic:    30,
  standard: 90,
  premium:  365,
  admin:    0, // no expiry
}

function computeExpiry(pkg: string): string | null {
  const days = PACKAGE_DAYS[pkg]
  if (!days) return null
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString()
}

// ── GET — fetch owner's own listings from properties table ────────────────────
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (isErr(auth)) return auth

  try {
    const userId    = auth.id
    const userEmail = auth.email ?? ''
    const supabase  = createServerClient()

    // ── REMOVED: email-based auto-claim ───────────────────────────────────────
    // This previously claimed any orphaned submission whose contact_email matched
    // the caller's account email. That made a mutable field an authorisation key:
    // whoever controlled an email address could take ownership of a listing.
    //
    // Ownership is landlord_id and nothing else. contact_email describes who
    // tenants should contact — it may legitimately be a building manager or agent
    // — and must never grant access.
    //
    // The user_id-based repair below is kept: it uses ownership that has already
    // been established, and only fills a null landlord_id left by webhook timing.

    // ── Auto-claim: fix properties where submission is already owned but
    //    properties.landlord_id is null (webhook timing / profile lookup failure) ─
    try {
      const { data: ownedSubs } = await supabase
        .from('submissions')
        .select('id')
        .eq('user_id', userId)
        .eq('status', 'approved')

      if (ownedSubs && ownedSubs.length > 0) {
        const ownedSubIds = ownedSubs.map((s: { id: string }) => s.id)
        await supabase.from('properties')
          .update({ landlord_id: userId })
          .in('source_submission_id', ownedSubIds)
          .is('landlord_id', null)
      }
    } catch (claimErr) {
      console.error('[auto-claim] owned-submission property fix (non-fatal):', claimErr)
    }

    // ── Return all properties owned by this user ───────────────────────────
    const { data, error } = await supabase
      .from('properties')
      .select('id, slug, title_th, title_en, property_type, price_from, price_to, district, sub_district, province, postcode, address_th, floor, area_sqm, bedrooms, bathrooms, lat, lng, images, video_url, listing_status, package_type, expires_at, created_at, rental_term, verified, description_th, description_en, amenities, room_types, contact_name, contact_phone, contact_email, contact_line')
      .eq('landlord_id', userId)
      .order('created_at', { ascending: false })

    if (error) throw error
    // The dashboard used to derive this from subscription counts. It is a real
    // number now, counted where the slots actually live.
    await ensureWelcomeSlot(supabase, userId)
    const freeSlots = await countFreeSlots(supabase, userId)
    // The free first listing still unused: the dashboard and /checkout say
    // "first listing free for 3 months" instead of "you have a free slot".
    const welcomeFree = (await listSlots(supabase, userId))
      .some(s => s.source === 'welcome' && s.status === 'active' && !s.property_id && s.expires_at === null)
    // A draft can still hold its slot (taken down mid-term), and then it goes
    // back up without paying again.
    const held = await heldSlotsByListing(supabase, userId)
    // Visitors over the last 30 Bangkok days per listing, for the list column.
    // A stats failure shows a dash, not an empty dashboard.
    const views = new Map<string, number>()
    const ids = (data ?? []).map(l => l.id as string)
    let statsOk = true
    if (ids.length) {
      const since = new Date(Date.now() + 7 * 3600_000 - 29 * 86400_000).toISOString().slice(0, 10)
      const { data: rows, error: statsErr } = await supabase
        .from('listing_stats_daily').select('property_id, views').in('property_id', ids).gte('day', since)
      if (statsErr) { statsOk = false; console.error('[owner listings] stats:', statsErr.message) }
      for (const r of rows ?? []) views.set(r.property_id, (views.get(r.property_id) ?? 0) + (r.views ?? 0))
    }
    const listings = (data ?? []).map(l => ({
      ...l,
      holds_slot: held.has(l.id as string),
      slot_expires_at: held.get(l.id as string) ?? null,
      views_30d: statsOk ? views.get(l.id as string) ?? 0 : null,
    }))
    return NextResponse.json({ listings, free_slots: freeSlots, free_first_listing: welcomeFree })
  } catch (err: any) {
    console.error('owner GET error:', err)
    return NextResponse.json({ listings: [], free_slots: 0 })
  }
}

// ── POST — create a new listing for the owner ─────────────────────────────────

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (isErr(auth)) return auth

  try {
    const body = await req.json()
    const { userEmail, ...fields } = body
    // userId from verified JWT — never trust client body
    const userId   = auth.id
    const resolvedEmail = auth.email || userEmail || ''

    const supabase = createServerClient()

    // Upsert user_profile so landlord_id FK is satisfied
    await supabase.from('user_profiles').upsert(
      { id: userId, email: resolvedEmail, full_name: fields.full_name || '', role: 'landlord' },
      { onConflict: 'id', ignoreDuplicates: true }
    )

    const pkg = fields.package_type || 'basic'
    // The form's preview is a hint. The slug that is stored is always the
    // clean name-and-area one, with -2/-3 only when that name is taken.
    const rawSlug = await allocateListingSlug({
      titleTh: fields.title_th,
      titleEn: fields.title_en,
      district: fields.district,
      province: fields.province,
      address: fields.address_th,
      propertyType: fields.property_type,
      bedrooms: parseInt(fields.bedrooms),
      floor: fields.floor ? parseInt(fields.floor) : null,
      areaSqm: fields.area_sqm ? parseFloat(fields.area_sqm) : null,
      propertyNameId: fields.property_name_id || null,
      unitNumber: rentalUnitNumber(fields.room_types),
    })

    const payload: Record<string, unknown> = {
      slug:           rawSlug,
      landlord_id:    userId,
      title_th:       fields.title_th || '',
      title_en:       fields.title_en || null,
      description_th: fields.description_th || null,
      description_en: fields.description_en || null,
      property_type:  fields.property_type || 'condo',
      status:         'for_rent',
      price_from:     parseInt(fields.price_from) || 0,
      price_to:       fields.price_to ? parseInt(fields.price_to) : null,
      area_sqm:       fields.area_sqm ? parseFloat(fields.area_sqm) : null,
      bedrooms:       parseInt(fields.bedrooms) || 1,
      bathrooms:      parseInt(fields.bathrooms) || 1,
      floor:          fields.floor ? parseInt(fields.floor) : null,
      address_th:     fields.address_th || null,
      district:       fields.district || null,
      sub_district:   fields.sub_district || null,
      province:       fields.province || 'กรุงเทพมหานคร',
      postcode:       fields.postcode || null,
      lat:            fields.lat ? parseFloat(fields.lat) : null,
      lng:            fields.lng ? parseFloat(fields.lng) : null,
      amenities:      fields.amenities || [],
      rental_term:    fields.rental_term || 'monthly',
      package_type:   pkg,
      // A listing is always created as a draft. Whether it goes live is a
      // separate question answered below, by whether a slot is free — the two
      // are deliberately not decided in the same place.
      listing_status: 'draft',
      expires_at:     null,
      verified:       false,
      verified_at:    null,
    }

    if (Array.isArray(fields.images) && fields.images.length > 0) payload.images = fields.images
    if (fields.video_url) payload.video_url = fields.video_url
    if (fields.property_name_id) payload.property_name_id = fields.property_name_id
    if (fields.contact_name)  payload.contact_name  = fields.contact_name
    if (fields.contact_phone) payload.contact_phone = fields.contact_phone
    // contact_email is always sourced from the authenticated account — never from user input
    if (resolvedEmail)        payload.contact_email = resolvedEmail
    if (fields.contact_line)  payload.contact_line  = fields.contact_line

    const { data, error } = await supabase
      .from('properties')
      .insert(payload)
      .select()
      .single()

    if (error) {
      console.error('owner POST error:', error)
      if (error.code === '42501') {
        return NextResponse.json({ error: 'DB permission denied — run fix-permissions.sql in Supabase' }, { status: 500 })
      }
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    // Which ad brought the owner (lib/funnel), kept on the listing for the
    // Founder's own per-campaign count. A separate write so a database that
    // has not run 20261127a yet still saves the listing.
    const attribution = cleanAttribution(fields.attribution)
    if (attribution && data?.id) {
      const { error: attrErr } = await supabase.from('properties').update({ attribution }).eq('id', data.id)
      if (attrErr) console.warn('[owner POST] attribution not saved:', attrErr.message)
    }

    // ── Send email notifications ──────────────────────────────────────────────
    try {
      const siteUrl  = process.env.NEXT_PUBLIC_SITE_URL || 'https://spacesmate.com'
      const slug     = data?.slug ?? ''
      const emailData = {
        id:           String(data?.id ?? ''),
        title:        data?.title_th ?? fields.title_th ?? null,
        type:         data?.property_type ?? null,
        price:        data?.price_from ?? null,
        rentSuffix:   '/เดือน',
        sizeSqm:      data?.area_sqm ?? null,
        bedrooms:     data?.bedrooms ?? null,
        bathrooms:    data?.bathrooms ?? null,
        address:      data?.address_th ?? null,
        district:     data?.district ?? null,
        province:     data?.province ?? null,
        contactName:  fields.full_name || null,
        contactPhone: fields.contact_phone || null,
        contactEmail: resolvedEmail || null,
        packageType:  pkg,
        listingUrl:   slug ? `${siteUrl}/property/${slug}` : null,
        source:       'owner_dashboard' as const,
      }
      await Promise.all([
        sendNewListingAlert(emailData),
        sendListingConfirmation(emailData),
      ])
    } catch (emailErr) {
      console.error('[email] notification error (non-fatal):', emailErr)
    }

    // Created as a draft above. If a slot is free, use it now — an owner who
    // already paid should never have to press publish as a second step.
    // Except when they pressed "save as draft" (draft_only): then it stays a
    // draft and the slot stays free.
    let published = false
    let expiresAt: string | null = null
    let blocked: string | undefined
    // How it went live, so the browser can send listing_published without
    // guessing. The welcome slot is the free first listing; anything else
    // was paid for earlier and is only being used now.
    let publishMethod: 'free' | 'paid' | undefined
    let plan: string | undefined
    if (data?.id && fields.draft_only !== true) {
      const claim = await claimSlotDetailed(supabase, userId, data.id as string)
      blocked = claim.blocked
      if (claim.slot) {
        await syncListingFromSlot(supabase, claim.slot)
        published = true
        expiresAt = claim.slot.expires_at
        publishMethod = claim.slot.source === 'welcome' ? 'free' : 'paid'
        plan = claim.slot.package_type
      }
    }

    return NextResponse.json({
      success: true,
      listing: { ...data, listing_status: published ? 'active' : 'draft', expires_at: expiresAt },
      published,
      // Saved as a draft because the free listing needs the email code first
      // (or its phone number already had one). /checkout?listing=<id> handles both.
      ...(blocked ? { blocked } : {}),
      ...(publishMethod ? { publish_method: publishMethod, plan } : {}),
    })
  } catch (err: any) {
    console.error('owner POST error:', err)
    return NextResponse.json({ error: 'Failed to create listing' }, { status: 500 })
  }
}

// ── PATCH — update owner's own listing ───────────────────────────────────────
export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req)
  if (isErr(auth)) return auth

  try {
    const body = await req.json()
    const { id, ...fields } = body
    const userId = auth.id
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

    const supabase = createServerClient()

    // Verify ownership before updating
    const { data: existing } = await supabase
      .from('properties')
      .select('landlord_id')
      .eq('id', id)
      .single()

    if (!existing || existing.landlord_id !== userId) {
      return NextResponse.json({ error: 'Not authorized to edit this listing' }, { status: 403 })
    }

    // Special action: owner cancels their own manual package
    if (body.cancel_package === true) {
      const { error: cpErr } = await supabase
        .from('properties')
        .update({ package_type: null, expires_at: null, listing_status: 'expired', updated_at: new Date().toISOString() })
        .eq('id', id)
      if (cpErr) throw cpErr
      return NextResponse.json({ success: true })
    }

    // Special action: publish a draft.
    //
    // Deliberately NOT settable through the normal field list — listing_status is
    // excluded from ALLOWED so it can only change through this path, where the
    // slot is checked and the expiry clock is started.
    if (body.publish === true) {
      const { data: draft } = await supabase
        .from('properties')
        .select('listing_status, package_type')
        .eq('id', id)
        .single()

      if (draft?.listing_status === 'active') {
        // Already live. The client must not count this as another publish.
        return NextResponse.json({ success: true, published: true, already_published: true })
      }

      // Admin listings need no slot — SpacesMate granted them, nobody bought
      // them, and they never expire. Without this, an owner who takes one down
      // could not put it back up without paying for something they were given.
      if (draft?.package_type === 'admin') {
        const { error: adminErr } = await supabase
          .from('properties')
          .update({ listing_status: 'active', expires_at: null, updated_at: new Date().toISOString() })
          .eq('id', id)
        if (adminErr) throw adminErr
        return NextResponse.json({ success: true, published: true, expires_at: null, publish_method: 'free', plan: 'admin' })
      }

      const { slot, blocked } = await claimSlotDetailed(supabase, userId, id)
      if (blocked === 'email_unverified') {
        // Free first listing: the email code is asked for before it goes up,
        // as it is before a first payment. /checkout shows the code panel.
        return NextResponse.json({ error: 'email_unverified' }, { status: 403 })
      }
      if (blocked === 'phone_used') {
        return NextResponse.json(
          { error: 'phone_used', message: 'เบอร์โทรนี้เคยใช้สิทธิ์ลงประกาศฟรีแล้ว — เลือกแพ็กเกจเพื่อเผยแพร่' },
          { status: 402 },
        )
      }
      if (blocked === 'free_review') {
        // Looks like a room that already had its free 3 months on another
        // account (lib/free-listing-duplicates). The Founder decides; a paid
        // package still publishes it straight away.
        return NextResponse.json(
          { error: 'free_review', message: 'ประกาศนี้รอทีมงานตรวจสอบสิทธิ์ลงฟรี — หรือเลือกแพ็กเกจเพื่อเผยแพร่ทันที' },
          { status: 402 },
        )
      }
      if (!slot) {
        // Expected, not exceptional: they have written a listing and not yet
        // bought anywhere to put it.
        return NextResponse.json(
          { error: 'no_slot', message: 'ต้องมีแพ็กเกจว่างก่อนเผยแพร่ประกาศ — ซื้อแพ็กเกจ' },
          { status: 402 },
        )
      }

      // The slot carries the term; the listing mirrors it.
      await syncListingFromSlot(supabase, slot)
      return NextResponse.json({
        success: true,
        published: true,
        expires_at: slot.expires_at,
        publish_method: slot.source === 'welcome' ? 'free' : 'paid',
        plan: slot.package_type,
      })
    }

    // Special action: take a listing down without deleting it.
    //
    // The slot stays bound to this listing and keeps counting (Founder, 26 Oct
    // 2026: no swapping a paid slot to another listing). Publishing again
    // before it expires puts the listing back on the same slot; see claimSlot.
    if (body.unpublish === true) {
      const { error: unErr } = await supabase
        .from('properties')
        // expires_at is kept: it is the slot's end date, which still applies,
        // and the dashboard shows it on the draft row.
        .update({ listing_status: 'draft', updated_at: new Date().toISOString() })
        .eq('id', id)
      if (unErr) throw unErr
      return NextResponse.json({ success: true, unpublished: true })
    }

    const ALLOWED = [
      'title_th', 'title_en', 'description_th', 'description_en', 'property_type',
      'price_from', 'price_to', 'area_sqm', 'bedrooms', 'bathrooms', 'floor',
      'address_th', 'district', 'sub_district', 'province', 'postcode',
      'lat', 'lng', 'amenities', 'rental_term', 'images', 'video_url',
      'room_types',  // apartment unit grid, condo rental detail, and rental charges
      'property_name_id',  // links the listing to a building page — lib/buildings.ts
      'contact_name', 'contact_phone', 'contact_line',
      // contact_email is immutable after creation — always the account email
    ]

    const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
    for (const k of ALLOWED) {
      if (fields[k] !== undefined) update[k] = fields[k] === '' ? null : fields[k]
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
    console.error('owner PATCH error:', err)
    return NextResponse.json({ error: 'Update failed' }, { status: 500 })
  }
}

// ── DELETE — remove owner's own listing ──────────────────────────────────────
export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req)
  if (isErr(auth)) return auth

  try {
    const { id } = await req.json()
    const userId = auth.id
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

    const supabase = createServerClient()

    // Verify ownership before deleting — also fetch source_submission_id for sub lookup
    const { data: existing } = await supabase
      .from('properties')
      .select('landlord_id, source_submission_id')
      .eq('id', id)
      .single()

    if (!existing || existing.landlord_id !== userId) {
      return NextResponse.json({ error: 'Not authorized to delete this listing' }, { status: 403 })
    }

    // ── Cancel the Stripe subscription tied to this listing (non-fatal) ───────
    // This prevents the owner being charged for a deleted listing and keeps
    // user_profiles clean so a new submission/checkout starts fresh.
    try {
      if (existing.source_submission_id) {
        const { data: sub } = await supabase
          .from('submissions')
          .select('stripe_subscription_id')
          .eq('id', existing.source_submission_id)
          .single()

        if (sub?.stripe_subscription_id) {
          const { stripe } = await import('@/lib/stripe')
          await stripe.subscriptions.cancel(sub.stripe_subscription_id)
          console.log(`[delete] Stripe subscription ${sub.stripe_subscription_id} cancelled`)

          // Clear package from user_profiles so slot is fully freed
          await supabase
            .from('user_profiles')
            .update({
              package_type:           null,
              package_expires_at:     null,
              stripe_subscription_id: null,
            })
            .eq('id', userId)
        }
      }
    } catch (stripeErr) {
      // Non-fatal — log and continue with property deletion
      console.error('[delete] Stripe cancel error (non-fatal):', stripeErr)
    }

    // End the listing's slot with it rather than letting the foreign key free
    // it for another listing. See retireListingSlot.
    await retireListingSlot(supabase, id)

    const { error } = await supabase.from('properties').delete().eq('id', id)
    if (error) throw error
    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('owner DELETE error:', err)
    return NextResponse.json({ error: 'Delete failed' }, { status: 500 })
  }
}

/** Only the known keys, as short strings. Anything else in the body is dropped. */
function cleanAttribution(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object') return null
  const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'landing', 'landed_at', 'fbclid']
  const out: Record<string, string> = {}
  for (const k of keys) {
    const v = (raw as Record<string, unknown>)[k]
    if (typeof v === 'string' && v) out[k] = v.slice(0, 255)
  }
  return Object.keys(out).length ? out : null
}
