-- ═══════════════════════════════════════════════════════════════════════════
-- Admin lists a property for an owner, by the owner's email (Founder, 1 Dec 2026).
--
-- WEBSITE database (spacesmate.com — jrykbzdzcplhrhauvlvk).
--
-- Run once, after the deploy that carries this change goes live. Until it runs,
-- Admin › จัดการประกาศ › "ลงประกาศแทนเจ้าของ" answers with "run the SQL first"
-- and nothing else on the site changes.
--
-- Safe to run more than once.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Accounts the admin made for an owner ──────────────────────────────────
-- listed_by_admin_at: when SpacesMate created this account on the owner's
--   behalf. NULL = the owner signed up themselves.
-- claimed_at: when the owner set a password through the emailed claim link.
--   An account that has signed in at all (Google, or "forgot password") also
--   counts as claimed; lib/owner-claim reads auth.users.last_sign_in_at too.
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS listed_by_admin_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS claimed_at         TIMESTAMPTZ;

-- ── 2. The owner's consent, kept with the listing (PDPA) ─────────────────────
-- { admin_id, admin_email, at, note } — written when an admin lists for an
-- owner and ticks "the owner agreed". NULL for every other listing.
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS owner_consent JSONB;

-- ── 3. Claim links ───────────────────────────────────────────────────────────
-- One row per emailed link. Only the SHA-256 of the token is stored, so a
-- database read cannot be turned into a working link. Each email gets a fresh
-- link; using any one of them marks them all used.
CREATE TABLE IF NOT EXISTS public.owner_claim_tokens (
  token_hash  TEXT        PRIMARY KEY,
  user_id     UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS owner_claim_tokens_user ON public.owner_claim_tokens (user_id);

ALTER TABLE public.owner_claim_tokens ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.owner_claim_tokens TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.owner_claim_tokens TO postgres;

-- Example: owners the admin listed for, and who has claimed
--   SELECT email, listed_by_admin_at, claimed_at
--   FROM user_profiles WHERE listed_by_admin_at IS NOT NULL
--   ORDER BY listed_by_admin_at DESC;
