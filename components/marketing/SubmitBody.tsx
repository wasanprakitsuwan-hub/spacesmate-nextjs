// Link here is LocaleLink: it keeps the reader in the language they are already
// reading, so an href written as a Thai path resolves to its English
// counterpart on /en/* pages. An href with no English page passes through
// unchanged. The list of which is in lib/routes-i18n, deliberately not
// repeated here — it was copied into 16 files and went stale in all of them
// the moment /manage and /blog got English pages. See
// components/ui/LocaleLink and lib/routes-i18n.
import Link from '@/components/ui/LocaleLink'
import { MAX_IMAGES_ANY_PACKAGE, PACKAGE_PRICE_THB, PACKAGE_IMAGE_LIMITS, PACKAGE_ALLOWS_VIDEO, packageMonths } from '@/lib/packages'
import { localeHref } from '@/lib/routes-i18n'
import { SUBMIT_T, type Locale, type SubmitStrings } from '@/lib/pages-i18n'
import { buildPlans, PRICING_T, PRICING_FAQ_T } from '@/lib/pricing-i18n'
import { FaqLd } from '@/components/seo/JsonLd'
import Icon, { type IconName } from '@/components/ui/Icon'
import CopyCodeButton from '@/components/marketing/CopyCodeButton'
import { getCheckoutPromo } from '@/lib/promo-server'
import { isFreeListingOn } from '@/lib/free-listing'
import Sm299Banner from '@/components/sections/Sm299Banner'
import { C, WRAP, h2Style } from '@/lib/ui'


// ─── Data ─────────────────────────────────────────────────────────────────────

/**
 * Layout follows the round 6 mockup (approved 26 Oct 2026): green hero with a
 * sample listing card, stats, four reasons, three steps each with a small
 * screenshot of that screen, packages with the promo banner, FAQ, and a
 * closing band with a photo.
 */

/** Real listing photos from /public. */
const PHOTOS = {
  room:     '/properties/domethong-apartment-bts-yaek-kor-por-or-sai-mai.jpg',
  roomWhite:'/properties/bannai-ratchada-soi-5-mrt-soonwatthanatham.jpg',
  kitchen:  '/properties/laidback-place-sukhumvit-71.jpg',
  building: '/properties/metro-luxe-rama-4-unit-314-119-rent-bts-ekkamai.jpg',
}

/** Secondary text on the green bands. */
const ON_GREEN = '#cfe3d9'

const stats = (t: SubmitStrings) => [
  { icon: 'pin' as IconName,  num: '50+',       label: t.statAreas },
  { icon: 'tag' as IconName,  num: `฿${PACKAGE_PRICE_THB.basic}`, label: t.statPriceSub },
  { icon: 'bolt' as IconName, num: t.statHours, label: t.statInstant },
]

const why = (t: SubmitStrings) => [
  { icon: 'renters' as IconName, title: t.why1Title, desc: t.why1Body },
  { icon: 'badge' as IconName,   title: t.why2Title, desc: t.why2Body },
  { icon: 'cash' as IconName,    title: t.why3Title, desc: t.why3Body },
  { icon: 'shuffle' as IconName, title: t.why4Title, desc: t.why4Body },
]

// Order matters and it changed: writing comes first and costs nothing, buying
// comes second. The old copy opened with "เลือกแพ็กเกจ", which put a price in
// front of someone before they had a listing to publish.
const steps = (t: SubmitStrings) => [
  { num: '1', title: t.step1TitleFull, desc: t.step1Desc(MAX_IMAGES_ANY_PACKAGE) },
  { num: '2', title: t.step2Title,     desc: t.step2Body },
  { num: '3', title: t.step3Title,     desc: t.step3Body },
]

/** Icons for PRICING_T.includes, by position. */
const INCLUDE_ICONS: IconName[] = ['eye', 'building', 'renters', 'phone', 'chart', 'train', 'globe', 'search', 'shuffle', 'noFee']

