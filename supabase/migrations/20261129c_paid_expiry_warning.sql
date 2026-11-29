-- ═══════════════════════════════════════════════════════════════════════════
-- 7-day "package ends soon" email for paid listings (Founder, 29 Nov 2026).
--
-- WEBSITE database (spacesmate.com — jrykbzdzcplhrhauvlvk).
-- Run once, any time after 20261129a. Safe to run more than once.
--
-- The time the warning went out for the slot's current end date. A slot that
-- is extended keeps its id, so the cron compares this with expires_at: a
-- warning from before the last extension does not count, and the next end
-- date gets its own warning. NULL = never warned.
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE public.listing_slots
  ADD COLUMN IF NOT EXISTS expiry_warned_at TIMESTAMPTZ;
