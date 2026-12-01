import type { SupabaseClient } from '@supabase/supabase-js'
import { PACKAGE_DAYS } from '@/lib/stripe'
import { getFreeListingConfig, normalisePhone } from '@/lib/free-listing'
import { isOwnerVerified } from '@/lib/email-verify'
import { findFreeDuplicate, photoHashes, spotOf, type Spot } from '@/lib/free-listing-duplicates'
import { sendFreeDuplicateAlert } from '@/lib/email'

/**
 * Listing slots — the right to display one listing publicly, for a period.
 *
 * A LISTING is a listing: the owner writes it once and keeps it, forever, in
 * whatever state. A SLOT is what makes one of them visible. They are bought,
 * counted and expire separately, and this module is the only place that moves a
 * listing between the two states.
 *
 * Every function here takes a service-role client. Slots are money; nothing
 * about them is writable through RLS.
 */

export type Slot = {
  id: string
  user_id: string
  package_type: string
  status: string
  expires_at: string | null
  property_id: string | null
  stripe_subscription_id: string | null
  source?: string | null
}

const SLOT_COLUMNS = 'id, user_id, package_type, status, expires_at, property_id, stripe_subscription_id, source'

/** `expires_at IS NULL` means never expires — see the migration for why this
 *  cannot be written as a plain `.gt()` filter. */
function isLive(slot: { status: string; expires_at: string | null }): boolean {
  if (slot.status !== 'active') return false
  return slot.expires_at === null || new Date(slot.expires_at) > new Date()
}

export async function listSlots(
  supabase: SupabaseClient,
  userId: string,
): Promise<Slot[]> {
  const { data, error } = await supabase
    .from('listing_slots')
    .select(SLOT_COLUMNS)
    .eq('user_id', userId)
    .order('expires_at', { ascending: true, nullsFirst: false })

  if (error) {
    console.error('[slots] listSlots failed —', error.message)
    return []
  }
  return (data ?? []) as Slot[]
}

/**
 * A free slot is live and unoccupied.
 *
 * New purchases are always bound to a listing by the webhook, so a free slot
 * now only exists from before the no-swap rule (bought several at once, or a
 * welcome slot not yet used). Those stay usable once; the first listing to
 * claim one keeps it.
 *
 * Returns the one expiring soonest, so the term closest to being wasted is the
 * one that gets used. A never-expiring admin slot is therefore only handed out
 * when nothing paid-for is available.
 */
export async function findFreeSlot(
  supabase: SupabaseClient,
  userId: string,
): Promise<Slot | null> {
  const live = (await listSlots(supabase, userId)).filter(s => isLive(s) && !s.property_id)
  if (live.length === 0) return null

  const dated = live.filter(s => s.expires_at !== null)
  return (dated[0] ?? live[0]) as Slot
}

/**
 * The listings that hold a live slot, with that slot's expiry.
 *
 * A listing taken down mid-term is a draft that still holds its slot, so the
 * dashboard uses this to offer "publish" on it straight away instead of
 * sending the owner to buy another package.
 */
export async function heldSlotsByListing(
  supabase: SupabaseClient,
  userId: string,
): Promise<Map<string, string | null>> {
  const held = new Map<string, string | null>()
  for (const s of await listSlots(supabase, userId)) {
    if (s.property_id && isLive(s)) held.set(s.property_id, s.expires_at)
  }
  return held
}

export async function countFreeSlots(
  supabase: SupabaseClient,
  userId: string,
): Promise<number> {
  return (await listSlots(supabase, userId)).filter(s => isLive(s) && !s.property_id).length
}

/** Why a publish found no slot it could use, when it was not simply "none". */
export type ClaimBlock =
  /** The free first listing waits for the email code (lib/email-verify). */
  | 'email_unverified'
  /** Another account already had its free listing with this phone number. */
  | 'phone_used'
  /**
   * The listing looks like one that already had a free term on another account
   * (lib/free-listing-duplicates). Held for the Founder to approve or reject.
   */
  | 'free_review'

