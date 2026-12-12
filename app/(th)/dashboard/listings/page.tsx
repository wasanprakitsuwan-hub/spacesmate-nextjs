'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { ADMIN_PACKAGES, computeExpiry } from '@/lib/packages'
import {
  ListingFormFields as SharedListingFormFields,
  prepareSubmitData,
  type FormState as ListingFormState,
  type CondoRentalDetail,
  type RentalCharges,
  type RateType,
  type ApartmentUnitRow,
} from '@/components/listing/SharedListingForm'
import { slugify } from '@/lib/slug'
import { createBrowserClient } from '@/lib/supabase'
import { C, RADIUS } from '@/lib/ui'

import RichEditor from '@/components/RichEditor'

// ── Types ────────────────────────────────────────────────────────────────────
interface RoomTypeRow {
  id: string
  room_type: string
  price_from: string
  price_to: string
}

// Apartment — one row per unit type

// Condo / House — single-unit rental detail

// Apartment — charges & deposit detail

interface DbListing {
  id: string
  /** Free-listing duplicate check (lib/free-listing-duplicates). */
  free_review?: 'pending' | 'approved' | 'rejected' | null
  free_review_reason?: 'photos' | 'room' | null
  free_review_match?: string | null
  slug: string
  title_th: string
  title_en: string | null
  description_th: string | null
  property_type: string
  status: string
  price_from: number
  price_to: number | null
  room_types: any[] | null
  area_sqm: number | null
  bedrooms: number
  bathrooms: number
  floor: number | null
  address_th: string | null
  district: string | null
  sub_district: string | null
  province: string | null
  postcode: string | null
  lat: number | null
  lng: number | null
  amenities: string[]
  rental_term: string | null
  package_type: string | null
  expires_at: string | null
  listing_status: string
  verified: boolean
  created_at: string
  images: string[] | null
  video_url: string | null
  contact_email?: string | null
  landlord_id?: string | null
  /** Last 30 days, added by GET /api/dashboard/listings; null when stats failed to load. */
  views_30d?: number | null
  contacts_30d?: number | null
}

// ── Constants ────────────────────────────────────────────────────────────────
const TYPE_LABELS: Record<string, string> = {
  condo: 'คอนโด', apartment: 'อพาร์ทเม้นท์', house: 'บ้าน',
  office: 'ออฟฟิศ', coworking: 'Co-space',
  Condo: 'คอนโด', Apartment: 'อพาร์ทเม้นท์', House: 'บ้าน',
  Office: 'ออฟฟิศ', 'Co-Working': 'Co-space',
}
const TYPE_COLORS: Record<string, { bg: string; color: string }> = {
  condo:      { bg: '#e0f2f9', color: '#0284c7' },
  apartment:  { bg: '#e8f5f0', color: '#048c73' },
  house:      { bg: '#f3e8ff', color: '#9333ea' },
  office:     { bg: '#fef9c3', color: '#a16207' },
  coworking:  { bg: '#fee2e2', color: '#b91c1c' },
  Condo:      { bg: '#e0f2f9', color: '#0284c7' },
  Apartment:  { bg: '#e8f5f0', color: '#048c73' },
  'Co-Working': { bg: '#fee2e2', color: '#b91c1c' },
}


// ── List styles (round 7 redesign: every action is a text button) ────────────
type ListingState = 'active' | 'hidden' | 'soon' | 'expired'
type StateFilter = '' | ListingState
const PAGE_SIZE = 20
const DANGER = '#b42318'