// Cards for this page, built from the same source /pricing uses.
//
// This used to be its own copy of the package table, with savings: '22%' and
// '30%' written out as strings. They were right, but only because the prices
// had not changed since someone typed them: /pricing derives its figure from
// PACKAGE_PRICE_THB, so the first price change would have left this page
// advertising a discount the code could prove was wrong.
function packagesFor(locale: Locale) {
  const t = SUBMIT_T[locale]
  return buildPlans(locale).map(p => ({
    id: p.id,
    period: p.name,
    price: p.price,
    durationLabel: p.durationLabel,
    sub: `${t.oneListing} · ${p.durationLabel}`,
    // Featured card moved to Premium (Founder, 29 Nov 2026). Its badge says
    // 'best value' because it is the lowest price per month; 'most popular'
    // would be a claim we have no sales data for.
    // Standard: 'most popular' pill added on the Founder's call (29 Nov 2026).
    badge: p.id === 'premium' ? t.bestValueBadge : p.id === 'standard' ? t.popularBadge : null,
    savings: p.savingsPct > 0 ? `${p.savingsPct}%` : null,
    // Only worth saying for the multi-month packages; Basic is already per month.
    perMonth: p.savingsPct > 0 ? p.perMonth.toLocaleString('en-US') : null,
    highlight: p.id === 'premium',
    // Features are [duration, photos, video], so the icons follow that order.
    features: p.features.map((f, j) => ({ text: f, icon: (j === 0 ? 'clock' : j === 1 ? 'image' : p.allowVideo ? 'video' : 'videoOff') as IconName, muted: j === 2 && !p.allowVideo })),
  }))
}

// ─── Small pieces ─────────────────────────────────────────────────────────────

const wrap = (pad: string): React.CSSProperties => ({ maxWidth: WRAP, margin: '0 auto', padding: pad, boxSizing: 'border-box' })

/** A browser-chrome frame around a mini screenshot of a real screen. */
function Shot({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <figure aria-hidden="true" style={{ margin: 0, border: `1px solid ${C.line}`, borderRadius: 8, overflow: 'hidden', background: C.paper }}>
      <div style={{ display: 'flex', gap: 5, alignItems: 'center', padding: '8px 10px', borderBottom: `1px solid ${C.line}`, background: C.white }}>
        {[0, 1, 2].map(i => <span key={i} style={{ width: 8, height: 8, borderRadius: '50%', background: C.border }} />)}
        <span style={{ marginLeft: 8, fontSize: 11, color: C.muted }}>{url}</span>
      </div>
      <div style={{ padding: 14, height: 230, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, lineHeight: 1.5 }}>
        {children}
      </div>
    </figure>
  )
}