/**
 * Put a listing into a free slot.
 *
 * The unique index on property_id is what actually prevents a listing occupying
 * two slots — two concurrent publishes cannot both win. We check `is('property_id', null)`
 * in the update so a slot claimed a millisecond earlier by another request
 * matches zero rows rather than being stolen.
 *
 * Returns the slot on success, null if nothing was free.
 */
export async function claimSlot(
  supabase: SupabaseClient,
  userId: string,
  propertyId: string,
): Promise<Slot | null> {
  return (await claimSlotDetailed(supabase, userId, propertyId)).slot
}

/** claimSlot, plus the reason when only the free first listing was left and it could not be used. */
export async function claimSlotDetailed(
  supabase: SupabaseClient,
  userId: string,
  propertyId: string,
  opts: {
    /**
     * The admin listed this room for its owner (lib/owner-claim). The admin
     * knows the owner, so the email-code proof and the same-room duplicate
     * hold are skipped. One free listing per phone number still applies.
     */
    adminListed?: boolean
  } = {},
): Promise<{ slot: Slot | null; blocked?: ClaimBlock }> {
  // Already in a slot? Publishing twice should be harmless, not double-charged.
  // This is also what re-publishing after a take-down hits: the slot stayed
  // bound, so the listing goes back up on it with the days that are left.
  // Only an ACTIVE slot counts as already holding this listing. Filtering on
  // status also keeps this to one row: a listing that has lapsed and been
  // republished several times leaves an expired slot behind each time, and an
  // unfiltered .maybeSingle() would error on the second one.
  const { data: existing } = await supabase
    .from('listing_slots')
    .select(SLOT_COLUMNS)
    .eq('property_id', propertyId)
    .eq('status', 'active')
    .maybeSingle()
  if (existing && isLive(existing as Slot)) return { slot: existing as Slot }

  await ensureWelcomeSlot(supabase, userId)
  const free = await findFreeSlot(supabase, userId)
  if (!free) return { slot: null }

  // The free first listing (lib/free-listing) has two conditions a paid slot
  // does not: a proven email, and a phone number no other account has used
  // for its free listing. findFreeSlot hands out paid slots first, so these
  // only bite when the free one is all that is left.
  let welcomePhone: string | null = null
  let fingerprint: { hashes: string[]; spot: Spot | null } | null = null
  const isWelcome = free.source === 'welcome' && free.expires_at === null
  if (isWelcome) {
    if (!opts.adminListed && !(await isOwnerVerified(userId))) return { slot: null, blocked: 'email_unverified' }
    const [{ data: listing }, { data: profile }] = await Promise.all([
      supabase.from('properties').select('contact_phone').eq('id', propertyId).maybeSingle(),
      supabase.from('user_profiles').select('phone').eq('id', userId).maybeSingle(),
    ])
    welcomePhone = normalisePhone(listing?.contact_phone) ?? normalisePhone(profile?.phone)
    if (welcomePhone) {
      const { data: taken } = await supabase
        .from('listing_slots')
        .select('id')
        .eq('source', 'welcome')
        .eq('welcome_phone', welcomePhone)
        .neq('user_id', userId)
        .limit(1)
      if (taken?.length) return { slot: null, blocked: 'phone_used' }
    }

    // Same room back under a new account? Only once the offer is launched: the
    // columns this reads come with the migration that switches it on.
    if ((await getFreeListingConfig(supabase)).enabled) {
      const { data: full } = await supabase
        .from('properties')
        .select('title_th, images, property_name_id, lat, lng, floor, area_sqm, free_review')
        .eq('id', propertyId)
        .maybeSingle()
      const review = (full as { free_review?: string | null } | null)?.free_review ?? null
      if (review === 'pending' || review === 'rejected') return { slot: null, blocked: 'free_review' }
      if (review === 'approved' || opts.adminListed) {
        // The Founder looked and said yes, or listed it themselves. Record it
        // so the next copy still matches.
        fingerprint = { hashes: await photoHashes(full?.images), spot: spotOf(full) }
      } else {
        const dup = await findFreeDuplicate(supabase, userId, full)
        if (dup.reason) {
          await supabase
            .from('properties')
            .update({ free_review: 'pending', free_review_reason: dup.reason, free_review_match: dup.matchPropertyId })
            .eq('id', propertyId)
          await sendFreeDuplicateAlert({
            propertyId,
            title: (full as { title_th?: string } | null)?.title_th ?? '',
            reason: dup.reason,
            matchPropertyId: dup.matchPropertyId,
          }).catch(() => {})
          return { slot: null, blocked: 'free_review' }
        }
        fingerprint = { hashes: dup.hashes, spot: dup.spot }
      }
    }
  }

  const { data, error } = await supabase
    .from('listing_slots')
    .update({ property_id: propertyId, updated_at: new Date().toISOString() })
    .eq('id', free.id)
    .is('property_id', null)          // lost the race → 0 rows, not a theft
    .select()
    .maybeSingle()

  if (error) {
    console.error('[slots] claimSlot failed —', error.message)
    return { slot: null }
  }
  const claimed = (data as Slot) ?? null

  // The free term starts on first publish, not on sign-up: an owner who
  // registers and takes a week to write the listing keeps the full 3 months.
  // After that it behaves like any paid slot: bound to this listing, and
  // unpublishing does not pause or restart the days.
  if (claimed && claimed.source === 'welcome' && claimed.expires_at === null) {
    const cfg = await getFreeListingConfig(supabase)
    // A welcome slot handed out in Oct 2026, before this offer, keeps the 30
    // days it was given then.
    const createdAt = (data as { created_at?: string }).created_at
    const legacy = !cfg.since || (createdAt && new Date(createdAt) < new Date(cfg.since))
    const expires = new Date()
    expires.setDate(expires.getDate() + (legacy ? (PACKAGE_DAYS.basic ?? 30) : cfg.days))
    const { data: dated, error: dateErr } = await supabase
      .from('listing_slots')
      .update({
        expires_at: expires.toISOString(),
        updated_at: new Date().toISOString(),
        // The column comes with the same migration that switches the offer on.
        ...(cfg.enabled ? { welcome_phone: welcomePhone } : {}),
        ...(cfg.enabled && fingerprint
          ? { welcome_photo_hashes: fingerprint.hashes, welcome_spot: fingerprint.spot }
          : {}),
      })
      .eq('id', claimed.id)
      .is('expires_at', null)
      .select(SLOT_COLUMNS)
      .maybeSingle()
    if (dateErr) {
      // 23505: another account took this phone number a moment ago. Give the
      // slot back undated so nothing is lost, and say why.
      await supabase.from('listing_slots')
        .update({ property_id: null, updated_at: new Date().toISOString() })
        .eq('id', claimed.id)
      if (dateErr.code === '23505') return { slot: null, blocked: 'phone_used' }
      console.error('[slots] dating the free slot failed —', dateErr.message)
      return { slot: null }
    }
    return { slot: (dated as Slot) ?? { ...claimed, expires_at: expires.toISOString() } }
  }
  return { slot: claimed }
}