/** One state per row for the chip and the filter pills. "soon" = live and expiring within 7 days. */
function listingState(p: DbListing, now: number): ListingState {
  const exp = p.expires_at ? new Date(p.expires_at).getTime() : null
  if (p.listing_status === 'expired' || (exp !== null && exp < now)) return 'expired'
  if (p.listing_status !== 'active') return 'hidden'
  if (exp !== null && exp - now < 7 * 86400000) return 'soon'
  return 'active'
}
const STATE_FILTERS: { value: StateFilter; label: string }[] = [
  { value: '', label: 'ทั้งหมด' },
  { value: 'active', label: 'เผยแพร่' },
  { value: 'hidden', label: 'ซ่อนอยู่' },
  { value: 'soon', label: 'ใกล้หมดอายุ' },
  { value: 'expired', label: 'หมดอายุ' },
]
const CHIP: Record<'ok' | 'warn' | 'mute' | 'bad', { bg: string; color: string }> = {
  ok:   { bg: '#e6f2ec', color: C.green },
  warn: { bg: C.amberTint, color: C.amber },
  mute: { bg: '#f0eee8', color: C.muted },
  bad:  { bg: '#fbe9e7', color: DANGER },
}
function Chip({ kind, children }: { kind: keyof typeof CHIP; children: React.ReactNode }) {
  return <span style={{ background: CHIP[kind].bg, color: CHIP[kind].color, fontSize: 12, padding: '2px 10px', borderRadius: 999, whiteSpace: 'nowrap' }}>{children}</span>
}
function StateChip({ state, draft }: { state: ListingState; draft?: boolean }) {
  if (state === 'expired') return <Chip kind="bad">หมดอายุ</Chip>
  if (state === 'hidden') return <Chip kind="mute">{draft ? 'ฉบับร่าง' : 'ซ่อนอยู่'}</Chip>
  if (state === 'soon') return <Chip kind="warn">ใกล้หมดอายุ</Chip>
  return <Chip kind="ok">เผยแพร่</Chip>
}
function pillStyle(on: boolean): React.CSSProperties {
  return {
    padding: '6px 14px', borderRadius: 999, border: `1px solid ${on ? C.green : C.border}`, cursor: 'pointer',
    fontSize: 13, fontFamily: 'inherit', background: on ? C.green : C.white, color: on ? C.white : C.ink,
  }
}
const FIELD: React.CSSProperties = {
  padding: '7px 12px', border: `1px solid ${C.border}`, borderRadius: RADIUS, fontSize: 13,
  fontFamily: 'inherit', background: C.white, color: C.ink, outline: 'none', boxSizing: 'border-box',
}
const ROW_GRID: React.CSSProperties = {
  display: 'grid', gap: 16,
  gridTemplateColumns: '64px minmax(0, 1fr) 120px 110px 90px 70px 96px 260px',
}
const LINK: React.CSSProperties = { fontSize: 13, color: C.teal, textDecoration: 'none', whiteSpace: 'nowrap' }
const LINK_BTN: React.CSSProperties = { ...LINK, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit' }
const SMALL_BTN: React.CSSProperties = {
  background: C.white, color: C.ink, border: `1px solid ${C.border}`, padding: '4px 12px', borderRadius: RADIUS,
  fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
}
const PRIMARY_SMALL: React.CSSProperties = { ...SMALL_BTN, background: C.teal, color: C.white, borderColor: C.teal }
const CARD: React.CSSProperties = { background: C.white, border: `1px solid ${C.line}`, borderRadius: RADIUS }

// ── Slug helpers ──────────────────────────────────────────────────────────────
function slugifyText(text: string): string {
  // Thai is preserved — see lib/slug.ts for why.
  return slugify(text, 55)
}

function buildAutoSlug(titleEn: string, titleTh: string, propertyType: string): string {
  const shortId = Math.random().toString(36).slice(2, 7)
  const base = slugifyText(titleEn || titleTh || 'listing') || 'listing'
  if (['condo', 'house'].includes(propertyType)) {
    // nested: building-name/type-shortid  → e.g. lumpini-place-suanplu/condo-ab3xy
    const typePart = propertyType === 'condo' ? 'condo' : 'house'
    return `${base}/${typePart}-${shortId}`
  }
  // flat: title-shortid  → e.g. the-room-apartment-ab3xy
  return `${base}-${shortId}`
}
const RENTAL_TERM_OPTIONS = [
  { value: 'daily',     label: 'รายวัน' },
  { value: '1_month',   label: '1 เดือน' },
  { value: '3_months',  label: '3 เดือน' },
  { value: '6_months',  label: '6 เดือน' },
  { value: '12_months', label: '12 เดือน' },
]
const RENTAL_TERM_LABEL: Record<string, string> = {
  daily: '/วัน', '1_month': '/เดือน',
  '3_months': '/3 เดือน', '6_months': '/6 เดือน', '12_months': '/12 เดือน',
}

// ── Room type options per property type ───────────────────────────────────────
// ── Shared form styles ────────────────────────────────────────────────────────
const SINP: React.CSSProperties = {
  width: '100%', padding: '13px 16px', borderRadius: 10,
  border: '1px solid #eef0ef', fontSize: 16, outline: 'none',
  boxSizing: 'border-box' as const, background: '#fff',
}
const SLBL: React.CSSProperties = {
  fontSize: 14, fontWeight: 600, color: '#334155', marginBottom: 8, display: 'block',
}

const BLANK_CONDO_RENTAL: CondoRentalDetail = {
  unit_number: '', floor: '', facing: '', size_sqm: '',
  property_name: '', property_name_id: '', price_12mo: '', price_6mo: '', price_3mo: '', price_1mo: '',
}
const BLANK_CHARGES: RentalCharges = {
  water_type: 'ask', water_fixed: '', water_min_rate: '',
  electricity_type: 'ask', electricity_fixed: '', electricity_min_rate: '',
  security_deposit: '2', advance_deposit: '1', key_deposit: '',
  other_charges: [], other_charges_fees: {},
}

const BLANK_FORM: ListingFormState = {
  title_th: '', title_en: '', slug: '',
  property_type: 'condo', rental_term: '1_month', package_type: 'admin',
  price_from: '', price_to: '',
  room_types: [],
  apartment_units: [],
  condo_rental: { ...BLANK_CONDO_RENTAL },
  rental_charges: { ...BLANK_CHARGES },
  bedrooms: '1', bathrooms: '1', floor: '', area_sqm: '',
  address_th: '', district: '', sub_district: '',
  province: 'กรุงเทพมหานคร', postcode: '',
  lat: '', lng: '',
  description_th: '', description_en: '', amenities: [],
  images: [], video_url: '',
  contact_name: '', contact_phone: '', contact_line: '', contact_email: '',
}

// ── Small helpers ─────────────────────────────────────────────────────────────
function TypeChip({ type }: { type: string }) {
  const tc = TYPE_COLORS[type] ?? { bg: '#f4f6f5', color: '#64748b' }
  return (
    <span style={{ fontSize: 11.5, fontWeight: 600, padding: '4px 10px', borderRadius: 20, background: tc.bg, color: tc.color, whiteSpace: 'nowrap' }}>
      {TYPE_LABELS[type] ?? type}
    </span>
  )
}

// ── Responsive width hook ─────────────────────────────────────────────────────
function useWindowWidth() {
  const [w, setW] = useState(typeof window !== 'undefined' ? window.innerWidth : 1280)
  useEffect(() => {
    const h = () => setW(window.innerWidth)
    window.addEventListener('resize', h)
    return () => window.removeEventListener('resize', h)
  }, [])
  return w
}

// ── Room Type Pricing Grid ────────────────────────────────────────────────────
// isDaily=true → single price column (/วัน)
// isDaily=false → two price columns (ต่ำสุด / สูงสุด)
function RoomTypePricingGrid({ rows, onChange, termLabel, isDaily, roomTypeOptions }: {
  rows: RoomTypeRow[]
  onChange: (rows: RoomTypeRow[]) => void
  termLabel: string
  isDaily: boolean
  roomTypeOptions: string[]
}) {
  function addRow() {
    onChange([...rows, { id: `rt-${Date.now()}`, room_type: roomTypeOptions[0] ?? 'Studio', price_from: '', price_to: '' }])
  }
  function removeRow(id: string) { onChange(rows.filter(r => r.id !== id)) }
  function updateRow(id: string, field: keyof RoomTypeRow, val: string) {
    onChange(rows.map(r => r.id === id ? { ...r, [field]: val } : r))
  }

  const colTemplate = isDaily ? '1.8fr 1fr 28px' : '1.5fr 1fr 1fr 28px'

  return (
    <div>
      {rows.length > 0 && (
        <div style={{ marginBottom: 8 }}>
          {/* Header */}
          <div style={{ display: 'grid', gridTemplateColumns: colTemplate, gap: 6, marginBottom: 5, paddingLeft: 2 }}>
            {(isDaily
              ? [`ประเภท`, `ราคา${termLabel}`, '']
              : [`ประเภท`, `ต่ำสุด${termLabel}`, `สูงสุด${termLabel}`, '']
            ).map(h => <div key={h} style={{ fontSize: 11, fontWeight: 600, color: '#94a3b8' }}>{h}</div>)}
          </div>
          {/* Rows */}
          {rows.map(row => (
            <div key={row.id} style={{ display: 'grid', gridTemplateColumns: colTemplate, gap: 6, marginBottom: 6, alignItems: 'center' }}>
              <select value={row.room_type} onChange={e => updateRow(row.id, 'room_type', e.target.value)} style={{ ...SINP, padding: '7px 10px' }}>
                {roomTypeOptions.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
              <input type="number" value={row.price_from} onChange={e => updateRow(row.id, 'price_from', e.target.value)} placeholder={isDaily ? '1200' : '14000'} style={{ ...SINP, padding: '7px 10px' }} />
              {!isDaily && (
                <input type="number" value={row.price_to} onChange={e => updateRow(row.id, 'price_to', e.target.value)} placeholder="16000" style={{ ...SINP, padding: '7px 10px' }} />
              )}
              <button type="button" onClick={() => removeRow(row.id)} style={{ height: 28, padding: '0 10px', borderRadius: 6, border: '1px solid #fca5a5', background: '#fff', color: '#b91c1c', cursor: 'pointer', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>ลบ</button>
            </div>
          ))}
        </div>
      )}
      <button type="button" onClick={addRow} style={{ padding: '7px 14px', borderRadius: 9, border: '1.5px dashed #048c73', background: '#f0fbf8', color: '#048c73', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
        + เพิ่มประเภท
      </button>
    </div>
  )
}

// ── Apartment Unit Grid ───────────────────────────────────────────────────────
// Multi-row table: unit type | size (sqm) | price/month | short-term availability
// ── Map Picker (Leaflet with draggable pin + geocoding search) ─────────────────
function MapPicker({ lat, lng, onLatLng }: {
  lat: string
  lng: string
  onLatLng: (lat: string, lng: string) => void
}) {
  const [urlInput,   setUrlInput]   = useState('')
  const [urlParsing, setUrlParsing] = useState(false)
  const [urlError,   setUrlError]   = useState('')
  const [searchVal, setSearchVal] = useState('')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<Array<{ lat: string; lon: string; display_name: string }>>([])
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapObjRef = useRef<any>(null)
  const markerRef = useRef<any>(null)
  const onLatLngRef = useRef(onLatLng)
  onLatLngRef.current = onLatLng   // always-fresh callback ref
  const isMob = useWindowWidth() < 768

  const defaultLat = lat ? parseFloat(lat) : 13.7563
  const defaultLng = lng ? parseFloat(lng) : 100.5018

  function initLeaflet(L: any) {
    if (mapObjRef.current || !mapContainerRef.current) return

    const map = L.map(mapContainerRef.current, { zoomControl: true }).setView(
      [defaultLat, defaultLng],
      lat ? 15 : 12
    )
    mapObjRef.current = map

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map)

    // SpacesMate-branded pin icon
    const icon = L.divIcon({
      html: `<div style="
        width:28px;height:28px;
        background:#02402e;
        border:3px solid #fff;
        border-radius:50% 50% 50% 0;
        transform:rotate(-45deg);
        box-shadow:0 3px 10px rgba(2,64,46,.45);
        position:relative;
      "><div style="
        position:absolute;inset:3px;
        background:#d97f11;
        border-radius:50%;
        transform:rotate(45deg);
      "></div></div>`,
      className: '',
      iconSize: [28, 28],
      iconAnchor: [14, 28],
    })

    const marker = L.marker([defaultLat, defaultLng], { draggable: true, icon }).addTo(map)
    markerRef.current = marker

    marker.bindPopup('<b style="color:#02402e;font-size:12px">ตำแหน่งอสังหาฯ</b><br><small style="color:#64748b">ลากหมุดหรือคลิกบนแผนที่เพื่อปรับตำแหน่ง</small>').openPopup()

    marker.on('dragend', () => {
      const pos = markerRef.current.getLatLng()
      onLatLngRef.current(pos.lat.toFixed(6), pos.lng.toFixed(6))
    })

    map.on('click', (e: any) => {
      markerRef.current.setLatLng(e.latlng)
      onLatLngRef.current(e.latlng.lat.toFixed(6), e.latlng.lng.toFixed(6))
    })
  }

  // Load Leaflet CSS + JS from CDN (client only)
  useEffect(() => {
    if ((window as any).L) {
      initLeaflet((window as any).L)
      return
    }
    if (!document.getElementById('leaflet-css')) {
      const css = document.createElement('link')
      css.id = 'leaflet-css'
      css.rel = 'stylesheet'
      css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
      document.head.appendChild(css)
    }
    const script = document.createElement('script')
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
    script.onload = () => initLeaflet((window as any).L)
    document.head.appendChild(script)

    return () => {
      if (mapObjRef.current) {
        mapObjRef.current.remove()
        mapObjRef.current = null
      }
    }
  }, [])

  // Move marker when lat/lng change externally (e.g., from geocoder)
  useEffect(() => {
    if (!mapObjRef.current || !markerRef.current) return
    const la = parseFloat(lat), ln = parseFloat(lng)
    if (isNaN(la) || isNaN(ln)) return
    markerRef.current.setLatLng([la, ln])
    mapObjRef.current.setView([la, ln], 15)
  }, [lat, lng])

  async function doSearch() {
    if (!searchVal.trim()) return
    setSearching(true); setResults([])
    try {
      const r = await fetch(`/api/geocode?q=${encodeURIComponent(searchVal)}`)
      const d = await r.json()
      setResults(d.results ?? [])
    } catch {}
    setSearching(false)
  }

  function selectResult(r: { lat: string; lon: string; display_name: string }) {
    onLatLng(r.lat, r.lon)
    setSearchVal(r.display_name.split(',')[0].trim())
    setResults([])
  }

  // ── Google Maps URL parser ──────────────────────────────────────────────────
  function parseGoogleMapsUrl(url: string): { lat: string; lng: string } | null {
    // /@lat,lng or /@lat,lng,zoom  (most common share format)
    const atMatch = url.match(/@(-?\d+\.?\d*),(-?\d+\.?\d*)/)
    if (atMatch) return { lat: atMatch[1], lng: atMatch[2] }
    // ?q=lat,lng or &q=lat,lng
    const qMatch = url.match(/[?&]q=(-?\d+\.?\d*),(-?\d+\.?\d*)/)
    if (qMatch) return { lat: qMatch[1], lng: qMatch[2] }
    // !3d lat !4d lng  (embed / place URL format)
    const embedMatch = url.match(/!3d(-?\d+\.?\d*).*?!4d(-?\d+\.?\d*)/)
    if (embedMatch) return { lat: embedMatch[1], lng: embedMatch[2] }
    return null
  }

  async function handleGoogleMapsUrl(raw: string) {
    const trimmed = raw.trim()
    if (!trimmed) return
    setUrlError('')

    // Try parsing directly first (long URLs always work this way)
    const direct = parseGoogleMapsUrl(trimmed)
    if (direct) {
      onLatLng(direct.lat, direct.lng)
      return
    }

    // Short URL — resolve via server then parse
    if (trimmed.includes('maps.app.goo.gl') || trimmed.includes('goo.gl')) {
      setUrlParsing(true)
      try {
        const r = await fetch(`/api/resolve-url?url=${encodeURIComponent(trimmed)}`)
        const d = await r.json()
        if (d.resolved) {
          const parsed = parseGoogleMapsUrl(d.resolved)
          if (parsed) { onLatLng(parsed.lat, parsed.lng); return }
        }
        setUrlError('ไม่สามารถอ่านพิกัดจากลิงก์นี้ได้')
      } catch { setUrlError('ไม่สามารถ resolve ลิงก์สั้นได้') }
      finally { setUrlParsing(false) }
      return
    }

    setUrlError('ลิงก์ไม่ถูกต้อง — ลองใช้ Google Maps แชร์ตำแหน่งแล้ววางที่นี่')
  }

  return (
    <div>
      {/* ── Google Maps URL paste (primary method) ── */}
      <div style={{ marginBottom: 10 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <span style={{
              position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)',
              fontSize: 15, color: urlError ? '#dc2626' : '#048c73', pointerEvents: 'none',
            }}><span className="msym" style={{ fontVariationSettings: "'wght' 300, 'FILL' 0" }}>link</span></span>
            <input
              value={urlInput}
              onChange={e => { setUrlInput(e.target.value); setUrlError('') }}
              onPaste={e => {
                const pasted = e.clipboardData.getData('text')
                if (pasted.includes('google.com/maps') || pasted.includes('maps.app.goo.gl') || pasted.includes('goo.gl')) {
                  e.preventDefault()
                  setUrlInput(pasted)
                  handleGoogleMapsUrl(pasted)
                }
              }}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleGoogleMapsUrl(urlInput) } }}
              placeholder="วางลิงก์ Google Maps ที่นี่... (วิธีแนะนำ)"
              style={{
                ...SINP, paddingLeft: 32, flex: 1,
                background: urlError ? '#fff5f5' : '#f0fbf8',
                border: `1.5px solid ${urlError ? '#fca5a5' : '#b2d8c9'}`,
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => handleGoogleMapsUrl(urlInput)}
            disabled={urlParsing || !urlInput.trim()}
            style={{
              padding: '9px 14px', borderRadius: 10, border: 'none',
              background: '#048c73', color: '#fff', fontWeight: 600, fontSize: 13,
              cursor: urlParsing || !urlInput.trim() ? 'not-allowed' : 'pointer',
              opacity: urlParsing || !urlInput.trim() ? 0.6 : 1,
              whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 5,
            }}
          >
            {urlParsing
              ? <span style={{ width: 13, height: 13, border: '2px solid rgba(255,255,255,.3)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin .7s linear infinite', display: 'inline-block' }} />
              : <>ดึงพิกัด</>
            }
          </button>
        </div>
        {urlError
          ? <p style={{ margin: '4px 0 0', fontSize: 11.5, color: '#dc2626' }}>{urlError}</p>
          : <p style={{ margin: '4px 0 0', fontSize: 11, color: '#94a3b8' }}>วางลิงก์จาก Google Maps แล้วพิกัดจะดึงอัตโนมัติ • หรือค้นหาด้านล่าง / คลิกบนแผนที่</p>
        }
      </div>

      {/* ── Search box ── */}
      <div style={{ position: 'relative', marginBottom: 10 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            value={searchVal}
            onChange={e => setSearchVal(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); doSearch() } }}
            placeholder="ค้นหาชื่อโครงการ / ที่อยู่ใกล้เคียง แล้วกด Enter"
            style={{ ...SINP, flex: 1 }}
          />
          <button
            type="button"
            onClick={doSearch}
            disabled={searching}
            style={{ padding: '9px 14px', borderRadius: 10, border: 'none', background: '#02402e', color: '#fff', fontWeight: 600, fontSize: 13, cursor: searching ? 'not-allowed' : 'pointer', opacity: searching ? 0.7 : 1, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 5 }}
          >
            {searching
              ? <><span style={{ width: 13, height: 13, border: '2px solid rgba(255,255,255,.3)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin .7s linear infinite', display: 'inline-block' }} />ค้นหา</>
              : <>ค้นหา</>
            }
          </button>
        </div>
        {results.length > 0 && (
          <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 9999, background: '#fff', border: '1px solid #eef0ef', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.12)', overflow: 'hidden', marginTop: 4 }}>
            {results.map((r, i) => (
              <button key={i} type="button" onClick={() => selectResult(r)}
                style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 14px', border: 'none', background: 'none', cursor: 'pointer', fontSize: 12.5, color: '#334155', borderBottom: i < results.length - 1 ? '1px solid #f1f5f4' : 'none' }}>
                {r.display_name.length > 85 ? r.display_name.slice(0, 85) + '…' : r.display_name}
              </button>
            ))}
            <button type="button" onClick={() => setResults([])} style={{ display: 'block', width: '100%', textAlign: 'center', padding: '6px', border: 'none', background: '#f8fafc', cursor: 'pointer', fontSize: 12, color: '#94a3b8' }}>ปิด</button>
          </div>
        )}
      </div>

      {/* ── Leaflet map ── */}
      <div
        ref={mapContainerRef}
        style={{ height: 280, borderRadius: 12, overflow: 'hidden', border: '1px solid #eef0ef', background: '#f0f4f2' }}
      />

      {/* ── Coordinates status ── */}
      {lat && lng ? (
        <div style={{ marginTop: 8, padding: '7px 12px', background: '#f0fbf8', borderRadius: 8, fontSize: 12, color: '#048c73', fontWeight: 500, display: 'flex', gap: 12, alignItems: 'center' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span className="msym" style={{ fontSize: 16, fontVariationSettings: "'wght' 400, 'FILL' 1", color: '#048c73' }}>check_circle</span>{parseFloat(lat).toFixed(5)}, {parseFloat(lng).toFixed(5)}</span>
          <span style={{ color: '#94a3b8', fontWeight: 400 }}>ลากหมุดหรือคลิกบนแผนที่เพื่อปรับ</span>
        </div>
      ) : (
        <p style={{ fontSize: 11.5, color: '#94a3b8', margin: '7px 0 0' }}>
          คลิกบนแผนที่ ลากหมุด หรือค้นหาชื่อสถานที่ด้านบน
        </p>
      )}

      {/* ── Manual lat / lng inputs (small override) ── */}
      <div style={{ display: 'grid', gridTemplateColumns: isMob ? '1fr' : '1fr 1fr', gap: 10, marginTop: 10 }}>
        <div>
          <label style={{ ...SLBL, fontSize: 11.5, color: '#94a3b8' }}>Lat (ละติจูด)</label>
          <input value={lat} onChange={e => onLatLng(e.target.value, lng)} placeholder="13.756300" style={{ ...SINP, fontSize: 12.5, padding: '7px 10px' }} />
        </div>
        <div>
          <label style={{ ...SLBL, fontSize: 11.5, color: '#94a3b8' }}>Lng (ลองจิจูด)</label>
          <input value={lng} onChange={e => onLatLng(lat, e.target.value)} placeholder="100.501800" style={{ ...SINP, fontSize: 12.5, padding: '7px 10px' }} />
        </div>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}

// ── Thailand Cascading Address Select ────────────────────────────────────────
type AddrItem = { id: number; name: string; zip?: string }

function ThaiAddressSelect({ form, onChange }: {
  form: Pick<ListingFormState, 'address_th' | 'district' | 'sub_district' | 'province' | 'postcode'>
  onChange: (k: string, v: string) => void
}) {
  const [provinces, setProvinces] = useState<AddrItem[]>([])
  const [amphures,  setAmphures]  = useState<AddrItem[]>([])
  const [tambons,   setTambons]   = useState<AddrItem[]>([])
  const [provId, setProvId] = useState<number | null>(null)
  const [amphId, setAmphId] = useState<number | null>(null)
  const [loadA, setLoadA]   = useState(false)
  const [loadT, setLoadT]   = useState(false)
  const isMob = useWindowWidth() < 768

  // Load province list once on mount
  useEffect(() => {
    fetch('/api/thailand-address?level=provinces')
      .then(r => r.json())
      .then((d: AddrItem[]) => { if (Array.isArray(d)) setProvinces(d) })
      .catch(() => {})
  }, [])

  // Pre-populate province → districts when editing an existing listing
  useEffect(() => {
    if (!provinces.length || !form.province || provId !== null) return
    const p = provinces.find(p => p.name === form.province)
    if (!p) return
    setProvId(p.id)
    setLoadA(true)
    fetch(`/api/thailand-address?level=amphures&parent=${p.id}`)
      .then(r => r.json())
      .then((d: AddrItem[]) => { if (Array.isArray(d)) setAmphures(d); setLoadA(false) })
      .catch(() => setLoadA(false))
  }, [provinces, form.province, provId])

  // Pre-populate district → sub-districts when editing an existing listing
  useEffect(() => {
    if (!amphures.length || !form.district || amphId !== null) return
    const a = amphures.find(a => a.name === form.district)
    if (!a) return
    setAmphId(a.id)
    setLoadT(true)
    fetch(`/api/thailand-address?level=tambons&parent=${a.id}`)
      .then(r => r.json())
      .then((d: AddrItem[]) => { if (Array.isArray(d)) setTambons(d); setLoadT(false) })
      .catch(() => setLoadT(false))
  }, [amphures, form.district, amphId])

  function selectProvince(id: number) {
    const p = provinces.find(p => p.id === id)
    if (!p) return
    onChange('province', p.name)
    onChange('district', '')
    onChange('sub_district', '')
    onChange('postcode', '')
    setProvId(id); setAmphId(null); setAmphures([]); setTambons([])
    setLoadA(true)
    fetch(`/api/thailand-address?level=amphures&parent=${id}`)
      .then(r => r.json())
      .then((d: AddrItem[]) => { if (Array.isArray(d)) setAmphures(d); setLoadA(false) })
      .catch(() => setLoadA(false))
  }

  function selectAmphure(id: number) {
    const a = amphures.find(a => a.id === id)
    if (!a) return
    onChange('district', a.name)
    onChange('sub_district', '')
    onChange('postcode', '')
    setAmphId(id); setTambons([])
    setLoadT(true)
    fetch(`/api/thailand-address?level=tambons&parent=${id}`)
      .then(r => r.json())
      .then((d: AddrItem[]) => { if (Array.isArray(d)) setTambons(d); setLoadT(false) })
      .catch(() => setLoadT(false))
  }

  function selectTambon(name: string) {
    const t = tambons.find(t => t.name === name)
    if (!t) return
    onChange('sub_district', t.name)
    onChange('postcode', t.zip ?? '')
  }

  function selStyle(disabled: boolean): React.CSSProperties {
    return { ...SINP, background: disabled ? '#f8fafc' : '#fff', color: disabled ? '#94a3b8' : '#334155', cursor: disabled ? 'not-allowed' : 'pointer' }
  }

  return (
    <div>
      {/* Address line */}
      <div style={{ marginBottom: 12 }}>
        <label style={SLBL}>ที่อยู่ (ชื่ออาคาร / ถนน / เลขที่)</label>
        <input value={form.address_th} onChange={e => onChange('address_th', e.target.value)} placeholder="เช่น Metro Luxe Rama 4  ถนนพระราม 4" style={SINP} />
      </div>

      {/* Province */}
      <div style={{ marginBottom: 12 }}>
        <label style={SLBL}>จังหวัด *</label>
        <select
          value={provId ?? ''}
          onChange={e => { const id = parseInt(e.target.value as string); if (!isNaN(id)) selectProvince(id) }}
          style={{ ...SINP, cursor: 'pointer' }}
        >
          <option value="">{provinces.length === 0 ? 'กำลังโหลด…' : 'เลือกจังหวัด'}</option>
          {provinces.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      {/* District + Sub-district */}
      <div style={{ display: 'grid', gridTemplateColumns: isMob ? '1fr' : '1fr 1fr', gap: 12, marginBottom: 12 }}>
        <div>
          <label style={SLBL}>
            เขต / อำเภอ
            {loadA && <span className="msym" style={{ fontSize: 13, color: '#94a3b8', marginLeft: 4, display: 'inline-block', animation: 'spin .8s linear infinite' }}>sync</span>}
          </label>
          <select
            value={amphId ?? ''}
            onChange={e => { const id = parseInt(e.target.value as string); if (!isNaN(id)) selectAmphure(id) }}
            disabled={!provId || loadA}
            style={selStyle(!provId || loadA)}
          >
            <option value="">{!provId ? 'เลือกจังหวัดก่อน' : loadA ? 'กำลังโหลด…' : 'เลือกเขต / อำเภอ'}</option>
            {amphures.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <div>
          <label style={SLBL}>
            แขวง / ตำบล
            {loadT && <span className="msym" style={{ fontSize: 13, color: '#94a3b8', marginLeft: 4, display: 'inline-block', animation: 'spin .8s linear infinite' }}>sync</span>}
          </label>
          <select
            value={form.sub_district || ''}
            onChange={e => selectTambon(e.target.value)}
            disabled={!amphId || loadT}
            style={selStyle(!amphId || loadT)}
          >
            <option value="">{!amphId ? 'เลือกเขต/อำเภอก่อน' : loadT ? 'กำลังโหลด…' : 'เลือกแขวง / ตำบล'}</option>
            {tambons.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}
          </select>
        </div>
      </div>

      {/* Postcode */}
      <div>
        <label style={SLBL}>รหัสไปรษณีย์</label>
        <input
          value={form.postcode}
          onChange={e => onChange('postcode', e.target.value)}
          placeholder="10110"
          style={{ ...SINP, width: 130 }}
        />
        {form.postcode && <span style={{ fontSize: 11.5, color: '#048c73', marginLeft: 8, fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 3 }}><span className="msym" style={{ fontSize: 14, fontVariationSettings: "'wght' 400, 'FILL' 1" }}>check_circle</span>{form.postcode}</span>}
      </div>
    </div>
  )
}

// ── Image Upload Zone ─────────────────────────────────────────────────────────
// ── Video Upload Zone ─────────────────────────────────────────────────────────
function VideoUploadZone({ videoUrl, onVideoChange, packageType }: { videoUrl: string; onVideoChange: (url: string) => void; packageType: string }) {
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const isPremium = packageType === 'premium'

  async function handleFile(file: File) {
    setUploading(true); setUploadError('')
    const { data: { session: vidSess } } = await createBrowserClient().auth.getSession()
    const fd = new FormData(); fd.append('file', file); fd.append('type', 'video')
    try {
      const r = await fetch('/api/dashboard/upload', { method: 'POST', headers: { Authorization: `Bearer ${vidSess?.access_token}` }, body: fd })
      const d = await r.json()
      if (d.url) onVideoChange(d.url)
      else setUploadError(d.error || 'อัปโหลดไม่สำเร็จ')
    } catch { setUploadError('เชื่อมต่อ API ไม่ได้') }
    setUploading(false)
  }

  if (!isPremium) {
    return (
      <div style={{ background: '#f8fafc', border: '1.5px dashed #eef0ef', borderRadius: 10, padding: '20px', textAlign: 'center' }}>
        <div style={{ marginBottom: 6 }}><span className="msym" style={{ fontSize: 28, color: '#94a3b8', fontVariationSettings: "'wght' 300, 'FILL' 0" }}>videocam</span></div>
        <p style={{ color: '#94a3b8', fontSize: 13, margin: 0, fontWeight: 500 }}>วิดีโอเฉพาะแพ็กเกจ Premium</p>
        <p style={{ color: '#c7d2d0', fontSize: 12, margin: '4px 0 0' }}>เปลี่ยนแพ็กเกจเป็น Premium ด้านบนเพื่อเพิ่มวิดีโอ</p>
      </div>
    )
  }

  return (
    <div>
      <input ref={fileRef} type="file" accept="video/mp4,video/quicktime,video/webm" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) handleFile(e.target.files[0]) }} />
      <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
        style={{ width: '100%', padding: '12px 0', borderRadius: 10, border: '1.5px dashed #048c73', background: '#f0fbf8', color: '#048c73', fontWeight: 600, fontSize: 13, cursor: uploading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 10 }}>
        {uploading ? <><span style={{ width: 14, height: 14, border: '2px solid #d1fae5', borderTopColor: '#048c73', borderRadius: '50%', animation: 'spin .7s linear infinite', display: 'inline-block' }} />กำลังอัปโหลด...</> : <> อัปโหลดวิดีโอ (MP4 · QuickTime · WebM  •  สูงสุด 50 MB)</>}
      </button>
      <div>
        <label style={{ ...SLBL, fontSize: 12 }}>หรือวางลิงก์วิดีโอ (YouTube / Vimeo)</label>
        <input value={videoUrl.startsWith('http') && !videoUrl.includes('supabase') ? videoUrl : ''} onChange={e => onVideoChange(e.target.value)} placeholder="https://youtube.com/watch?v=..." style={SINP} />
      </div>
      {uploadError && <p style={{ color: '#b91c1c', fontSize: 12, margin: '5px 0 0', display: 'flex', alignItems: 'center', gap: 4 }}><span className="msym" style={{ fontSize: 15, fontVariationSettings: "'wght' 400, 'FILL' 1" }}>warning</span>{uploadError}</p>}
      {videoUrl && (
        <div style={{ marginTop: 8, padding: '8px 12px', background: '#f0fbf8', borderRadius: 8, fontSize: 12, color: '#048c73', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, wordBreak: 'break-all', display: 'flex', alignItems: 'center', gap: 4 }}><span className="msym" style={{ fontSize: 15, fontVariationSettings: "'wght' 400, 'FILL' 1", color: '#048c73', flexShrink: 0 }}>check_circle</span>{videoUrl.length > 60 ? videoUrl.slice(0, 60) + '…' : videoUrl}</span>
          <button type="button" onClick={() => onVideoChange('')} style={{ color: '#b91c1c', background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, flexShrink: 0 }}>ลบ</button>
        </div>
      )}
    </div>
  )
}

// ── Condo / House Rental Detail ───────────────────────────────────────────────
// ── Condo name autocomplete — matches against SEO registry ───────────────────
// ── Rental Charges Section (Apartment only) ───────────────────────────────────
// ── Deposit section — for condo / house / office / coworking ─────────────────
// Shows only security deposit, advance deposit, and optional key deposit.
// (Apartment uses the full RentalChargesSection which also covers utilities.)
// ── Submit data serializer (shared between Create and Edit) ───────────────────
// ── Form Fields (all 9 sections) ──────────────────────────────────────────────
/** What came back from listing for an owner, shown before the drawer closes. */
type ForOwnerResult = {
  email: string
  created: boolean
  published: boolean
  expires_at: string | null
  blocked: string | null
  email_sent: boolean
  slug: string | null
}

const BLOCK_REASON: Record<string, string> = {
  phone_used: 'เบอร์โทรนี้เคยใช้สิทธิ์ลงฟรี 3 เดือนกับบัญชีอื่นแล้ว',
  no_free_slot: 'บัญชีนี้ใช้สิทธิ์ลงฟรีไปแล้ว หรือสมัครก่อนเริ่มโปรฟรี 3 เดือน',
  free_review: 'ประกาศรอตรวจสอบ',
  email_unverified: 'อีเมลยังไม่ยืนยัน',
}

function CreateDrawer({ onClose, onCreated, initialData, forOwner = false }: { onClose: () => void; onCreated: () => void; initialData?: Partial<ListingFormState>; forOwner?: boolean }) {
  const [saving, setSaving] = useState(false)
  const [error,  setError]  = useState('')
  const [form,   setForm]   = useState<ListingFormState>({ ...BLANK_FORM, ...initialData })
  // Listing for an owner (Founder, 1 Dec 2026): whose listing it is, and their consent.
  const [ownerEmail,   setOwnerEmail]   = useState('')
  const [ownerName,    setOwnerName]    = useState('')
  const [consent,      setConsent]      = useState(false)
  const [consentNote,  setConsentNote]  = useState('')
  const [result,       setResult]       = useState<ForOwnerResult | null>(null)

  function setF(k: string, v: any) {
    setForm(f => {
      const next = { ...f, [k]: v }
      // Auto-generate slug when title changes, only if slug still looks auto-generated
      // (i.e. user hasn't manually overridden it with something custom).
      // Thai has to count. The old ASCII-only test froze the slug on the first
      // Thai keystroke, which is how listings shipped as ศ/condo-7itdg and
      // ใ/house-2z3d2: one character, then the rest of the title never applied.
      // The edit drawer does not use this, so saving an existing listing
      // still leaves its slug alone.
      const isAutoSlug = !f.slug || /^[\u0E00-\u0E7Fa-z0-9-]+(\/[\u0E00-\u0E7Fa-z0-9-]+)?$/.test(f.slug)
      if ((k === 'title_en' || k === 'title_th' || k === 'property_type') && isAutoSlug) {
        const titleEn = k === 'title_en' ? v : f.title_en
        const titleTh = k === 'title_th' ? v : f.title_th
        const type    = k === 'property_type' ? v : f.property_type
        // Only regenerate if the base text changed (not on property_type flip alone when titles are blank)
        if (titleEn || titleTh) {
          next.slug = buildAutoSlug(titleEn, titleTh, type)
        }
      }
      return next
    })
  }
  function toggleAmenity(a: string) {
    setForm(f => ({ ...f, amenities: f.amenities.includes(a) ? f.amenities.filter(x => x !== a) : [...f.amenities, a] }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    // Validate by property type
    let validErr = ''
    if (!form.title_th.trim()) {
      validErr = 'กรุณากรอกชื่อประกาศ'
    } else if (['apartment', 'office', 'coworking'].includes(form.property_type)) {
      if (form.apartment_units.length === 0) validErr = 'กรุณาเพิ่มอย่างน้อย 1 ประเภท'
    } else if (['condo', 'house'].includes(form.property_type)) {
      if (!form.condo_rental.price_1mo && !form.condo_rental.price_12mo) validErr = 'กรุณากรอกราคาเช่า'
    } else {
      if (!form.price_from) validErr = 'กรุณากรอกราคาเริ่มต้น'
    }
    if (forOwner && !validErr) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(ownerEmail.trim())) validErr = 'กรุณากรอกอีเมลเจ้าของให้ถูกต้อง'
      else if (!consent) validErr = 'กรุณายืนยันว่าเจ้าของยินยอมให้ลงประกาศ'
    }
    if (validErr) { setError(validErr); return }

    setSaving(true); setError('')
    try {
      const supabase = createBrowserClient()
      const { data: { session } } = await supabase.auth.getSession()
      const extra = prepareSubmitData(form)
      if (forOwner) {
        const res = await fetch('/api/dashboard/listings/for-owner', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
          body: JSON.stringify({
            ...form,
            ...extra,
            slug: form.slug.trim() || '',
            bedrooms:  parseInt(form.bedrooms),
            bathrooms: parseInt(form.bathrooms),
            lat: form.lat ? parseFloat(form.lat) : null,
            lng: form.lng ? parseFloat(form.lng) : null,
            owner_email:   ownerEmail.trim(),
            owner_name:    ownerName.trim(),
            owner_consent: consent,
            consent_note:  consentNote.trim(),
          }),
        })
        const d = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(d.message || d.error || 'Failed')
        setResult({
          email: ownerEmail.trim().toLowerCase(),
          created: !!d.owner?.created,
          published: !!d.published,
          expires_at: d.expires_at ?? null,
          blocked: d.blocked ?? null,
          email_sent: !!d.email_sent,
          slug: d.listing?.slug ?? null,
        })
        onCreated()
        setSaving(false)
        return
      }
      const res = await fetch('/api/dashboard/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({
          ...form,
          ...extra,
          slug: form.slug.trim() || '',  // use client slug if set, server fallback if empty
          bedrooms:  parseInt(form.bedrooms),
          bathrooms: parseInt(form.bathrooms),
          lat: form.lat ? parseFloat(form.lat) : null,
          lng: form.lng ? parseFloat(form.lng) : null,
          expires_at: computeExpiry(form.package_type),
        }),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Failed')
      onCreated(); onClose()
    } catch (err: any) { setError(err.message || 'เกิดข้อผิดพลาด') }
    setSaving(false)
  }

  if (forOwner && result) {
    return <ForOwnerDone result={result} onClose={onClose} />
  }

  const ownerCard = forOwner ? (
    <div style={{ ...CARD, maxWidth: 900, padding: '20px 24px', marginBottom: 16, borderColor: '#f3dcb8', background: '#fffaf2' }}>
      <h2 style={{ fontSize: 16, fontWeight: 600, color: C.green, margin: '0 0 4px' }}>เจ้าของประกาศ</h2>
      <p style={{ fontSize: 13, color: C.muted, margin: '0 0 16px', lineHeight: 1.6 }}>
        ประกาศจะอยู่ในบัญชีของเจ้าของ ใช้สิทธิ์ลงฟรี 3 เดือนของบัญชีนั้น (ไม่ต้องรอตรวจสอบ)
        ถ้ายังไม่มีบัญชี ระบบจะเปิดให้ แล้วส่งอีเมลแจ้งว่าประกาศขึ้นแล้ว พร้อมลิงก์ตั้งรหัสผ่าน
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginBottom: 14 }}>
        <div>
          <label htmlFor="owner-email" style={SLBL}>อีเมลเจ้าของ *</label>
          <input id="owner-email" type="email" value={ownerEmail} onChange={e => { setOwnerEmail(e.target.value); setError('') }}
            placeholder="owner@example.com" style={SINP} autoComplete="off" />
        </div>
        <div>
          <label htmlFor="owner-name" style={SLBL}>ชื่อเจ้าของ</label>
          <input id="owner-name" value={ownerName} onChange={e => setOwnerName(e.target.value)}
            placeholder="ใช้ทักทายในอีเมล" style={SINP} />
        </div>
      </div>
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', fontSize: 14, color: C.ink, lineHeight: 1.55, marginBottom: 12 }}>
        <input type="checkbox" checked={consent} onChange={e => { setConsent(e.target.checked); setError('') }}
          style={{ width: 18, height: 18, accentColor: C.green, marginTop: 2, flexShrink: 0 }} />
        <span>เจ้าของยินยอมให้ SpacesMate ลงประกาศนี้ และส่งอีเมลถึงอีเมลข้างต้นแล้ว *</span>
      </label>
      <div>
        <label htmlFor="consent-note" style={SLBL}>ยินยอมทางไหน (ไม่บังคับ)</label>
        <input id="consent-note" value={consentNote} onChange={e => setConsentNote(e.target.value)}
          placeholder="เช่น LINE 1 ธ.ค., โทรคุยกับคุณสมชาย" style={SINP} maxLength={300} />
      </div>
    </div>
  ) : null

  return (
    <ListingDrawer
      title={forOwner ? 'ลงประกาศแทนเจ้าของ' : 'เพิ่มประกาศใหม่'}
      subtitle={forOwner ? 'ฟรี 3 เดือน ประกาศอยู่ในบัญชีเจ้าของ' : 'ประกาศจะเผยแพร่ทันทีบนเว็บไซต์'}
      form={form} setF={setF} toggleAmenity={toggleAmenity}
      onImagesChange={imgs => setForm(f => ({ ...f, images: imgs }))}
      onRoomTypesChange={rows => setForm(f => ({ ...f, room_types: rows }))}
      saving={saving} error={error} isAdmin={true}
      onClose={onClose} onSubmit={handleSubmit}
      submitLabel={forOwner ? 'ลงประกาศและส่งอีเมลถึงเจ้าของ' : 'เผยแพร่ประกาศ'}
      topSlot={ownerCard} hidePackage={forOwner}
    />
  )
}

function ForOwnerDone({ result, onClose }: { result: ForOwnerResult; onClose: () => void }) {
  const until = result.expires_at
    ? new Date(result.expires_at).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' })
    : ''
  const lines: string[] = [
    result.created ? `เปิดบัญชีใหม่ให้ ${result.email} แล้ว (ยังไม่มีรหัสผ่าน)` : `ใช้บัญชีเดิมของ ${result.email}`,
    result.published
      ? `ประกาศขึ้นเว็บแล้ว ฟรีถึง ${until}`
      : `บันทึกเป็นฉบับร่าง ยังไม่ขึ้นเว็บ: ${BLOCK_REASON[result.blocked ?? ''] ?? result.blocked ?? ''} ให้เลือกแพ็กเกจในหน้าแก้ไขประกาศถ้าต้องการให้ขึ้นเว็บ`,
    result.email_sent ? 'ส่งอีเมลถึงเจ้าของแล้ว' : 'ส่งอีเมลไม่สำเร็จ หรือปิดอีเมลนี้ไว้ในตั้งค่า แจ้งเจ้าของทาง LINE แทน',
  ]
  return (
    <div role="dialog" aria-label="ลงประกาศแทนเจ้าของแล้ว"
      style={{ position: 'fixed', inset: 0, zIndex: 210, background: 'rgba(15,23,42,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ ...CARD, background: C.white, maxWidth: 480, width: '100%', padding: '24px 26px' }}>
        <h2 style={{ fontSize: 19, fontWeight: 600, color: C.green, margin: '0 0 14px' }}>
          {result.published ? 'ลงประกาศแทนเจ้าของแล้ว' : 'บันทึกประกาศแล้ว (ยังไม่ขึ้นเว็บ)'}
        </h2>
        <ul style={{ margin: '0 0 20px', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14, color: C.ink, lineHeight: 1.6 }}>
          {lines.map(l => <li key={l}>{l}</li>)}
        </ul>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {result.published && result.slug && (
            <a href={`/property/${result.slug}`} target="_blank" rel="noopener noreferrer" style={{ ...SMALL_BTN, padding: '9px 18px', fontSize: 14, textDecoration: 'none' }}>ดูประกาศ</a>
          )}
          <button type="button" onClick={onClose} style={{ ...PRIMARY_SMALL, padding: '9px 18px', fontSize: 14 }}>เสร็จแล้ว</button>
        </div>
      </div>
    </div>
  )
}

// ── Edit Drawer ───────────────────────────────────────────────────────────────
function EditDrawer({ listing, onClose, onSaved }: { listing: DbListing; onClose: () => void; onSaved: () => void }) {
  const [saving, setSaving] = useState(false)
  const [error,  setError]  = useState('')

  // Parse the new extended DB format back into form state
  const rawRts: any[] = listing.room_types ?? []

  // Apartment / Office / Coworking unit rows
  const apartmentUnits: ApartmentUnitRow[] = ['apartment', 'office', 'coworking'].includes(listing.property_type)
    ? rawRts
        .filter(r => r._type === 'apt_unit' || (!r._type && r.room_type))
        .map((r, i) => ({
          id: `au-${i}`,
          room_type: r.room_type || 'Studio',
          room_name: String(r.room_name ?? ''),
          size_sqm:  String(r.size_sqm ?? ''),
          // Legacy rows stored the headline rate in price_1mo, because the main
          // input wrote to that field. If price_12mo is absent the row predates
          // the change: move the value across and leave the real 1-month
          // contract price empty rather than claiming a rate nobody set.
          price_12mo: String(r.price_12mo ?? r.price_1mo ?? r.price_from ?? ''),
          price_1mo:  String(r.price_12mo ? (r.price_1mo ?? '') : ''),
          price_daily: String(r.price_daily ?? ''),
          available_1mo: r.available_1mo ?? false,
          available_3mo: r.available_3mo ?? false,
          price_3mo: String(r.price_3mo ?? ''),
          available_6mo: r.available_6mo ?? false,
          price_6mo: String(r.price_6mo ?? ''),
        }))
    : []

  // Condo/House rental detail
  const condoRaw = rawRts.find(r => r._type === 'rental_detail')
  const condoRental: CondoRentalDetail = condoRaw ? {
    unit_number:   condoRaw.unit_number  ?? '',
    floor:         String(condoRaw.floor ?? listing.floor ?? ''),
    facing:        condoRaw.facing       ?? '',
    size_sqm:      String(condoRaw.size_sqm ?? listing.area_sqm ?? ''),
    property_name: condoRaw.property_name ?? '',
    property_name_id: String((listing as any).property_name_id ?? ''),
    price_12mo:    String(condoRaw.price_12mo ?? ''),
    price_6mo:     String(condoRaw.price_6mo  ?? ''),
    price_3mo:     String(condoRaw.price_3mo  ?? ''),
    price_1mo:     String(condoRaw.price_1mo  ?? ''),
  } : { ...BLANK_CONDO_RENTAL }

  // Apartment rental charges
  const chargesRaw = rawRts.find(r => r._type === 'charges')
  const rentalCharges: RentalCharges = chargesRaw ? {
    water_type:          chargesRaw.water_type          ?? 'ask',
    water_fixed:         String(chargesRaw.water_fixed  ?? ''),
    water_min_rate:      String(chargesRaw.water_min_rate ?? ''),
    electricity_type:    chargesRaw.electricity_type    ?? 'ask',
    electricity_fixed:   String(chargesRaw.electricity_fixed ?? ''),
    electricity_min_rate: String(chargesRaw.electricity_min_rate ?? ''),
    security_deposit:    String(chargesRaw.security_deposit ?? '2'),
    advance_deposit:     String(chargesRaw.advance_deposit ?? '1'),
    key_deposit:         String(chargesRaw.key_deposit ?? ''),
    other_charges:       chargesRaw.other_charges ?? [],
    other_charges_fees:  chargesRaw.other_charges_fees ?? {},
  } : { ...BLANK_CHARGES }

  const [form, setForm] = useState<ListingFormState>({
    title_th:      listing.title_th,
    title_en:      listing.title_en ?? '',
    slug:          listing.slug,
    property_type: listing.property_type,
    rental_term:   listing.rental_term ?? '1_month',
    package_type:  listing.package_type ?? 'admin',
    price_from:    String(listing.price_from),
    price_to:      listing.price_to ? String(listing.price_to) : '',
    room_types:    [],
    apartment_units: apartmentUnits,
    condo_rental:    condoRental,
    rental_charges:  rentalCharges,
    bedrooms:      String(listing.bedrooms),
    bathrooms:     String(listing.bathrooms),
    floor:         listing.floor ? String(listing.floor) : '',
    area_sqm:      listing.area_sqm ? String(listing.area_sqm) : '',
    address_th:    listing.address_th ?? '',
    district:      listing.district ?? '',
    sub_district:  listing.sub_district ?? '',
    province:      listing.province ?? 'กรุงเทพมหานคร',
    postcode:      listing.postcode ?? '',
    lat:           listing.lat ? String(listing.lat) : '',
    lng:           listing.lng ? String(listing.lng) : '',
    description_th: listing.description_th ?? '',
    description_en: (listing as any).description_en ?? '',
    amenities:     listing.amenities ?? [],
    images:        listing.images ?? [],
    video_url:     listing.video_url ?? '',
    contact_name:  (listing as any).contact_name  ?? '',
    contact_phone: (listing as any).contact_phone ?? '',
    contact_line:  (listing as any).contact_line  ?? '',
    contact_email: (listing as any).contact_email ?? '',
  })

  function setF(k: string, v: any) { setForm(f => ({ ...f, [k]: v })) }
  function toggleAmenity(a: string) {
    setForm(f => ({ ...f, amenities: f.amenities.includes(a) ? f.amenities.filter(x => x !== a) : [...f.amenities, a] }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    let validErr = ''
    if (!form.title_th.trim()) {
      validErr = 'กรุณากรอกชื่อประกาศ'
    } else if (['apartment', 'office', 'coworking'].includes(form.property_type)) {
      if (form.apartment_units.length === 0) validErr = 'กรุณาเพิ่มอย่างน้อย 1 ประเภท'
    } else if (['condo', 'house'].includes(form.property_type)) {
      if (!form.condo_rental.price_1mo && !form.condo_rental.price_12mo) validErr = 'กรุณากรอกราคาเช่า'
    } else {
      if (!form.price_from) validErr = 'กรุณากรอกราคาเริ่มต้น'
    }
    if (validErr) { setError(validErr); return }

    setSaving(true); setError('')
    try {
      const { data: { session: editSess } } = await createBrowserClient().auth.getSession()
      const extra = prepareSubmitData(form)
      const res = await fetch('/api/dashboard/listings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editSess?.access_token}` },
        body: JSON.stringify({
          id: listing.id,
          ...form,
          ...extra,
          bedrooms:  parseInt(form.bedrooms),
          bathrooms: parseInt(form.bathrooms),
          lat: form.lat ? parseFloat(form.lat) : null,
          lng: form.lng ? parseFloat(form.lng) : null,
          // Only recompute the expiry when the package actually changed. This
          // used to run on every save, so editing a listing silently reset its
          // expiry to a full term from today — a listing created on 10 Jul and
          // edited on 26 Jul gained an extra fortnight for free, and a premium
          // listing edited while the dropdown read 'basic' would lose months.
          expires_at: form.package_type === listing.package_type
            ? listing.expires_at
            : computeExpiry(form.package_type),
        }),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Failed')
      onSaved(); onClose()
    } catch (err: any) { setError(err.message || 'เกิดข้อผิดพลาด') }
    setSaving(false)
  }

  return (
    <ListingDrawer
      title="แก้ไขประกาศ" subtitle={listing.title_th}
      form={form} setF={setF} toggleAmenity={toggleAmenity}
      onImagesChange={imgs => setForm(f => ({ ...f, images: imgs }))}
      onRoomTypesChange={rows => setForm(f => ({ ...f, room_types: rows }))}
      saving={saving} error={error} isAdmin={true}
      onClose={onClose} onSubmit={handleSubmit}
      submitLabel="บันทึกการแก้ไข"
    />
  )
}

// ── Drawer Shell ──────────────────────────────────────────────────────────────
const DRAWER_TABS = [
  { id: 'lf-s1', label: 'ข้อมูล' },
  { id: 'lf-s2', label: 'ราคา' },
  { id: 'lf-s4', label: 'ที่อยู่' },
  { id: 'lf-s8', label: 'รูปภาพ' },
]

function ListingDrawer({ title, subtitle, form, setF, toggleAmenity, onImagesChange, onRoomTypesChange, saving, error, isAdmin, onClose, onSubmit, submitLabel, topSlot, hidePackage }: {
  title: string; subtitle: string
  form: ListingFormState
  setF: (k: string, v: any) => void
  toggleAmenity: (a: string) => void
  onImagesChange: (imgs: string[]) => void
  onRoomTypesChange: (rows: RoomTypeRow[]) => void
  saving: boolean; error: string
  isAdmin: boolean
  onClose: () => void
  onSubmit: (e: React.FormEvent) => void
  submitLabel: string
  /** Shown above the form card (listing for an owner: whose listing it is). */
  topSlot?: React.ReactNode
  hidePackage?: boolean
}) {
  const w        = useWindowWidth()
  const isMobile = w < 768
  const isSmall  = w < 1024   // tablet + mobile: covers the sidebar too
  // Desktop: a full page over the content area, beside the 232px admin sidebar.
  const SIDEBAR  = 232
  const formRef  = useRef<HTMLFormElement>(null)
  const [activeTab, setActiveTab] = useState('lf-s1')

  function scrollToSection(id: string) {
    setActiveTab(id)
    const el = document.getElementById(id)
    if (el && formRef.current) {
      const top = el.offsetTop - 8
      formRef.current.scrollTo({ top, behavior: 'smooth' })
    }
  }

  const padX = isMobile ? 16 : 36

  return (
    <div
      role="dialog"
      aria-label={title}
      style={{
        position: 'fixed', top: 0, left: isSmall ? 0 : SIDEBAR, right: 0, bottom: 0, zIndex: 200,
        background: C.paper, display: 'flex', flexDirection: 'column',
      }}
    >
      {/* Header: back link, title, section links */}
      <div style={{ padding: `20px ${padX}px 0`, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button type="button" onClick={onClose} style={{ ...LINK_BTN, alignSelf: 'flex-start' }}>กลับไปจัดการประกาศ</button>
        <div>
          <h1 style={{ fontSize: isMobile ? 20 : 24, fontWeight: 600, margin: 0, color: C.green }}>{title}</h1>
          <span style={{ fontSize: 13, color: C.muted }}>{subtitle}</span>
        </div>
        <div style={{ display: 'flex', gap: 22, overflowX: 'auto', borderBottom: `1px solid ${C.line}`, scrollbarWidth: 'none' }}>
          {DRAWER_TABS.map(tab => (
            <button key={tab.id} type="button" onClick={() => scrollToSection(tab.id)}
              style={{
                padding: '10px 0', fontSize: 14, fontFamily: 'inherit', whiteSpace: 'nowrap', cursor: 'pointer',
                background: 'none', border: 'none', marginBottom: -1,
                borderBottom: `2px solid ${activeTab === tab.id ? C.green : 'transparent'}`,
                color: activeTab === tab.id ? C.green : C.muted, fontWeight: activeTab === tab.id ? 500 : 400,
              }}>
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Form body */}
      <form ref={formRef} onSubmit={onSubmit} style={{ flex: 1, overflowY: 'auto', padding: `20px ${padX}px 28px` }}>
        {topSlot}
        <div style={{ ...CARD, maxWidth: 900, padding: isMobile ? '18px 16px' : '24px 28px' }}>
          <SharedListingFormFields
            form={form} onChange={setF} onAmenityToggle={toggleAmenity}
            onImagesChange={onImagesChange}
            isAdmin={isAdmin} isMobile={isMobile} hidePackage={hidePackage}
          />
          {error && (
            <div role="alert" style={{ background: '#fbe9e7', border: '1px solid #f1c4bd', borderRadius: RADIUS, padding: '10px 14px', marginTop: 8, fontSize: 13, color: DANGER, whiteSpace: 'pre-wrap' }}>
              {error}
            </div>
          )}
        </div>
      </form>

      {/* Save bar */}
      <div style={{
        padding: `14px ${padX}px`, background: C.white, borderTop: `1px solid ${C.line}`, flexShrink: 0,
        display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap',
      }}>
        <button type="button" onClick={onClose} style={{ ...SMALL_BTN, padding: '9px 18px', fontSize: 14 }}>ยกเลิก</button>
        <button type="button" onClick={onSubmit as any} disabled={saving} style={{ ...PRIMARY_SMALL, padding: '9px 18px', fontSize: 14, opacity: saving ? 0.6 : 1, cursor: saving ? 'not-allowed' : 'pointer' }}>
          {saving ? 'กำลังบันทึก…' : submitLabel}
        </button>
      </div>
    </div>
  )
}

// ── Published Tab ─────────────────────────────────────────────────────────────
function PublishedTab({ refreshKey, statusFilter, onStatusFilter, counts, onCounts }: {
  refreshKey: number
  statusFilter: StateFilter
  onStatusFilter: (f: StateFilter) => void
  counts: Record<ListingState | 'all', number>
  onCounts: (c: Record<ListingState | 'all', number>) => void
}) {
  const [page,             setPage]             = useState(1)
  const [dbListings,       setDbListings]       = useState<DbListing[]>([])
  const [loadingDb,        setLoadingDb]        = useState(true)
  const [search,           setSearch]           = useState('')
  const [typeFilter,       setTypeFilter]       = useState('')
  const [editTarget,       setEditTarget]       = useState<DbListing | null>(null)
  const [deleting,         setDeleting]         = useState<string | null>(null)
  const [toggling,         setToggling]         = useState<Set<string>>(new Set())

  const loadDb = useCallback(async () => {
    setLoadingDb(true)
    try {
      const { data: { session } } = await createBrowserClient().auth.getSession()
      const r = await fetch('/api/dashboard/listings', {
        headers: { Authorization: `Bearer ${session?.access_token ?? ''}` },
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d?.error || `โหลดประกาศไม่สำเร็จ (${r.status})`)
      setDbListings(d.listings ?? [])
    } catch (e) {
      console.error('[listings load]', e)
    }
    setLoadingDb(false)
  }, [])

  useEffect(() => { loadDb() }, [loadDb, refreshKey])

  // Auto-open edit drawer when navigated here with ?editId=<id>
  useEffect(() => {
    if (!dbListings.length) return
    const params = new URLSearchParams(window.location.search)
    const editId = params.get('editId')
    if (editId) {
      const target = dbListings.find(l => l.id === editId)
      if (target) {
        setEditTarget(target)
        window.history.replaceState({}, '', '/dashboard/listings')
      }
    }
  }, [dbListings])

  async function deleteListing(id: string) {
    if (!confirm('ลบประกาศนี้ออกจากระบบ?')) return
    setDeleting(id)
    const { data: { session: delSess } } = await createBrowserClient().auth.getSession()
    await fetch('/api/dashboard/listings', { method: 'DELETE', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${delSess?.access_token}` }, body: JSON.stringify({ id }) })
    await loadDb()
    setDeleting(null)
  }

  async function togglePublish(id: string, currentStatus: string) {
    setToggling(prev => new Set(prev).add(id))
    const newStatus = currentStatus === 'active' ? 'inactive' : 'active'
    const { data: { session: tSess } } = await createBrowserClient().auth.getSession()
    await fetch('/api/dashboard/listings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tSess?.access_token}` },
      body: JSON.stringify({ id, listing_status: newStatus }),
    })
    setDbListings(prev => prev.map(p => p.id === id ? { ...p, listing_status: newStatus } : p))
    setToggling(prev => { const s = new Set(prev); s.delete(id); return s })
  }

  const [reviewing, setReviewing] = useState<string | null>(null)
  const [reviewNote, setReviewNote] = useState('')
  async function decideFree(id: string, decision: 'approved' | 'rejected') {
    setReviewing(id); setReviewNote('')
    const { data: { session: rSess } } = await createBrowserClient().auth.getSession()
    const res = await fetch('/api/dashboard/listings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rSess?.access_token}` },
      body: JSON.stringify({ id, free_review_decision: decision }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) setReviewNote('บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง')
    else if (decision === 'approved' && !json.published) setReviewNote('อนุมัติแล้ว แต่ยังเผยแพร่ไม่ได้ เจ้าของไม่มีสิทธิ์ลงฟรีเหลือ (อาจใช้ไปกับประกาศอื่นแล้ว)')
    setReviewing(null)
    await loadDb()
  }
  const pendingFree = dbListings.filter(p => p.free_review === 'pending')

  const allTypes = Array.from(new Set(dbListings.map(p => p.property_type)))
  const now = Date.now()
  const matchesSearch = (p: DbListing) => {
    if (typeFilter && p.property_type !== typeFilter) return false
    if (!search) return true
    const q = search.toLowerCase()
    return [p.title_th, p.title_en, p.district, p.address_th, p.contact_email]
      .some(v => (v ?? '').toLowerCase().includes(q))
  }
  const byStatus = (p: DbListing) => statusFilter === '' || listingState(p, now) === statusFilter
  const filteredDb = dbListings.filter(p => matchesSearch(p) && byStatus(p))
  const pages = Math.max(1, Math.ceil(filteredDb.length / PAGE_SIZE))
  const shown = filteredDb.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  useEffect(() => {
    const counts: Record<ListingState | 'all', number> = { all: dbListings.length, active: 0, hidden: 0, soon: 0, expired: 0 }
    for (const p of dbListings) counts[listingState(p, now)]++
    // "soon" listings are also live; the published count includes them.
    counts.active += counts.soon
    onCounts(counts)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbListings])
  useEffect(() => { setPage(1) }, [search, typeFilter, statusFilter])

  return (
    <div>
      {editTarget && <EditDrawer listing={editTarget} onClose={() => setEditTarget(null)} onSaved={loadDb} />}

      {pendingFree.length > 0 && (
        <div style={{ margin: '14px 0 4px', padding: '14px 16px', background: C.amberTint, borderRadius: 8 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>ประกาศฟรีรอตรวจสอบ ({pendingFree.length})</div>
          <div style={{ fontSize: 13, color: C.muted, marginBottom: 10 }}>
            ประกาศเหล่านี้คล้ายกับห้องที่เคยได้สิทธิ์ลงฟรี 3 เดือนจากบัญชีอื่น อนุมัติฟรี = เผยแพร่ด้วยสิทธิ์ฟรีของเจ้าของทันที · ไม่อนุมัติ = เจ้าของต้องเลือกแพ็กเกจ
          </div>
          {reviewNote && <div style={{ fontSize: 13, color: DANGER, marginBottom: 8 }}>{reviewNote}</div>}
          {pendingFree.map(p => {
            const match = p.free_review_match ? dbListings.find(m => m.id === p.free_review_match) : null
            return (
              <div key={p.id} style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', padding: '8px 0', borderTop: `1px solid ${C.line2}`, fontSize: 14 }}>
                <span style={{ flex: '1 1 260px', minWidth: 0 }}>
                  <a href={`/property/${p.slug}`} target="_blank" rel="noopener noreferrer" style={LINK}>{p.title_th}</a>
                  <span style={{ display: 'block', fontSize: 12, color: C.muted }}>
                    {p.free_review_reason === 'photos' ? 'รูปภาพตรงกับ' : 'อาคาร ชั้น และขนาดห้องตรงกับ'}{' '}
                    {match
                      ? <a href={`/property/${match.slug}`} target="_blank" rel="noopener noreferrer" style={LINK}>{match.title_th}</a>
                      : 'ประกาศฟรีที่ถูกลบไปแล้ว'}
                    {p.contact_email ? ` · ${p.contact_email}` : ''}
                  </span>
                </span>
                <button type="button" onClick={() => decideFree(p.id, 'approved')} disabled={reviewing === p.id} style={{ ...SMALL_BTN, opacity: reviewing === p.id ? 0.5 : 1 }}>อนุมัติฟรี</button>
                <button type="button" onClick={() => decideFree(p.id, 'rejected')} disabled={reviewing === p.id} style={{ ...LINK_BTN, color: DANGER, opacity: reviewing === p.id ? 0.5 : 1 }}>ไม่อนุมัติ</button>
              </div>
            )
          })}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '14px 0 6px' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {STATE_FILTERS.map(f => (
            <button key={f.value} type="button" onClick={() => onStatusFilter(f.value)} style={pillStyle(statusFilter === f.value)}>
              {f.label} {f.value === '' ? counts.all : f.value === 'active' ? counts.active : counts[f.value]}
            </button>
          ))}
        </div>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} aria-label="ประเภท" style={{ ...FIELD, width: 'auto' }}>
            <option value="">ทุกประเภท</option>
            {allTypes.map(t => <option key={t} value={t}>{TYPE_LABELS[t] ?? t}</option>)}
          </select>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="ค้นหาชื่อ ทำเล หรืออีเมลเจ้าของ" aria-label="ค้นหา" style={{ ...FIELD, width: 260 }} />
        </span>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: 980 }}>
          <div style={{ ...ROW_GRID, fontSize: 12, color: C.muted, padding: '10px 0 8px', borderBottom: `1px solid ${C.line}` }}>
            <span /><span>ประกาศ</span><span style={{ textAlign: 'right' }}>ราคา/เดือน</span><span>หมดอายุ</span>
            <span style={{ textAlign: 'right' }}>ยอดผู้เข้าชม</span><span style={{ textAlign: 'right' }}>กดติดต่อ</span><span>สถานะ</span><span />
          </div>
          {loadingDb && dbListings.length === 0 && (
            <div style={{ padding: 48, textAlign: 'center', color: C.muted, fontSize: 14 }}>กำลังโหลด…</div>
          )}
          {shown.map(p => {
            const state = listingState(p, now)
            const left = p.expires_at ? Math.ceil((new Date(p.expires_at).getTime() - now) / 86400000) : null
            const busy = toggling.has(p.id)
            const owner = p.contact_email || (p.landlord_id ? '' : 'SpacesMate (แอดมิน)')
            return (
              <div key={p.id} style={{ ...ROW_GRID, alignItems: 'center', padding: '12px 0', borderBottom: `1px solid ${C.line2}`, fontSize: 14 }}>
                {(p.images ?? [])[0]
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={(p.images ?? [])[0]} alt="" style={{ width: 64, height: 48, objectFit: 'cover', borderRadius: 4, display: 'block' }} />
                  : <span style={{ width: 64, height: 48, borderRadius: 4, background: C.tint, display: 'block' }} />}
                <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <span style={{ fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title_th}</span>
                  <span style={{ fontSize: 12, color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {[TYPE_LABELS[p.property_type] ?? p.property_type, p.district, owner].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}>
                  {p.price_from ? `฿${p.price_from.toLocaleString()}` : '—'}{p.price_to ? `–฿${p.price_to.toLocaleString()}` : ''}
                </span>
                <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.4 }}>
                  {p.expires_at ? (
                    <>
                      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{new Date(p.expires_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })}</span>
                      <span style={{ fontSize: 12, color: state === 'expired' ? '#b42318' : state === 'soon' ? C.amber : C.muted }}>
                        {left !== null && left < 0 ? 'หมดอายุแล้ว' : `อีก ${left} วัน`}
                      </span>
                    </>
                  ) : <span>ไม่จำกัด</span>}
                </span>
                <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{p.views_30d ?? '—'}</span>
                <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{p.contacts_30d ?? '—'}</span>
                <span><StateChip state={state} draft={p.listing_status === 'draft'} /></span>
                <span style={{ display: 'flex', gap: 14, alignItems: 'center', justifyContent: 'flex-end' }}>
                  <a href={`/property/${p.slug}`} target="_blank" rel="noopener noreferrer" style={LINK}>ดูหน้า</a>
                  <button type="button" onClick={() => setEditTarget(p)} style={SMALL_BTN}>แก้ไข</button>
                  {state === 'expired' ? (
                    <button type="button" onClick={() => setEditTarget(p)} style={LINK_BTN}>ต่ออายุ</button>
                  ) : (
                    <button type="button" onClick={() => togglePublish(p.id, p.listing_status)} disabled={busy} style={{ ...LINK_BTN, opacity: busy ? 0.5 : 1 }}>
                      {busy ? 'กำลังบันทึก…' : p.listing_status === 'active' ? 'ซ่อน' : 'เผยแพร่'}
                    </button>
                  )}
                  <button type="button" onClick={() => deleteListing(p.id)} disabled={deleting === p.id} style={{ ...LINK_BTN, color: DANGER, opacity: deleting === p.id ? 0.5 : 1 }}>
                    {deleting === p.id ? 'กำลังลบ…' : 'ลบ'}
                  </button>
                </span>
              </div>
            )
          })}
          {!loadingDb && filteredDb.length === 0 && (
            <div style={{ padding: 48, textAlign: 'center', color: C.muted, fontSize: 14 }}>ไม่พบรายการ</div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingTop: 14, fontSize: 13, color: C.muted, flexWrap: 'wrap' }}>
        <span>
          {filteredDb.length === 0 ? 'ไม่มีรายการ' : `แสดง ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, filteredDb.length)} จาก ${filteredDb.length}`}
          {' · '}ยอดผู้เข้าชมและกดติดต่อนับ 30 วันล่าสุด
        </span>
        {pages > 1 && (
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={page <= 1} onClick={() => setPage(n => n - 1)} style={{ ...SMALL_BTN, opacity: page <= 1 ? 0.5 : 1 }}>ก่อนหน้า</button>
            <button type="button" disabled={page >= pages} onClick={() => setPage(n => n + 1)} style={{ ...SMALL_BTN, opacity: page >= pages ? 0.5 : 1 }}>ถัดไป</button>
          </span>
        )}
      </div>
    </div>
  )
}

export default function ListingsPage() {
  const [showCreate, setShowCreate] = useState(false)
  const [showForOwner, setShowForOwner] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [statusFilter, setStatusFilter] = useState<StateFilter>('')
  const [counts, setCounts] = useState<Record<ListingState | 'all', number>>({ all: 0, active: 0, hidden: 0, soon: 0, expired: 0 })

  const cards: { label: string; num: number | null; sub: string; go: () => void }[] = [
    // The old fourth card counted the submission queue from the retired
    // public form; listings auto-publish on payment, so nothing waits there.
    { label: 'เผยแพร่อยู่', num: counts.active, sub: 'แสดงบนเว็บตอนนี้', go: () => setStatusFilter('active') },
    { label: 'ซ่อนอยู่', num: counts.hidden, sub: 'ฉบับร่างหรือถูกซ่อนไว้', go: () => setStatusFilter('hidden') },
    { label: 'ใกล้หมดอายุ', num: counts.soon, sub: 'ภายใน 7 วัน', go: () => setStatusFilter('soon') },
    { label: 'หมดอายุ', num: counts.expired, sub: 'ต่ออายุเพื่อแสดงอีกครั้ง', go: () => setStatusFilter('expired') },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 600, margin: 0, color: C.green }}>จัดการประกาศ</h1>
          <span style={{ fontSize: 13, color: C.muted }}>ประกาศทั้งหมดบนเว็บ</span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setShowForOwner(true)} style={{ ...SMALL_BTN, padding: '9px 16px', fontSize: 14 }}>
            ลงประกาศแทนเจ้าของ
          </button>
          <button type="button" onClick={() => setShowCreate(true)} style={{ ...PRIMARY_SMALL, padding: '9px 16px', fontSize: 14 }}>
            เพิ่มประกาศใหม่
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {cards.map(c => (
          <button key={c.label} type="button" onClick={c.go} style={{ ...CARD, flex: '1 1 180px', display: 'flex', flexDirection: 'column', gap: 2, padding: '16px 20px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: C.ink }}>
            <span style={{ fontSize: 13, color: C.muted }}>{c.label}</span>
            <span style={{ fontSize: 26, fontWeight: 600, fontVariantNumeric: 'tabular-nums', lineHeight: 1.3 }}>{c.num ?? '—'}</span>
            <span style={{ fontSize: 12, color: C.muted }}>{c.sub}</span>
          </button>
        ))}
      </div>

      <section style={{ ...CARD, padding: '6px 22px 18px' }}>
        <PublishedTab refreshKey={refreshKey} statusFilter={statusFilter} onStatusFilter={setStatusFilter} counts={counts} onCounts={setCounts} />
      </section>

      {showCreate && (
        <CreateDrawer
          onClose={() => setShowCreate(false)}
          onCreated={() => setRefreshKey(k => k + 1)}
        />
      )}
      {showForOwner && (
        <CreateDrawer
          forOwner
          initialData={{ package_type: 'standard' }}
          onClose={() => setShowForOwner(false)}
          onCreated={() => setRefreshKey(k => k + 1)}
        />
      )}
    </div>
  )
}
