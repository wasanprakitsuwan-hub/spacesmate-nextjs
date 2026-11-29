/**
 * The channel a new owner came from, from what lib/funnel captureSignupSource
 * kept. Founder's channels (29 Nov 2026): Instagram, Facebook Page, Facebook
 * groups, ads, LINE. Tagged links decide first; an untagged visit falls back
 * to the referring site.
 *
 * Tag the links like this so they land in the right bucket:
 *   Instagram bio/posts  ?utm_source=instagram&utm_medium=social
 *   Facebook Page posts  ?utm_source=facebook&utm_medium=page
 *   Facebook groups      ?utm_source=facebook&utm_medium=group&utm_campaign=<group>
 *   Meta / TikTok ads    ?utm_source=facebook&utm_medium=paid&utm_campaign=<ad>
 *   LINE OA / chats      ?utm_source=line&utm_medium=social
 */
export type SignupChannel =
  | 'ads' | 'facebook_group' | 'facebook_page' | 'facebook' | 'instagram' | 'line'
  | 'tiktok' | 'google' | 'referral' | 'direct'

export const CHANNEL_LABEL_TH: Record<SignupChannel, string> = {
  ads: 'โฆษณา',
  facebook_group: 'กลุ่ม Facebook',
  facebook_page: 'เพจ Facebook',
  facebook: 'Facebook (ไม่ระบุ)',
  instagram: 'Instagram',
  line: 'LINE',
  tiktok: 'TikTok',
  google: 'Google',
  referral: 'เว็บอื่น',
  direct: 'เข้าตรง / ไม่ทราบ',
}

export function deriveChannel(a: Record<string, string | undefined> | null | undefined): SignupChannel {
  if (!a) return 'direct'
  const src = (a.utm_source ?? '').toLowerCase()
  const med = (a.utm_medium ?? '').toLowerCase()
  const camp = (a.utm_campaign ?? '').toLowerCase()
  const ref = (a.referrer ?? '').toLowerCase()
  if (src || med) {
    if (/(^|_|-)(cpc|ppc|paid|paid_social|ads?|sponsored)($|_|-)/.test(med) || /ads?$/.test(src)) return 'ads'
    if (/line/.test(src)) return 'line'
    if (/^(ig|insta)/.test(src)) return 'instagram'
    if (/tiktok/.test(src)) return 'tiktok'
    if (/(fb|facebook|meta)/.test(src)) {
      if (/group/.test(med) || /group/.test(camp)) return 'facebook_group'
      if (/page/.test(med)) return 'facebook_page'
      return 'facebook'
    }
    if (/google/.test(src)) return 'google'
    return 'referral'
  }
  if (/instagram\./.test(ref)) return 'instagram'
  if (/(facebook\.|fb\.)/.test(ref)) return 'facebook'
  if (/line\.(me|naver)/.test(ref)) return 'line'
  if (/tiktok\./.test(ref)) return 'tiktok'
  if (/google\./.test(ref)) return 'google'
  return ref ? 'referral' : 'direct'
}