const field: React.CSSProperties = { background: C.white, border: `1px solid ${C.border}`, borderRadius: 4, padding: '5px 8px' }
const thumb = (w: number | string, h: number): React.CSSProperties => ({ width: w, height: h, objectFit: 'cover', borderRadius: 3, display: 'block', flexShrink: 0 })

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function SubmitBody({ locale = 'th' }: { locale?: Locale }) {
  const t = SUBMIT_T[locale]
  const pt = PRICING_T[locale]
  const PACKAGES = packagesFor(locale)
  const STATS = stats(t)
  const WHY = why(t)
  const STEPS = steps(t)
  // Shown only while the promo is switched on in Settings › การชำระเงิน, so the
  // page never advertises a code that Stripe would reject.
  const [promo, freeOn] = await Promise.all([getCheckoutPromo(), isFreeListingOn()])
  // Discount shown under each paid price, from the advertised wording ("ลด 20% ...").
  const promoPct = promo.enabled ? Number(/(\d{1,2})\s*%/.exec(locale === 'en' ? promo.title_en : promo.title_th)?.[1] ?? 0) : 0
  const fmtN = (n: number) => n.toLocaleString('en-US')
  type Row = { text: string; on: boolean; isNew?: boolean }
  const rowsFor = (months: number, photos: number, video: boolean): Row[] => [
    { text: t.pkgShow(months), on: true },
    { text: t.pkgPhotos(photos), on: true },
    { text: t.pkgUnlimitedViews, on: true },
    { text: t.pkgDirect, on: true },
    { text: t.pkgStats, on: true },
    { text: t.pkgVideo, on: video, isNew: true },
  ]
  const CARDS: Array<{ id: string; name: string; nameNote?: string; price: string; unit: string; sub: string; withCode: string | null; save?: string | null; badge: string | null; highlight: boolean; rows: Row[] }> = [
    ...(freeOn ? [{
      id: 'free', name: t.pkgFreeName, nameNote: t.pkgFreeFor, price: '0', unit: t.pkgFreePrice, sub: t.pkgFreeSub,
      withCode: null, badge: null, highlight: false,
      // The free slot is a Standard slot (lib/slots ensureWelcomeSlot), shown for 3 months.
      rows: rowsFor(3, PACKAGE_IMAGE_LIMITS.standard, PACKAGE_ALLOWS_VIDEO.standard),
    }] : []),
    ...PACKAGES.map(p => {
      const months = packageMonths(p.id)
      return {
        id: p.id, name: p.period, price: p.price,
        unit: months === 1 ? t.pkgPerMonth : t.pkgPerTerm(months),
        sub: p.perMonth ? t.pkgAvg(p.perMonth) : t.oneListing,
        save: p.savings ? `${t.save} ${p.savings}` : null,
        withCode: promoPct > 0 ? t.pkgWithCode(promo.code, fmtN(Math.round(PACKAGE_PRICE_THB[p.id] * (100 - promoPct) / 100))) : null,
        badge: p.badge, highlight: p.highlight,
        rows: rowsFor(months, PACKAGE_IMAGE_LIMITS[p.id], PACKAGE_ALLOWS_VIDEO[p.id]),
      }
    }),
  ]
  const promoTitle = locale === 'en' ? promo.title_en : promo.title_th
  const newHref = localeHref('/list-your-property/new', locale)
  const standard = PACKAGES.find(p => p.id === 'standard') ?? PACKAGES[0]

  return (
    <div style={{ background: C.paper, color: C.ink }}>

      {/* ── 1. Hero: green band, text left, sample listing card right ── */}
      <section style={{ background: C.green, color: C.white }}>
        <div style={{ ...wrap('64px 16px'), display: 'flex', gap: 48, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ flex: '1 1 520px', minWidth: 0 }}>
            {/* Customer-first hero (Founder, 29 Nov 2026, after the FB ad page):
                the offer is the headline and one button starts the listing.
                Everything else is further down. */}
            <span style={{ fontSize: 14, color: ON_GREEN, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}><Icon name="home" size={18} color={ON_GREEN} />{t.ownersEyebrow}</span>
            <h1 style={{ margin: '0 0 16px', fontSize: 'clamp(34px, 4.8vw, 50px)', lineHeight: 1.22, fontWeight: 600, color: C.white }}>
              {t.ownersTitle}<br /><span style={{ color: freeOn ? '#f2b25c' : C.white }}>{freeOn ? t.heroFreeB : t.heroTitleB}</span>
            </h1>
            <p style={{ margin: '0 0 26px', fontSize: 17, lineHeight: 1.7, color: ON_GREEN, maxWidth: 540 }}>{freeOn ? t.heroFreeSub : t.ownersBody}</p>
            <Link href={newHref} className="sm-lyp-cta" style={{ background: C.white, color: C.green, padding: '15px 30px', borderRadius: 6, fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none', fontSize: 17 }}>
              {freeOn ? t.heroFreeCta : t.ownersCta1}
            </Link>
            <p style={{ margin: '14px 0 0', fontSize: 14, color: ON_GREEN }}>{freeOn ? t.heroFreeTrust : t.heroPaidTrust}</p>
            {!freeOn && promo.enabled && (
              <p style={{ margin: '10px 0 0', fontSize: 14, color: '#f2b25c', fontWeight: 600 }}>{promoTitle} · {t.useCode} {promo.code}</p>
            )}
            <p style={{ margin: '22px 0 0', fontSize: 14.5 }}>
              <Link href="/manage" style={{ color: C.white, textDecoration: 'underline', textUnderlineOffset: 3 }}>{t.ownersCta2}</Link>
            </p>
          </div>

          {/* What a published listing looks like. Placeholders in brackets, not invented data. */}
          <div className="sm-lyp-sample" style={{ flex: '0 1 400px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ fontSize: 13, color: ON_GREEN }}>{t.sampleCaption}</span>
            <article aria-hidden="true" style={{ background: C.white, color: C.ink, borderRadius: 8, overflow: 'hidden' }}>
              <img src={PHOTOS.room} alt="" style={{ width: '100%', height: 220, objectFit: 'cover', display: 'block' }} />
              <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, fontWeight: 500, background: C.tint, color: C.green, borderRadius: 4, padding: '2px 8px' }}>{t.sampleType}</span>
                  <span style={{ fontSize: 12, fontWeight: 500, background: '#84c341', color: '#1d2a0c', borderRadius: 4, padding: '2px 8px' }}>{t.sampleStation}</span>
                </span>
                <span style={{ fontWeight: 600, fontSize: 17, color: C.green }}>{t.sampleName}</span>
                <span style={{ display: 'flex', gap: 14, fontSize: 13.5, color: C.muted }}>
                  <span style={{ display: 'flex', gap: 5, alignItems: 'center' }}><Icon name="bed" size={16} color={C.muted} />{t.sampleBeds}</span>
                  <span style={{ display: 'flex', gap: 5, alignItems: 'center' }}><Icon name="grid" size={16} color={C.muted} />{t.sampleSize}</span>
                </span>
                <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: `1px solid ${C.line2}`, paddingTop: 10, marginTop: 2 }}>
                  <span style={{ fontSize: 20, fontWeight: 600, color: C.amber }}>{t.samplePrice}<span style={{ fontSize: 13, color: C.muted, fontWeight: 400 }}>{t.perMonth}</span></span>
                  <span style={{ fontSize: 13, color: C.teal, display: 'flex', gap: 4, alignItems: 'center' }}><Icon name="chat" size={16} color={C.teal} />{t.sampleContact}</span>
                </span>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* ── 3. Steps, each with a screenshot of that screen ── */}
      <section style={wrap('48px 16px 64px')}>
        <h2 style={{ ...h2Style(28), margin: '0 0 24px' }}>{t.stepsHeading}</h2>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          {STEPS.map((s, i) => (
            <li key={s.num} style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {i === 0 && (
                <Shot url="spacesmate.com/list-your-property/new">
                  <span style={{ fontWeight: 600, color: C.green, fontSize: 13 }}>{t.shotNewTitle}</span>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}><span style={{ color: C.muted }}>{t.shotListingName}</span><span style={field}>{t.shotListingValue}</span></span>
                  <span style={{ display: 'flex', gap: 6 }}>
                    <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}><span style={{ color: C.muted }}>{t.shotRent}</span><span style={field}>{t.shotRentValue}</span></span>
                    <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}><span style={{ color: C.muted }}>{t.shotSize}</span><span style={field}>{t.sampleSize}</span></span>
                  </span>
                  <span style={{ color: C.muted }}>{t.shotPhotos(MAX_IMAGES_ANY_PACKAGE)}</span>
                  <span style={{ display: 'flex', gap: 6 }}>
                    {[PHOTOS.room, PHOTOS.roomWhite, PHOTOS.kitchen].map(src => <img key={src} src={src} alt="" loading="lazy" style={thumb('25%', 46)} />)}
                    <span style={{ width: '25%', height: 46, border: `1px dashed ${C.teal}`, borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.teal, fontSize: 16 }}>+</span>
                  </span>
                  <span style={{ marginTop: 'auto', alignSelf: 'flex-end', ...field, padding: '5px 10px' }}>{t.shotSaveDraft}</span>
                </Shot>
              )}
              {i === 1 && (
                <Shot url="spacesmate.com/checkout">
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center', background: C.white, border: `1px solid ${C.line}`, borderRadius: 4, padding: 6 }}>
                    <img src={PHOTOS.room} alt="" loading="lazy" style={thumb(40, 30)} />
                    <span style={{ display: 'flex', flexDirection: 'column' }}><span style={{ color: C.muted, fontSize: 11 }}>{t.shotSelected}</span><span style={{ fontWeight: 600, color: C.green }}>{t.shotListingValue}</span></span>
                  </span>
                  {PACKAGES.map(p => {
                    const on = p.id === standard.id
                    return (
                      <span key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: on ? C.tint : C.white, border: on ? `1.5px solid ${C.teal}` : `1px solid ${C.border}`, borderRadius: 4, padding: '7px 9px' }}>
                        <span style={{ display: 'flex', flexDirection: 'column' }}><span style={{ fontWeight: 600, color: C.green }}>{p.period}</span><span style={{ color: C.muted, fontSize: 11 }}>{p.durationLabel}</span></span>
                        <span style={{ fontWeight: 600 }}>฿{p.price}</span>
                      </span>
                    )
                  })}
                  <span style={{ marginTop: 'auto', background: C.teal, color: C.white, borderRadius: 4, padding: '6px 10px', textAlign: 'center' }}>{t.shotPay(standard.price)}</span>
                </Shot>
              )}
              {i === 2 && (
                <Shot url="spacesmate.com/owner-dashboard">
                  <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 600, color: C.green, fontSize: 13 }}>{t.shotMine}</span>
                    <span style={{ display: 'flex', gap: 4, alignItems: 'center', color: C.teal }}><Icon name="check" size={14} color={C.teal} strokeWidth={2} />{t.shotPaid}</span>
                  </span>
                  <span style={{ display: 'flex', gap: 8, background: C.white, border: `1px solid ${C.line}`, borderRadius: 4, padding: 8 }}>
                    <img src={PHOTOS.room} alt="" loading="lazy" style={thumb(64, 50)} />
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                      <span style={{ fontWeight: 600, color: C.green }}>{t.shotListingValue}</span>
                      <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span style={{ background: C.tint, color: C.green, borderRadius: 3, padding: '1px 6px', fontWeight: 600 }}>{t.shotLive}</span><span style={{ color: C.muted }}>{standard.period}</span></span>
                      <span style={{ color: C.muted }}>{t.shotAutoClose}</span>
                    </span>
                  </span>
                  <span style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                    {[t.shotEdit, t.shotExtend, t.shotStats].map(b => <span key={b} style={{ flex: 1, textAlign: 'center', ...field }}>{b}</span>)}
                  </span>
                </Shot>
              )}
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <span style={{ width: 32, height: 32, borderRadius: '50%', background: i === 0 ? C.green : C.tint, color: i === 0 ? C.white : C.green, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Outfit', sans-serif", fontWeight: 600, flexShrink: 0 }}>{s.num}</span>
                <span>
                  <h3 style={{ fontWeight: 600, fontSize: 17, color: C.green, margin: '0 0 2px' }}>{s.title}</h3>
                  <p style={{ fontSize: 14.5, color: C.muted, lineHeight: 1.7, margin: 0 }}>{s.desc}</p>
                </span>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* stats */}
      <section style={{ background: C.white, borderBottom: `1px solid ${C.line}` }}>
        <div style={{ ...wrap('0 16px'), display: 'flex', flexWrap: 'wrap' }}>
          {STATS.map(s => (
            <div key={s.label} style={{ flex: '1 1 260px', display: 'flex', gap: 14, alignItems: 'center', padding: '22px 20px 22px 0' }}>
              <Icon name={s.icon} size={28} color={C.teal} />
              <span>
                <span style={{ display: 'block', fontFamily: "'Outfit', sans-serif", fontSize: 22, fontWeight: 600, color: C.green, lineHeight: 1.3 }}>{s.num}</span>
                <span style={{ display: 'block', fontSize: 14, color: C.muted }}>{s.label}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* ── 2. Why ── */}
      <section style={wrap('64px 16px 24px')}>
        <h2 style={{ ...h2Style(28), margin: '0 0 6px' }}>{t.whyHeadingA} SpacesMate {t.whyHeadingB}</h2>
        <p style={{ margin: '0 0 26px', color: C.muted, fontSize: 15 }}>{t.whySub}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
          {WHY.map(w => (
            <div key={w.title} style={{ flex: '1 1 250px', display: 'flex', flexDirection: 'column', gap: 10, padding: 24, background: C.white, border: `1px solid ${C.line}`, borderRadius: 8 }}>
              <span style={{ width: 48, height: 48, borderRadius: 8, background: C.tint, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name={w.icon} size={24} color={C.green} /></span>
              <h3 style={{ fontWeight: 600, fontSize: 17, color: C.green, margin: 0, lineHeight: 1.4 }}>{w.title}</h3>
              <p style={{ fontSize: 14.5, color: C.muted, lineHeight: 1.75, margin: 0 }}>{w.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── 4. Packages ── */}
      {/* id: /pricing redirects here (next.config.js). */}
      <section id="packages" style={{ background: C.white, borderTop: `1px solid ${C.line}`, scrollMarginTop: 80 }}>
        <div style={{ maxWidth: 1100, margin: '0 auto', padding: '64px 16px', boxSizing: 'border-box' }}>
          <h2 style={{ ...h2Style(28), margin: '0 0 6px', textAlign: 'center' }}>{t.packagesHeading}</h2>
          <p style={{ margin: '0 0 8px', color: C.muted, textAlign: 'center', fontSize: 15 }}>{t.note1}</p>
          {/* The rule that removes the decision from the listing form: you are
              never choosing what you may enter, only how much of it shows. */}
          <p style={{ margin: '0 0 24px', color: C.muted, textAlign: 'center', fontSize: 14, lineHeight: 1.6 }}>
            {t.note2Full(MAX_IMAGES_ANY_PACKAGE)}
            <br />{t.note2TailA}<strong style={{ color: C.green, fontWeight: 600 }}>{t.note2Strong}</strong>{t.note2TailB}
          </p>

          {freeOn && (
            <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap', background: C.green, color: C.white, borderRadius: 8, padding: '22px 26px', marginBottom: 16 }}>
              <span style={{ width: 56, height: 56, borderRadius: '50%', background: C.white, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name="gift" size={28} color={C.green} strokeWidth={1.8} /></span>
              <span style={{ flex: '1 1 320px', minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 24, fontWeight: 600, lineHeight: 1.3 }}>{t.freeFirstTitle}</span>
                <span style={{ display: 'block', fontSize: 15, marginTop: 2, color: ON_GREEN }}>{t.freeFirstSub}</span>
              </span>
            </div>
          )}

          {promo.enabled && (
            <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap', background: C.amber, color: C.white, borderRadius: 8, padding: '22px 26px', marginBottom: 24 }}>
              <span style={{ width: 56, height: 56, borderRadius: '50%', background: C.white, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name="gift" size={28} color={C.amber} strokeWidth={1.8} /></span>
              <span style={{ flex: '1 1 320px', minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 24, fontWeight: 600, lineHeight: 1.3 }}>{promoTitle}</span>
                <span style={{ display: 'block', fontSize: 15, marginTop: 2 }}>{t.promoSub}</span>
              </span>
              <span style={{ display: 'flex', alignItems: 'stretch', background: C.white, borderRadius: 8, overflow: 'hidden', flexShrink: 0 }}>
                <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 28, fontWeight: 600, letterSpacing: 3, color: C.amber, padding: '8px 20px', borderRight: '2px dashed #e8c79a', display: 'flex', alignItems: 'center' }}>{promo.code}</span>
                <CopyCodeButton code={promo.code} label={t.copyCode} copiedLabel={t.copied} />
              </span>
            </div>
          )}

          {/* Comparison cards (Founder, 29 Nov 2026, after a competitor's
              layout): price block, divider, the same rows on every card, a
              feature a package lacks struck through. Free leads while the
              free first listing is on. */}
          <div className="sm-pkg-grid">
            {CARDS.map(c => (
              <div key={c.id} className="sm-pkg" style={{ border: c.highlight ? `2px solid ${C.teal}` : `1px solid ${C.line}` }}>
                {c.badge && <span className="sm-pkg-badge">{c.badge}</span>}
                <div className="sm-pkg-head" style={{ padding: '26px 22px 20px', borderBottom: `1px solid ${C.line}` }}>
                  <h3 style={{ margin: 0, fontFamily: "'Outfit', sans-serif", fontSize: 24, fontWeight: 600, color: C.teal }}>
                    {c.name}{c.nameNote && <span style={{ fontFamily: 'inherit', fontSize: 13, fontWeight: 400, color: C.muted, marginLeft: 6 }}>{c.nameNote}</span>}
                    {c.save && <span style={{ marginLeft: 8, fontFamily: 'Prompt, sans-serif', fontSize: 12, fontWeight: 600, color: C.green, background: C.tint, borderRadius: 4, padding: '2px 8px', verticalAlign: 4 }}>{c.save}</span>}
                  </h3>
                  <p style={{ margin: '14px 0 0', display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 36, fontWeight: 700, color: C.ink, lineHeight: 1 }}>฿{c.price}</span>
                    <span style={{ fontSize: 13.5, color: C.muted, whiteSpace: 'nowrap' }}>{c.unit}</span>
                  </p>
                  <p style={{ margin: '10px 0 0', fontSize: 13.5, lineHeight: 1.5, color: C.muted, minHeight: 20 }}>{c.sub}</p>
                  {c.withCode && <p style={{ margin: '6px 0 0', fontSize: 13, fontWeight: 600, color: C.amber }}>{c.withCode}</p>}
                </div>
                <ul style={{ listStyle: 'none', margin: 0, padding: '18px 22px 24px', display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14.5 }}>
                  {c.rows.map(r => (
                    <li key={r.text} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', color: r.on ? C.ink : C.muted }}>
                      <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: '50%', background: r.on ? C.teal : '#d6d3cc', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>
                        <Icon name="check" size={13} color={C.white} strokeWidth={2.4} />
                      </span>
                      <span style={{ textDecoration: r.on ? 'none' : 'line-through', lineHeight: 1.45 }}>
                        {r.text}
                        {r.isNew && r.on && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 600, color: C.white, background: C.amber, borderRadius: 4, padding: '1px 6px', verticalAlign: 2 }}>{t.pkgNew}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <style>{`
            .sm-pkg-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 16px; padding-top: 14px; }
            .sm-pkg { position: relative; background: #fff; border-radius: 14px; display: flex; flex-direction: column; }
            .sm-pkg-head { min-height: 0; }
            @media (min-width: 760px) { .sm-pkg-head { min-height: 190px; box-sizing: border-box; } }
            .sm-pkg-badge { position: absolute; top: -14px; right: 16px; background: ${C.amber}; color: #fff; font-size: 13px; font-weight: 600; border-radius: 999px; padding: 5px 14px; }
          `}</style>

          {/* What every package gets. The cards above carry only what differs
              (duration, price, photos, video), so this list is not repeated
              three times. */}
          <div style={{ marginTop: 16, border: `1px solid ${C.line}`, borderRadius: 8, padding: '22px 24px', background: C.paper }}>
            <h3 style={{ fontWeight: 600, color: C.green, margin: '0 0 12px', fontSize: 16 }}>{pt.includesTitle}</h3>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: '10px 24px', fontSize: 14.5 }}>
              {pt.includes.map((f, j) => (
                <li key={f} style={{ flex: '1 1 300px', display: 'flex', gap: 10, alignItems: 'center' }}>
                  <Icon name={INCLUDE_ICONS[j] ?? 'check'} size={18} color={C.teal} />{f}
                </li>
              ))}
            </ul>
          </div>

          {/* The cards show prices only. Slots are bought from the owner
              dashboard (/checkout), so this page has one call to action:
              write the listing. */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginTop: 28, textAlign: 'center' }}>
            <Link href={newHref} className="sm-btn-primary" style={{ background: C.teal, color: C.white, padding: '13px 24px', borderRadius: 6, fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none', fontSize: 15 }}>
              <Icon name="edit" size={18} color={C.white} strokeWidth={1.8} />{t.draftTitle}
            </Link>
            <span style={{ fontSize: 13.5, color: C.muted }}>{t.draftBody}</span>
          </div>
        </div>
      </section>

      {/* ── 5. FAQ ── */}
      {/* Moved from /pricing with the page, structured data included, so the
          FAQ result in search follows it here. Every answer is shown open. */}
      <FaqLd qa={PRICING_FAQ_T[locale]} />
      <section style={{ borderTop: `1px solid ${C.line}` }}>
        <div style={{ maxWidth: 860, margin: '0 auto', padding: '64px 16px', boxSizing: 'border-box' }}>
          <h2 style={{ ...h2Style(28), margin: '0 0 20px', display: 'flex', alignItems: 'center', gap: 10 }}><Icon name="help" size={26} color={C.green} />{pt.faqHeading}</h2>
          <div style={{ borderTop: `1px solid ${C.line}` }}>
            {PRICING_FAQ_T[locale].map(f => (
              <div key={f.q} style={{ borderBottom: `1px solid ${C.line}`, padding: '16px 0' }}>
                <h3 style={{ fontWeight: 600, color: C.green, margin: 0, fontSize: 15.5 }}>{f.q}</h3>
                <p style={{ margin: '8px 0 0', color: '#4a4642', lineHeight: 1.8, fontSize: 15 }}>{f.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 6. Closing: the owner offer banner while the free listing or the promo is on, otherwise text + photo ── */}
      {promo.enabled || freeOn ? <Sm299Banner locale={locale} placement="page" /> : (
      <section style={wrap('0 16px 72px')}>
        <div style={{ background: C.green, borderRadius: 8, overflow: 'hidden', display: 'flex', flexWrap: 'wrap', alignItems: 'stretch' }}>
          <div style={{ flex: '1 1 440px', minWidth: 0, padding: '44px 40px', display: 'flex', flexDirection: 'column', gap: 14, color: C.white, justifyContent: 'center', boxSizing: 'border-box' }}>
            <h2 style={{ ...h2Style(30), color: C.white, lineHeight: 1.3 }}>{t.closingTitle}</h2>
            <p style={{ color: ON_GREEN, fontSize: 16, margin: 0 }}>{t.closingBody}</p>
            <Link href={newHref} style={{ alignSelf: 'flex-start', background: C.white, color: C.green, padding: '12px 22px', borderRadius: 6, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 4, textDecoration: 'none', fontSize: 15 }}>
              {t.ownersCta1}<Icon name="arrowRight" size={18} color={C.green} strokeWidth={1.8} />
            </Link>
          </div>
          <img src={PHOTOS.building} alt={t.closingAlt} loading="lazy" style={{ flex: '1 1 360px', minWidth: 0, height: 300, objectFit: 'cover', display: 'block' }} />
        </div>
      </section>
      )}

      {/* Phones: the start button stays in reach while reading the details. */}
      <style>{`
        .sm-lyp-bar { display: none; }
        @media (max-width: 720px) {
          .sm-lyp-sample { display: none !important; }
          .sm-lyp-cta { display: flex !important; width: 100%; box-sizing: border-box; }
          .sm-lyp-bar { display: block; position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); background: rgba(255,255,255,0.97); border-top: 1px solid ${C.line}; }
          .sm-lyp-pad { height: 76px; }
          .sm-floating-chat { bottom: 92px !important; }
        }
      `}</style>
      <div className="sm-lyp-pad" />
      <div className="sm-lyp-bar">
        <Link href={newHref} style={{ display: 'block', textAlign: 'center', background: C.teal, color: C.white, padding: '13px 16px', borderRadius: 6, fontWeight: 600, fontSize: 16, textDecoration: 'none' }}>
          {freeOn ? t.heroFreeCta : t.ownersCta1}
        </Link>
      </div>
    </div>
  )
}
