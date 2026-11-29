import { createServerClient } from '@/lib/supabase'
import { DEFAULT_PROMO, normalisePromo, type CheckoutPromo } from '@/lib/promo'

/**
 * The checkout promo, read on the server for pages that advertise it
 * (/list-your-property). Kept out of lib/promo so the client checkout bundle
 * does not pull in the Supabase server client.
 *
 * Any failure reads as the default, which is disabled: a page that cannot
 * confirm the code is live should not advertise it.
 */
/**
 * Vercel preview deployments share the live database, which keeps the offer
 * off until the Founder launches it. So that a preview shows the pages as they
 * will look after launch, previews advertise the code as on. Display only:
 * checkout reads the setting itself and is unaffected.
 */
function previewPromo(p: CheckoutPromo): CheckoutPromo {
  return process.env.VERCEL_ENV === 'preview' ? { ...p, enabled: true } : p
}

export async function getCheckoutPromo(): Promise<CheckoutPromo> {
  try {
    const { data, error } = await createServerClient()
      .from('site_settings')
      .select('value')
      .eq('key', 'checkout_promo')
      .maybeSingle()
    if (error || !data) return previewPromo(DEFAULT_PROMO)
    return previewPromo(normalisePromo(data.value))
  } catch {
    return DEFAULT_PROMO
  }
}
