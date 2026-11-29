/**
 * The checkout promotion: one code, typed by the owner at /checkout.
 *
 * Codes are created in Stripe (Products › Coupons › Promotion codes), where
 * their amount, expiry and "first purchase only" rules live. This setting only
 * says which code to advertise on the checkout page and what to call it, so
 * changing the offer is: create the code in Stripe, then change it here
 * (Dashboard › Settings › การชำระเงิน). Stored in site_settings under
 * 'checkout_promo' and readable through /api/settings/public, because it is
 * shown to every buyer anyway.
 *
 * The same switch shows the promo pill and banner on /list-your-property
 * (lib/promo-server reads it there), so turning it off hides it everywhere.
 */
export type CheckoutPromo = {
  enabled: boolean
  code: string
  title_th: string
  title_en: string
  note_th: string
  note_en: string
}

export const DEFAULT_PROMO: CheckoutPromo = {
  // Off until the code exists in Stripe; an advertised code that Stripe
  // rejects is worse than no banner.
  //
  // 29 Nov 2026: SM299 (฿299 off) replaced by a 20% code on every package,
  // once per account (lib/promo-redemption), expiring 31 Mar 2027 so it can
  // pay for the extension after the free 3 months. The expiry and the 20%
  // live on the Stripe coupon; this is only the wording.
  enabled: false,
  code: 'SM2026',
  title_th: 'ลด 20% การชำระครั้งแรก',
  title_en: '20% off your first payment',
  note_th: 'ใช้ได้ทุกแพ็กเกจ 1 ครั้งต่อบัญชี ถึง 31 มี.ค. 2570 รวมถึงตอนต่ออายุหลังครบ 3 เดือนฟรี',
  note_en: 'Any package, once per account, until 31 Mar 2027, including when you extend after the free 3 months',
}

/** Codes this offer replaced. A row still holding one reads as the new default, off. */
const RETIRED_CODES = ['SM299', 'SM20']

export function normalisePromo(raw: unknown): CheckoutPromo {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<CheckoutPromo>
  // Until the 20261129a SQL rewrites the row, the database still holds the old
  // SM299 wording ("ลงประกาศแรกฟรี 1 เดือน"). Never show it next to the free
  // 3-month offer: read it as SM2026, switched off until the Founder turns it on.
  if (typeof r.code === 'string' && RETIRED_CODES.includes(r.code.trim().toUpperCase())) return { ...DEFAULT_PROMO }
  return {
    enabled: r.enabled === true,
    code: typeof r.code === 'string' ? r.code.trim().toUpperCase() : DEFAULT_PROMO.code,
    title_th: r.title_th || DEFAULT_PROMO.title_th,
    title_en: r.title_en || DEFAULT_PROMO.title_en,
    note_th: r.note_th || DEFAULT_PROMO.note_th,
    note_en: r.note_en || DEFAULT_PROMO.note_en,
  }
}
