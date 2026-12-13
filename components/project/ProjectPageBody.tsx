import Link from '@/components/ui/LocaleLink'
import { ItemListLd, BreadcrumbLd } from '@/components/seo/JsonLd'
import { projectCopy, projectPath, type ProjectView } from '@/lib/project-pages'
import { C, RADIUS, WRAP } from '@/lib/ui'

const SITE = 'https://spacesmate.com'

export default function ProjectPageBody({ view, locale }: { view: ProjectView; locale: 'th' | 'en' }) {
  const t = projectCopy(locale)
  const name = locale === 'en' && view.nameEn ? view.nameEn : view.nameTh
  const kind = t[view.kind]
  const path = projectPath(view.kind, view.slug, locale)
  const url = `${SITE}${path}`
  const home = locale === 'en' ? `${SITE}/en` : `${SITE}/`
  const search = locale === 'en' ? `${SITE}/en/search` : `${SITE}/search`
  const price = view.priceFrom ? `฿${view.priceFrom.toLocaleString('en-US')}` : ''
  const pin = view.lat != null && view.lng != null

  return (
    <div style={{ background: C.paper, minHeight: '100vh' }}>
      <ItemListLd
        name={`${kind} ${name}`}
        items={view.units.map(u => ({
          url: `${SITE}${locale === 'en' ? '/en' : ''}/property/${encodeURI(u.slug)}`,
          name: locale === 'en' && u.titleEn ? u.titleEn : u.titleTh,
        }))}
      />
      <BreadcrumbLd trail={[
        { name: locale === 'en' ? 'Home' : 'หน้าแรก', url: home },
        { name: locale === 'en' ? 'Search' : 'ค้นหาที่พัก', url: search },
        { name, url },
      ]} />

      <div style={{ background: 'linear-gradient(135deg,#02402e,#048c73)', padding: '48px 24px 56px' }}>
        <div style={{ maxWidth: WRAP, margin: '0 auto' }}>
          <nav style={{ fontSize: 13, color: 'rgba(255,255,255,0.7)', marginBottom: 14 }}>
            <Link href="/" style={{ color: 'rgba(255,255,255,0.7)' }}>{locale === 'en' ? 'Home' : 'หน้าแรก'}</Link>
            {' / '}
            <Link href="/search" style={{ color: 'rgba(255,255,255,0.7)' }}>{locale === 'en' ? 'Search' : 'ค้นหาที่พัก'}</Link>
            {' / '}
            <span style={{ color: '#fff' }}>{name}</span>
          </nav>
          <p style={{ margin: '0 0 8px', color: 'rgba(255,255,255,0.75)', fontSize: 14 }}>{kind}{view.district ? ` · ${view.district}` : ''}</p>
          <h1 style={{ margin: '0 0 12px', color: '#fff', fontSize: 'clamp(26px, 4vw, 40px)', fontWeight: 600, lineHeight: 1.25 }}>
            {locale === 'en' ? `${name} ${t.forRent}` : `${kind} ${name} ${t.forRent}`}
          </h1>
          <p style={{ margin: 0, color: 'rgba(255,255,255,0.88)', fontSize: 16, maxWidth: 640, lineHeight: 1.6 }}>
            {t.intro(name, view.district || '', view.count)}
          </p>
          <p style={{ margin: '16px 0 0', color: '#fff', fontSize: 15 }}>
            {t.units(view.count)}{price ? ` · ${t.from(price)}` : ''}
          </p>
        </div>
      </div>

      <div style={{ maxWidth: WRAP, margin: '0 auto', padding: '32px 24px 72px', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 320px', gap: 32 }} className="sm-project">
        <div>
          {view.units.length === 0 && <p style={{ color: C.muted }}>{t.empty}</p>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {view.units.map(u => {
              const title = locale === 'en' && u.titleEn ? u.titleEn : u.titleTh
              const bits = [
                u.bedrooms != null ? t.bed(u.bedrooms) : '',
                u.floor ? t.floor(u.floor) : '',
                u.areaSqm ? t.size(String(u.areaSqm)) : '',
              ].filter(Boolean)
              return (
                <Link key={u.slug} href={`/property/${u.slug}`} style={{ display: 'flex', gap: 16, background: C.white, border: `1px solid ${C.line}`, borderRadius: RADIUS, overflow: 'hidden', color: C.ink, textDecoration: 'none' }}>
                  <div style={{ width: 160, minHeight: 120, background: C.line, flexShrink: 0 }}>
                    {u.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={u.image} alt={title} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    )}
                  </div>
                  <div style={{ padding: '14px 14px 14px 0', flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 16, lineHeight: 1.4 }}>{title}</div>
                    {bits.length > 0 && <div style={{ color: C.muted, fontSize: 13, marginTop: 6 }}>{bits.join(' · ')}</div>}
                    <div style={{ color: C.amber, fontWeight: 600, marginTop: 8 }}>
                      {u.priceFrom ? `฿${u.priceFrom.toLocaleString('en-US')}` : t.ask}
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        </div>
        <aside>
          <div style={{ background: C.white, border: `1px solid ${C.line}`, borderRadius: RADIUS, padding: 18 }}>
            <div style={{ fontWeight: 600, color: C.green, marginBottom: 8 }}>{name}</div>
            <div style={{ color: C.muted, fontSize: 14, lineHeight: 1.6 }}>
              {[kind, view.district, t.units(view.count)].filter(Boolean).join(' · ')}
            </div>
            {pin && (
              <>
                <a href={`https://www.google.com/maps/search/?api=1&query=${view.lat},${view.lng}`} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: 12, color: C.teal, fontSize: 14 }}>{t.map} →</a>
                <iframe
                  title={name}
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${(view.lng! - 0.01).toFixed(5)},${(view.lat! - 0.008).toFixed(5)},${(view.lng! + 0.01).toFixed(5)},${(view.lat! + 0.008).toFixed(5)}&layer=mapnik&marker=${view.lat},${view.lng}`}
                  style={{ width: '100%', height: 180, border: 0, borderRadius: RADIUS, marginTop: 12 }}
                />
              </>
            )}
          </div>
        </aside>
      </div>
      <style>{`@media (max-width: 800px) { .sm-project { grid-template-columns: 1fr !important; } }`}</style>
    </div>
  )
}
