/**
 * Blog index and article copy, both locales.
 *
 * WHAT IS NOT TRANSLATED
 *   CATEGORY_VALUES — the `slug` of each category chip IS the value stored in
 *   blog_posts.category. It stays Thai in both locales; only the label follows
 *   the reader. Translating the value would split the category column across
 *   two languages, which is the mistake this codebase has now made five times
 *   (district names, amenity spellings, room types, the manage form's
 *   type/channel, the wizard's room types). Store the stable value, translate
 *   at display.
 *
 *   An article's own `category`, rendered on each card, is the stored Thai
 *   string — so a Thai category name appears on an English card. That is
 *   correct until a post carries an English category, and there are no English
 *   posts yet. When there are, map it through CATEGORY_LABEL below.
 */
import type { Locale } from '@/lib/routes-i18n'
import { bangkokDate } from '@/lib/bangkok-date'

export const CATEGORY_VALUES = [
  '',
  'เจ้าของทรัพย์',
  'คู่มือผู้เช่า',
  'ทำเลน่าอยู่',
] as const

const CATEGORY_LABEL: Record<string, { th: string; en: string }> = {
  '':              { th: 'ทั้งหมด',       en: 'All' },
  'เจ้าของทรัพย์': { th: 'เจ้าของทรัพย์', en: 'For owners' },
  'คู่มือผู้เช่า':  { th: 'คู่มือผู้เช่า',  en: 'Tenant guides' },
  'ทำเลน่าอยู่':   { th: 'ทำเลน่าอยู่',   en: 'Neighbourhoods' },
}

/** The label for a stored category value, falling back to the value itself. */
export function categoryLabel(value: string, locale: Locale): string {
  return CATEGORY_LABEL[value]?.[locale] ?? value
}

export const BLOG_T = {
  th: {
    metaTitle: 'บทความ',
    metaDesc: 'เคล็ดลับ คู่มือ และข้อมูลตลาดเช่า-ขายอสังหาริมทรัพย์ในกรุงเทพฯ',
    ogTitle: 'บทความ | SpacesMate',
    heroEyebrow: 'บทความ',
    heroTitle: 'บทความ SpacesMate',
    heroSub: 'เคล็ดลับ คู่มือ และข้อมูลตลาดอสังหาริมทรัพย์สำหรับเจ้าของและผู้เช่าในกรุงเทพฯ',
    readMore: 'อ่านต่อ →',
    empty: 'ยังไม่มีบทความที่เผยแพร่',
    followPrompt: 'ติดตามบทความใหม่ได้ที่',
    backToBlog: '← กลับไปหน้าบทความ',
    crumb: 'บทความ',
    notFound: 'ไม่พบบทความ',
    noContent: 'ไม่พบเนื้อหา',
    fallbackDesc: 'บทความจาก SpacesMate ข้อมูลอสังหาริมทรัพย์และที่พักในกรุงเทพฯ',
    ctaTitle: 'มีทรัพย์สินอยากปล่อยเช่า?',
    ctaSub: 'ลงประกาศฟรี 3 เดือน ประกาศแรกของบัญชีใหม่ หลังจากนั้นเริ่มต้น ฿299 ต่อ 30 วัน หรือให้ทีมงาน SpacesMate ดูแลทั้งอาคาร ตั้งแต่หาผู้เช่าจนถึงเก็บค่าเช่า',
    ctaManage: 'บริการบริหารอาคาร',
    ctaList: 'ลงประกาศฟรี 3 เดือน',
    related: 'บทความที่เกี่ยวข้อง',
    otherPosts: 'บทความอื่น ๆ ที่น่าสนใจ',
    seeAll: 'ดูทั้งหมด →',
    areaBox: 'ที่พักในย่านนี้',
    toc: 'ในบทความนี้',
    share: 'แชร์',
    listings: (n: number) => `${n} ประกาศ`,
  },
  en: {
    metaTitle: 'Blog',
    metaDesc: 'Tips, guides, and Bangkok property market insights for owners and tenants.',
    ogTitle: 'Blog | SpacesMate',
    heroEyebrow: 'BLOG',
    heroTitle: 'SpacesMate Blog',
    heroSub: 'Tips, guides, and Bangkok property market insights for owners and tenants.',
    readMore: 'Read more →',
    empty: 'No English articles yet — our Thai blog is live, and English articles are on the way.',
    followPrompt: 'Follow us for new articles',
    backToBlog: '← Back to the blog',
    crumb: 'Blog',
    notFound: 'Article not found',
    noContent: 'No content found',
    fallbackDesc: 'An article from SpacesMate on Bangkok property and rentals.',
    ctaTitle: 'Have a property to rent out?',
    ctaSub: 'List free for 3 months. The first listing on a new account, then from ฿299 for 30 days, or have the SpacesMate team run the whole building, from finding tenants to collecting rent.',
    ctaManage: 'Building management',
    ctaList: 'List free for 3 months',
    related: 'Related articles',
    otherPosts: 'More articles',
    seeAll: 'See all →',
    areaBox: 'Rentals in this area',
    toc: 'In this article',
    share: 'Share',
    listings: (n: number) => `${n} listing${n === 1 ? '' : 's'}`,
  },
} as const

const TH_MONTHS = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.']
const EN_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

/**
 * Thai dates carry the Buddhist year, English dates the Gregorian one.
 * Printing 2569 to an English reader reads as a typo, not as a calendar.
 */
export function formatBlogDate(iso: string, locale: Locale): string {
  const d = bangkokDate(iso)
  if (!d) return ''
  return locale === 'en'
    ? `${EN_MONTHS[d.month]} ${d.day}, ${d.year}`
    : `${d.day} ${TH_MONTHS[d.month]} ${d.year + 543}`
}
