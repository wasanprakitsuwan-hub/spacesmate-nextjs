import type Stripe from 'stripe'
import { stripe } from '@/lib/stripe'

/** An active Stripe promotion code by what the buyer typed, or null. Server only. */
export async function findPromotionCode(code: string): Promise<Stripe.PromotionCode | null> {
  const clean = code.trim()
  if (!clean || clean.length > 64) return null
  const list = await stripe.promotionCodes.list({ code: clean, active: true, limit: 1 })
  const promo = list.data[0]
  if (!promo) return null
  if (promo.expires_at && promo.expires_at * 1000 < Date.now()) return null
  return promo
}

/**
 * What a checkout session gets for an optional promotion code id: the code
 * attached as a discount, or nothing.
 *
 * Stripe's own "add promotion code" field used to be offered when no code had
 * been applied. It is off since 29 Nov 2026: a code typed there would skip the
 * once-per-account check (lib/promo-redemption), so codes are taken only on
 * /checkout, where that check runs.
 */
export async function promoSessionParams(promotionCodeId: unknown): Promise<
  { discounts: { promotion_code: string }[]; promo: { id: string; code: string } } | { promo: null }
> {
  if (typeof promotionCodeId === 'string' && promotionCodeId.startsWith('promo_')) {
    const promo = await stripe.promotionCodes.retrieve(promotionCodeId)
    if (promo.active && !(promo.expires_at && promo.expires_at * 1000 < Date.now())) {
      return { discounts: [{ promotion_code: promo.id }], promo: { id: promo.id, code: promo.code } }
    }
    throw new Error('promo_inactive')
  }
  return { promo: null }
}