/**
 * Give a new owner their one free listing slot, if they have not had it yet.
 *
 * Accounts created on or after the launch date in site_settings
 * 'free_first_listing' qualify (lib/free-listing); older accounts do not —
 * the Founder's decision was new accounts only. The slot is package_type
 * 'standard' because that is the 3-month package, so the dashboard and admin
 * label it with the right length.
 *
 * Granted lazily — the first time their slots are counted or a listing is
 * published — rather than in the sign-up trigger, so email and Google sign-ups
 * are covered by the same code and nothing in auth has to change.
 *
 * The slot is created undated (expires_at NULL) and dated on first publish;
 * see claimSlotDetailed. Once used, expired or cancelled it is never granted
 * again: the check is "ever had one", not "has one now". The partial unique
 * index in the 20261024b migration makes that hold under concurrent requests.
 */
export async function ensureWelcomeSlot(
  supabase: SupabaseClient,
  userId: string,
): Promise<void> {
  const cfg = await getFreeListingConfig(supabase)
  if (!cfg.enabled || !cfg.since) return
  const { data: had } = await supabase
    .from('listing_slots')
    .select('id')
    .eq('user_id', userId)
    .eq('source', 'welcome')
    .limit(1)
  if (had?.length) return

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('created_at, role')
    .eq('id', userId)
    .maybeSingle()
  if (!profile || profile.role !== 'landlord') return
  if (new Date(profile.created_at as string) < new Date(cfg.since)) return

  const { error } = await supabase.from('listing_slots').insert({
    user_id: userId,
    package_type: 'standard',
    status: 'active',
    expires_at: null,
    source: 'welcome',
  })
  // 23505: a concurrent request granted it first. That is the outcome we wanted.
  if (error && error.code !== '23505') console.error('[slots] ensureWelcomeSlot failed —', error.message)
}

