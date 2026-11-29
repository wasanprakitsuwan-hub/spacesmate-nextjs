import { stripe } from '@/lib/stripe'
import { createServerClient } from '@/lib/supabase'

/**
 * One use of a promo code per account (Founder, 29 Nov 2026).
 *
 * Stripe can cap a promotion code's total redemptions and restrict it to a
 * customer's first purchase, but it has no "once per customer" rule. So we keep
 * the count in promo_redemptions (20261129a migration):
 *
 *   · /api/stripe/promo-check answers 'used' for a code this account has used.
 *   · The payment routes reserve the use (status 'pending', with the session id)
 *     before sending the owner to Stripe, and refuse a second open checkout.
 *   · The webhook marks it 'redeemed' once the payment is granted.
 *
 * A pending row whose Stripe session expired or was never paid does not count:
 * the owner gave up, and may try again.
 *
 * Every function fails open (as unused) when the table is missing, i.e. before
 * the migration runs. A lost discount check costs one 20% sale; a failure that
 * blocks every checkout costs all of them.
 */

export async function promoUsedBy(userId: string, promotionCodeId: string): Promise<boolean> {
  try {
    const { data, error } = await createServerClient()
      .from('promo_redemptions')
      .select('status, stripe_session_id')
      .eq('user_id', userId)
      .eq('promotion_code_id', promotionCodeId)
      .maybeSingle()
    if (error || !data) return false
    if (data.status === 'redeemed') return true
    if (!data.stripe_session_id) return false
    // Pending: only a checkout that is still open or already paid counts.
    const s = await stripe.checkout.sessions.retrieve(data.stripe_session_id)
    return s.status === 'open' || (s.status === 'complete' && s.payment_status !== 'unpaid')
  } catch (err) {
    console.error('[promo-redemption] check failed (treated as unused) —', err instanceof Error ? err.message : err)
    return false
  }
}

/** Reserve the use for a checkout session that carries the code. */
export async function reservePromo(userId: string, promotionCodeId: string, code: string, sessionId: string): Promise<void> {
  const { error } = await createServerClient()
    .from('promo_redemptions')
    .upsert({
      user_id: userId,
      promotion_code_id: promotionCodeId,
      code,
      stripe_session_id: sessionId,
      status: 'pending',
      created_at: new Date().toISOString(),
    }, { onConflict: 'user_id,promotion_code_id' })
  if (error) console.error('[promo-redemption] reserve failed —', error.message)
}

/** Called by the webhook once a session with a discount has been granted. */
export async function markPromoRedeemed(sessionId: string): Promise<void> {
  const { error } = await createServerClient()
    .from('promo_redemptions')
    .update({ status: 'redeemed', redeemed_at: new Date().toISOString() })
    .eq('stripe_session_id', sessionId)
  if (error) console.error('[promo-redemption] mark redeemed failed —', error.message)
}
