-- ═══════════════════════════════════════════════════════════════════════════
-- Free first listing for 3 months, the 20% code once per account, and the
-- channel each owner signed up from.
--
-- WEBSITE database (spacesmate.com — jrykbzdzcplhrhauvlvk).
--
-- Run once, right after the deploy that carries this change goes live. The
-- moment it runs is the launch moment: accounts created from then on get the
-- free listing, accounts created before do not (Founder, 29 Nov 2026).
--
-- Safe to run more than once: a second run does not move the launch date.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. The switch and the launch date ────────────────────────────────────────
-- lib/free-listing.ts reads this. To stop the offer for new sign-ups later:
--   UPDATE site_settings SET value = jsonb_set(value, '{enabled}', 'false')
--   WHERE key = 'free_first_listing';
INSERT INTO public.site_settings (key, value)
VALUES ('free_first_listing', jsonb_build_object('enabled', true, 'since', now(), 'days', 90))
ON CONFLICT (key) DO NOTHING;

-- ── 2. One free listing per phone number ─────────────────────────────────────
-- The listing's contact phone, digits only, written on the welcome slot when it
-- is first used. A second account with the same number cannot use its own
-- free slot. The number tenants call is the one an owner cannot fake without
-- losing the enquiries the listing exists for.
ALTER TABLE public.listing_slots
  ADD COLUMN IF NOT EXISTS welcome_phone TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS listing_slots_one_welcome_per_phone
  ON public.listing_slots (welcome_phone)
  WHERE source = 'welcome' AND welcome_phone IS NOT NULL;

-- The single "free period ends in 14 days" email. Set when sent, never twice.
ALTER TABLE public.listing_slots
  ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;

-- ── 3. Promo code: once per account ──────────────────────────────────────────
-- Stripe has no "one use per customer" rule for a promotion code, so we keep
-- the count. A row is written when a checkout with the code is opened
-- (status 'pending') and marked 'redeemed' when Stripe confirms payment. A
-- pending row whose Stripe session expired unpaid does not block a new try.
CREATE TABLE IF NOT EXISTS public.promo_redemptions (
  user_id            UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  promotion_code_id  TEXT        NOT NULL,
  code               TEXT        NOT NULL,
  stripe_session_id  TEXT,
  status             TEXT        NOT NULL DEFAULT 'pending'
                                 CHECK (status IN ('pending', 'redeemed')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  redeemed_at        TIMESTAMPTZ,
  PRIMARY KEY (user_id, promotion_code_id)
);

ALTER TABLE public.promo_redemptions ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.promo_redemptions TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.promo_redemptions TO postgres;

-- New wording for the advertised code, switched OFF until the Founder has made
-- SM2026 in Stripe and turns it on in Admin › ตั้งค่า › การชำระเงิน. Only touches
-- the row while it still holds SM299, so a later re-run cannot switch SM2026 off.
UPDATE public.site_settings
SET value = value || jsonb_build_object(
      'enabled',  false,
      'code',     'SM2026',
      'title_th', 'ลด 20% การชำระครั้งแรก',
      'title_en', '20% off your first payment',
      'note_th',  'ใช้ได้ทุกแพ็กเกจ 1 ครั้งต่อบัญชี ถึง 31 มี.ค. 2570 รวมถึงตอนต่ออายุหลังครบ 3 เดือนฟรี',
      'note_en',  'Any package, once per account, until 31 Mar 2027, including when you extend after the free 3 months'),
    updated_at = now()
WHERE key = 'checkout_promo' AND value->>'code' IN ('SM299', 'SM20');

-- ── 4. Where each owner came from ────────────────────────────────────────────
-- First touch before sign-up: { utm_source, utm_medium, utm_campaign,
-- utm_content, utm_term, referrer, landing, landed_at, channel }. Written once,
-- in the first day after the account is made. NULL = signed up before this
-- existed. Shown in Admin › ผู้ใช้งาน.
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS signup_attribution JSONB;

-- ── 5. Same room back under a new account ────────────────────────────────────
-- lib/free-listing-duplicates. When a free term starts, the listing's photo
-- fingerprints (64-bit difference hashes) and its room (building, map point,
-- floor, size) are kept on the welcome slot, so deleting the listing later
-- does not wipe them. A new free listing that matches is held:
-- properties.free_review = 'pending' until the Founder approves or rejects it
-- in Admin › จัดการประกาศ. NULL = never matched anything.
ALTER TABLE public.listing_slots
  ADD COLUMN IF NOT EXISTS welcome_photo_hashes TEXT[],
  ADD COLUMN IF NOT EXISTS welcome_spot JSONB;

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS free_review TEXT
    CHECK (free_review IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS free_review_reason TEXT,
  ADD COLUMN IF NOT EXISTS free_review_match UUID;

-- Example: new owners per channel this month
--   SELECT signup_attribution->>'channel' AS channel, count(*)
--   FROM user_profiles
--   WHERE created_at >= date_trunc('month', now())
--   GROUP BY 1 ORDER BY 2 DESC;