/**
 * Retire the slot a listing holds, when the listing is deleted.
 *
 * A slot stays with its listing for the whole term (Founder, 26 Oct 2026), so
 * it is never freed for another listing. Taking a listing down leaves the slot
 * bound and counting, and claimSlot hands the same slot back on re-publish.
 * Deleting the listing ends the slot instead: without this the foreign key's
 * ON DELETE SET NULL would leave it free, which is a swap by another route.
 *
 * Also stops auto-renewal when the slot is the only live one on its
 * subscription, so nobody is charged again for a listing that no longer
 * exists. A subscription shared with other slots (bought several at once
 * before the rule) is left running for those.
 */
export async function retireListingSlot(
  supabase: SupabaseClient,
  propertyId: string,
): Promise<void> {
  const { data: held } = await supabase
    .from('listing_slots')
    .select(SLOT_COLUMNS)
    .eq('property_id', propertyId)
    .eq('status', 'active')
    .maybeSingle()
  if (!held) return
  const slot = held as Slot

  const { error } = await supabase
    .from('listing_slots')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('id', slot.id)
  if (error) console.error('[slots] retireListingSlot failed —', error.message)

  if (!slot.stripe_subscription_id) return
  const { data: siblings } = await supabase
    .from('listing_slots')
    .select('id')
    .eq('stripe_subscription_id', slot.stripe_subscription_id)
    .eq('status', 'active')
  if (siblings?.length) return
  try {
    const { stripe } = await import('@/lib/stripe')
    await stripe.subscriptions.update(slot.stripe_subscription_id, { cancel_at_period_end: true })
  } catch (err) {
    console.error('[slots] retireListingSlot: could not stop auto-renew —', err)
  }
}

/**
 * Add a paid term to the slot a listing already holds — the dashboard's Extend.
 *
 * The purchase still inserts its own slot row first (grantSlots), because that
 * row, keyed on the checkout session, is what the webhook's duplicate guard
 * looks for. This then moves the term onto the listing's slot and retires the
 * new row, so a retried webhook neither extends twice nor leaves a stray free
 * slot behind.
 *
 * Extends from the later of now and the current expiry, so extending early
 * adds to the term rather than resetting it. Returns the extended slot, or
 * null when the listing holds no live slot — the caller then publishes it into
 * the new slot instead, which is what a lapsed listing needs.
 */
export async function extendListingSlot(
  supabase: SupabaseClient,
  propertyId: string,
  days: number,
  newSlotSessionId: string,
): Promise<Slot | null> {
  const { data: held } = await supabase
    .from('listing_slots')
    .select(SLOT_COLUMNS)
    .eq('property_id', propertyId)
    .eq('status', 'active')
    .maybeSingle()
  if (!held || !isLive(held as Slot) || held.expires_at === null) return null

  const from = new Date(held.expires_at) > new Date() ? new Date(held.expires_at) : new Date()
  from.setDate(from.getDate() + days)

  const { data: extended, error } = await supabase
    .from('listing_slots')
    .update({ expires_at: from.toISOString(), updated_at: new Date().toISOString() })
    .eq('id', held.id)
    .select(SLOT_COLUMNS)
    .maybeSingle()
  if (error || !extended) {
    console.error('[slots] extendListingSlot failed —', error?.message)
    return null
  }

  // Extended before the free 3 months ran out: they have paid, so the "free
  // period ends in 14 days" email would be wrong. A separate write, so a
  // missing column (migration not run) can never fail a paid extension.
  if (held.source === 'welcome') {
    await supabase.from('listing_slots')
      .update({ reminder_sent_at: new Date().toISOString() })
      .eq('id', held.id)
      .is('reminder_sent_at', null)
  }

  // The purchase's own row has done its job as the idempotency record.
  await supabase
    .from('listing_slots')
    .update({ status: 'expired', expires_at: new Date().toISOString(), source: 'extend', updated_at: new Date().toISOString() })
    .eq('stripe_checkout_session_id', newSlotSessionId)
    .is('property_id', null)

  return extended as Slot
}

