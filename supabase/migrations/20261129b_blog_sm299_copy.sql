-- ═══════════════════════════════════════════════════════════════════════════
-- Blog posts: replace the old "SM299, free 1 month" call to action with the
-- free 3-month first listing (Founder, 29 Nov 2026).
--
-- WEBSITE database (spacesmate.com — jrykbzdzcplhrhauvlvk).
-- Run straight after 20261129a, in the same sitting. It edits live posts, so
-- running it before the free listing is launched would promise an offer that
-- is not on yet.
-- Safe to run more than once.
-- ═══════════════════════════════════════════════════════════════════════════

-- Thai wording used in the posts (HTML tags around the code are allowed):
--   ใช้โค้ด SM299 รับฟรีค่าลงประกาศ 1 เดือน
--   ใช้โค้ด SM299 รับสิทธิ์ลงประกาศฟรี 1 เดือน
--   รับโค้ด SM299 ฟรี 1 เดือน
UPDATE public.blog_posts
SET
  content = regexp_replace(
              regexp_replace(content,
                '(ใช้|รับ)โค้ด\s*(<[^>]+>)*\s*SM299\s*(</[^>]+>)*\s*(รับ)?\s*(สิทธิ์)?\s*(ลงประกาศ)?\s*ฟรี\s*(ค่าลงประกาศ)?\s*1\s*เดือน',
                'ประกาศแรกฟรี 3 เดือน สำหรับบัญชีใหม่', 'g'),
              '[Uu]se (the )?code\s*(<[^>]+>)*\s*SM299\s*(</[^>]+>)*[^.<]*',
              'new accounts list their first property free for 3 months', 'g'),
  meta_desc = regexp_replace(meta_desc,
                '(ใช้|รับ)โค้ด\s*SM299\s*(รับ)?\s*(สิทธิ์)?\s*(ลงประกาศ)?\s*ฟรี\s*(ค่าลงประกาศ)?\s*1\s*เดือน',
                'ประกาศแรกฟรี 3 เดือน', 'g'),
  updated_at = now()
WHERE content ILIKE '%SM299%' OR meta_desc ILIKE '%SM299%';

-- Check: should return no rows. Any row left uses wording the patterns above
-- did not catch; edit it in Admin › บทความ.
SELECT slug, title
FROM public.blog_posts
WHERE content ILIKE '%SM299%' OR meta_desc ILIKE '%SM299%' OR meta_title ILIKE '%SM299%'
   OR content LIKE '%ฟรี 1 เดือน%' OR content ILIKE '%free for 1 month%';