/** Create slots for a completed purchase. Returns how many were made. */
export async function grantSlots(
  supabase: SupabaseClient,
  opts: {
    userId: string
    packageType: string
    quantity: number
    stripeSubscriptionId?: string | null
    stripeCustomerId?: string | null
    /**
     * The checkout session that paid for these slots.
     *
     * Always pass it. For subscriptions it is useful provenance; for one-time
     * payments it is the ONLY thing the webhook's duplicate guard can key on,
     * because there is no subscription id.
     */
    stripeCheckoutSessionId?: string | null
    source?: string
  },
): Promise<number> {
  const days = PACKAGE_DAYS[opts.packageType] ?? 30
  const expires = new Date()
  expires.setDate(expires.getDate() + days)

  const qty = Math.max(1, Math.min(opts.quantity || 1, 100))  // sanity bound
  const rows = Array.from({ length: qty }, () => ({
    user_id:                opts.userId,
    package_type:           opts.packageType,
    status:                 'active',
    expires_at:             expires.toISOString(),
    stripe_subscription_id: opts.stripeSubscriptionId ?? null,
    stripe_customer_id:     opts.stripeCustomerId ?? null,
    stripe_checkout_session_id: opts.stripeCheckoutSessionId ?? null,
    source:                 opts.source ?? 'purchase',
  }))

  const { error } = await supabase.from('listing_slots').insert(rows)
  if (error) {
    console.error('[slots] grantSlots failed —', error.message)
    return 0
  }
  return qty
}

/**
 * Push out every slot on a subscription — the monthly renewal.
 *
 * Extends from the later of now and the current expiry, so paying early adds to
 * the term instead of resetting it.
 */
export async function extendSlotsForSubscription(
  supabase: SupabaseClient,
  subscriptionId: string,
  packageType: string,
): Promise<number> {
  const { data: slots } = await supabase
    .from('listing_slots')
    .select('id, expires_at')
    .eq('stripe_subscription_id', subscriptionId)
    .neq('status', 'cancelled')

  if (!slots?.length) return 0

  const days = PACKAGE_DAYS[packageType] ?? 30
  let updated = 0

  for (const slot of slots) {
    const from = slot.expires_at && new Date(slot.expires_at) > new Date()
      ? new Date(slot.expires_at)
      : new Date()
    from.setDate(from.getDate() + days)

    const { error } = await supabase
      .from('listing_slots')
      .update({ status: 'active', expires_at: from.toISOString(), updated_at: new Date().toISOString() })
      .eq('id', slot.id)
    if (!error) updated++
  }
  return updated
}

/**
 * Mirror a slot's expiry onto the listing it holds.
 *
 * properties.expires_at is denormalised: the dashboard, the admin screen and the
 * expiry cron all read it. Keeping it in step means none of them had to change
 * when slots arrived. The slot remains the source of truth.
 */
export async function syncListingFromSlot(
  supabase: SupabaseClient,
  slot: Slot,
): Promise<void> {
  if (!slot.property_id) return
  const { error } = await supabase
    .from('properties')
    .update({
      listing_status: 'active',
      package_type:   slot.package_type,
      expires_at:     slot.expires_at,
      updated_at:     new Date().toISOString(),
    })
    .eq('id', slot.property_id)

  if (error) console.error('[slots] syncListingFromSlot failed —', error.message)
}
