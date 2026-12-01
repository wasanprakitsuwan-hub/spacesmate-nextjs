// SpacesMate · Email Notifications via Resend
// ─────────────────────────────────────────────────────────────────────────────
// Env vars required:
//   RESEND_API_KEY  — get from resend.com/api-keys
//   RESEND_FROM     — optional override; defaults to
//                     'SpacesMate <noreply@spacesmate.com>' (domain verified
//                     in Resend, Oct 2026)
//
// Trigger points:
//   1. /api/stripe/webhook  → checkout.session.completed (public submit + payment)
//   2. /api/owner/listings  → POST (owner dashboard create listing)
//   3. /api/submit-listing  → POST (legacy direct-submit route)

import { getEmailTemplates, getAlertEmails, fillSubject, type EmailKey } from '@/lib/site-settings'
import { PACKAGE_PRICE_THB } from '@/lib/packages'

const RESEND_URL    = 'https://api.resend.com/emails'

function fromAddress() {
  return process.env.RESEND_FROM?.trim() || 'SpacesMate <noreply@spacesmate.com>'
}

/**
 * Returns whether the email was accepted by Resend. Most callers ignore it, but
 * the lead forms must not tell a visitor "sent" when nothing went anywhere —
 * email is the only record of a lead.
 */
async function sendEmail(to: string[], subject: string, html: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY
  if (!key) {
    console.warn('[email] RESEND_API_KEY not set — skipping notification')
    return false
  }
  try {
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: fromAddress(), to, subject, html }),
    })
    if (!res.ok) {
      const detail = await res.text()
      console.error('[email] Resend error:', res.status, detail)
      return false
    }
    return true
  } catch (err) {
    console.error('[email] fetch error:', err)
    return false
  }
}

/**
 * Subject for an owner email, from Dashboard › ตั้งค่า › แจ้งเตือนอีเมล, or
 * null when that email is switched off there. Founder alerts are not on that
 * screen and always send.
 */
async function ownerSubject(id: EmailKey, vars: Record<string, string> = {}): Promise<string | null> {
  const t = (await getEmailTemplates()).find(x => x.id === id)
  if (!t || !t.enabled) return null
  return fillSubject(t.subject, vars)
}

// ── Shared data shape ─────────────────────────────────────────────────────────

export interface ListingEmailData {
  id?:           string
  title?:        string | null
  type?:         string | null
  price?:        string | number | null
  rentSuffix?:   string           // '/วัน' | '/เดือน' | '/3 เดือน' etc.
  sizeSqm?:      string | number | null
  bedrooms?:     string | number | null
  bathrooms?:    string | number | null
  address?:      string | null
  district?:     string | null
  province?:     string | null
  contactName?:  string | null
  contactPhone?: string | null
  contactEmail?: string | null
  packageType?:  string | null
  listingUrl?:   string | null    // full URL if known, e.g. spacesmate.com/property/slug
  source?:       'public_submit' | 'owner_dashboard' | 'admin'
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const PACKAGE_LABEL: Record<string, string> = {
  basic:    'Basic — 1 เดือน (฿299)',
  standard: 'Standard — 3 เดือน (฿699)',
  premium:  'Premium — 12 เดือน (฿2,499)',
  admin:    'Admin (ไม่หมดอายุ)',
  free:     'ลงประกาศฟรี 3 เดือน',
}

/**
 * "Tired of remembering?" box for the expiry emails (Founder, 29 Nov 2026):
 * point owners on one-time payments at auto-renew, or at paying for the year
 * once. Left out for owners already on auto-renew.
 */
function planTip(): string {
  const yearly = PACKAGE_PRICE_THB.premium ?? 2499
  const perMonth = Math.round(yearly / 12)
  return `
  <div style="margin:22px 32px 0;padding:16px 20px;background:#f0f7f4;border-radius:12px;border:1.5px solid #d5e8e0">
    <p style="font-size:14px;font-weight:700;color:#02402e;margin:0 0 8px">ไม่อยากคอยจำวันต่ออายุ?</p>
    <p style="font-size:13.5px;color:#334155;line-height:1.7;margin:0 0 6px">
      <strong>ต่ออายุอัตโนมัติ</strong> เลือกตอนชำระด้วยบัตร ระบบตัดบัตรให้ทุกรอบ ประกาศไม่หลุด ยกเลิกได้ทุกเมื่อในแดชบอร์ด
    </p>
    <p style="font-size:13.5px;color:#334155;line-height:1.7;margin:0">
      <strong>หรือจ่ายรายปีครั้งเดียว</strong> Premium ฿${yearly.toLocaleString('th-TH')} แสดงผล 12 เดือน (เฉลี่ยเดือนละ ${perMonth} บาท) ไม่ต้องกลับมาต่อทุกเดือน
    </p>
    <p style="font-size:12.5px;color:#64748b;line-height:1.6;margin:10px 0 0">
      Tired of renewing? Choose auto-renew when you pay by card, or pay once for a year with Premium (฿${yearly.toLocaleString('en-GB')}).
    </p>
  </div>`
}

/**
 * For an owner whose account the admin made (lib/owner-claim): what the
 * account is for, and that the button below sets their password first.
 */
function claimNote(): string {
  return `
  <div style="margin:20px 32px 0;padding:16px 20px;background:#fff8ee;border-radius:12px;border:1.5px solid #f3dcb8">
    <p style="font-size:14px;font-weight:700;color:#02402e;margin:0 0 6px">ตั้งรหัสผ่านก่อน แล้วต่ออายุได้ทันที</p>
    <p style="font-size:13.5px;color:#334155;line-height:1.7;margin:0">
      ทีม SpacesMate เปิดบัญชีให้คุณด้วยอีเมลนี้ตอนลงประกาศ กดปุ่มด้านล่างเพื่อตั้งรหัสผ่าน แล้วระบบจะพาไปหน้าต่ออายุ
    </p>
    <p style="font-size:12.5px;color:#64748b;line-height:1.6;margin:8px 0 0">
      We opened a SpacesMate account for you with this email when we listed your room. The button below lets you set a password, then takes you to extend.
    </p>
  </div>`
}

const SOURCE_LABEL: Record<string, string> = {
  public_submit:   'แบบฟอร์มสาธารณะ + ชำระผ่าน Stripe',
  owner_dashboard: 'Owner Dashboard',
  admin:           'Admin Dashboard',
}

function priceStr(data: ListingEmailData): string {
  if (!data.price) return '—'
  return `฿${Number(data.price).toLocaleString()}${data.rentSuffix ?? '/เดือน'}`
}

function locationStr(data: ListingEmailData): string {
  return [data.address, data.district, data.province].filter(Boolean).join(' · ') || '—'
}

function tableRow(label: string, value: string, valueStyle = ''): string {
  if (!value || value === '—') return ''
  return `
  <tr>
    <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;color:#94a3b8;width:130px;font-size:13.5px;vertical-align:top">${label}</td>
    <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;color:#1e293b;font-size:13.5px${valueStyle ? ';' + valueStyle : ''}">${value}</td>
  </tr>`
}

function layout(body: string, footerContent?: string): string {
  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>body{margin:0;padding:0;background:#f0f5f3;font-family:'Prompt',Arial,sans-serif}*{box-sizing:border-box}</style>
</head>
<body>
  <div style="max-width:600px;margin:32px auto 48px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(2,64,46,0.10)">
    ${body}
    <div style="background:#f7f9f8;border-top:1px solid #eef0ef;padding:18px 32px;text-align:center">
      ${footerContent ?? '<p style="font-size:12px;color:#94a3b8;margin:0">SpacesMate · <a href="https://spacesmate.com" style="color:#048c73;text-decoration:none">spacesmate.com</a></p>'}
    </div>
  </div>
</body>
</html>`
}

// ── 1. Founder alert — new listing entered the system ────────────────────────

export async function sendNewListingAlert(data: ListingEmailData): Promise<void> {
  const roomStr = [
    data.bedrooms  ? `${data.bedrooms} นอน`  : '',
    data.bathrooms ? `${data.bathrooms} น้ำ` : '',
  ].filter(Boolean).join(' · ') || '—'

  const html = layout(`
  <!-- Header -->
  <div style="background:#02402e;padding:28px 32px 22px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 8px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate · Admin Alert</p>
    <h1 style="color:#fff;font-size:21px;font-weight:700;margin:0 0 8px;line-height:1.3">ประกาศใหม่เข้าระบบ</h1>
    ${data.packageType
      ? `<span style="display:inline-block;background:#d97f11;color:#fff;font-size:11px;font-weight:700;padding:3px 11px;border-radius:20px">${PACKAGE_LABEL[data.packageType] ?? data.packageType}</span>`
      : ''}
  </div>

  <!-- Listing table -->
  <div style="padding:28px 32px 0">
    <table style="width:100%;border-collapse:collapse">
      ${tableRow('ชื่อประกาศ', `<strong style="color:#02402e">${data.title || '—'}</strong>`)}
      ${tableRow('ประเภท', data.type || '—')}
      ${tableRow('ราคา', `<strong style="color:#d97f11;font-size:15px">${priceStr(data)}</strong>`)}
      ${tableRow('ขนาด', data.sizeSqm ? `${data.sizeSqm} ตร.ม.` : '—')}
      ${tableRow('ห้อง', roomStr)}
      ${tableRow('ที่ตั้ง', locationStr(data))}
    </table>
  </div>

  <!-- Contact box -->
  <div style="margin:20px 32px 0;padding:18px 20px;background:#f0faf6;border-radius:12px;border:1px solid #c9eedd">
    <p style="font-size:11px;font-weight:700;color:#02402e;margin:0 0 10px;text-transform:uppercase;letter-spacing:.8px">ข้อมูลผู้ติดต่อ</p>
    <p style="margin:0 0 5px;font-size:15px;font-weight:600;color:#1e293b">${data.contactName || '—'}</p>
    ${data.contactPhone ? `<p style="margin:0 0 4px;font-size:13.5px;color:#475569">โทร: ${data.contactPhone}</p>` : ''}
    ${data.contactEmail ? `<p style="margin:0;font-size:13.5px;color:#475569">อีเมล: ${data.contactEmail}</p>` : ''}
  </div>

  <!-- Meta -->
  <div style="padding:16px 32px 0">
    ${data.source ? `<p style="font-size:12px;color:#94a3b8;margin:0 0 4px">แหล่งที่มา: ${SOURCE_LABEL[data.source] ?? data.source}</p>` : ''}
    ${data.id ? `<p style="font-size:12px;color:#cbd5e1;margin:0">ID: ${data.id}</p>` : ''}
  </div>

  <!-- CTA -->
  <div style="padding:24px 32px 28px;text-align:center">
    <a href="https://spacesmate.com/dashboard/listings"
       style="display:inline-block;background:#02402e;color:#fff;font-size:14px;font-weight:700;padding:13px 30px;border-radius:10px;text-decoration:none">
      เปิด Admin Dashboard
    </a>
  </div>`,
  `<p style="font-size:12px;color:#94a3b8;margin:0">Listing ID: ${data.id || '—'} · SpacesMate Admin</p>`)

  await sendEmail(
    await getAlertEmails('listing'),
    `ประกาศใหม่: ${data.title || 'ไม่ระบุชื่อ'}`,
    html
  )
}

// ── 1b. Founder alert — free listing held for a duplicate check ──────────────
// lib/free-listing-duplicates: the listing looks like one that already had its
// free 3 months on another account. Approve or reject in Admin › จัดการประกาศ.

export async function sendFreeDuplicateAlert(data: {
  propertyId: string
  title: string
  reason: 'photos' | 'room'
  matchPropertyId: string | null
}): Promise<void> {
  const why = data.reason === 'photos'
    ? 'รูปภาพตรงกับประกาศที่เคยได้สิทธิ์ฟรีจากบัญชีอื่น'
    : 'อาคาร ชั้น และขนาดห้องตรงกับประกาศที่เคยได้สิทธิ์ฟรีจากบัญชีอื่น'
  const html = layout(`
  <div style="background:#02402e;padding:28px 32px 22px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 8px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate · Admin Alert</p>
    <h1 style="color:#fff;font-size:21px;font-weight:700;margin:0;line-height:1.3">ประกาศฟรีรอตรวจสอบ</h1>
  </div>
  <div style="padding:28px 32px 0">
    <table style="width:100%;border-collapse:collapse">
      ${tableRow('ชื่อประกาศ', `<strong style="color:#02402e">${escHtml(data.title) || '—'}</strong>`)}
      ${tableRow('เหตุผล', why)}
      ${tableRow('ประกาศนี้', data.propertyId)}
      ${tableRow('ประกาศที่ตรงกัน', data.matchPropertyId || 'ถูกลบไปแล้ว')}
    </table>
    <p style="font-size:13.5px;color:#475569;margin:18px 0 0">เจ้าของยังเผยแพร่ด้วยแพ็กเกจที่ชำระเงินได้ตามปกติ</p>
  </div>
  <div style="padding:24px 32px 28px;text-align:center">
    <a href="https://spacesmate.com/dashboard/listings"
       style="display:inline-block;background:#02402e;color:#fff;font-size:14px;font-weight:700;padding:13px 30px;border-radius:10px;text-decoration:none">
      อนุมัติหรือไม่อนุมัติใน Admin
    </a>
  </div>`)
  await sendEmail(await getAlertEmails('listing'), `ประกาศฟรีรอตรวจสอบ: ${data.title || 'ไม่ระบุชื่อ'}`, html)
}

// ── 2. Submitter confirmation — listing is now live ───────────────────────────

export async function sendListingConfirmation(data: ListingEmailData): Promise<void> {
  if (!data.contactEmail) return
  const subject = await ownerSubject('listing_live', { title: data.title || 'SpacesMate' })
  if (!subject) return

  const html = layout(`
  <!-- Header -->
  <div style="background:#02402e;padding:30px 32px 26px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 10px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate</p>
    <h1 style="color:#fff;font-size:22px;font-weight:700;margin:0 0 6px;line-height:1.3">ประกาศของคุณเผยแพร่แล้ว!</h1>
    <p style="color:rgba(255,255,255,0.72);font-size:14px;margin:0">ขอบคุณที่ไว้วางใจ SpacesMate ในการลงประกาศ</p>
  </div>

  <!-- Check mark banner -->
  <div style="background:#eaf6f1;padding:14px 32px;border-bottom:1px solid #c9eedd">
    <p style="font-size:13.5px;color:#02402e;font-weight:600;margin:0">
      ประกาศของคุณกำลังแสดงอยู่บน spacesmate.com และพร้อมให้ผู้เช่าค้นหาแล้ว
    </p>
  </div>

  <!-- Listing card -->
  <div style="margin:24px 32px 0;border:1.5px solid #e2e8f0;border-radius:12px;padding:20px 22px">
    <p style="font-size:11px;font-weight:700;color:#94a3b8;margin:0 0 6px;text-transform:uppercase;letter-spacing:.5px">ประกาศของคุณ</p>
    <p style="font-size:17px;font-weight:700;color:#02402e;margin:0 0 8px;line-height:1.35">${data.title || 'ประกาศของคุณ'}</p>
    ${priceStr(data) !== '—' ? `<p style="font-size:19px;font-weight:700;color:#d97f11;margin:0 0 6px">${priceStr(data)}</p>` : ''}
    ${(data.district || data.province)
      ? `<p style="font-size:13.5px;color:#64748b;margin:0">${[data.district, data.province].filter(Boolean).join(', ')}</p>`
      : ''}
  </div>

  <!-- Package info row -->
  ${data.packageType && data.packageType !== 'admin' ? `
  <div style="margin:12px 32px 0;padding:13px 18px;background:#f8fafc;border-radius:10px;display:flex;justify-content:space-between;align-items:center">
    <p style="font-size:13px;color:#64748b;margin:0">แพ็กเกจที่ใช้งาน</p>
    <p style="font-size:13px;font-weight:700;color:#02402e;margin:0">${PACKAGE_LABEL[data.packageType] ?? data.packageType}</p>
  </div>` : ''}

  <!-- Tips -->
  <div style="margin:20px 32px 0;padding:18px 20px;background:#fffbf5;border-radius:12px;border:1px solid #f5ddb3">
    <p style="font-size:12px;font-weight:700;color:#d97f11;margin:0 0 10px;text-transform:uppercase;letter-spacing:.5px">เคล็ดลับเพื่อผลลัพธ์ที่ดีกว่า</p>
    <p style="font-size:13.5px;color:#78350f;margin:0;line-height:1.7">
      เพิ่มรูปภาพทรัพย์สินให้ครบ · ระบุที่อยู่ใกล้สถานี BTS/MRT · ตอบกลับผู้สนใจภายใน 24 ชั่วโมงเพื่อเพิ่มโอกาสปล่อยเช่า
    </p>
  </div>

  <!-- CTA -->
  <div style="padding:22px 32px 0;text-align:center">
    <a href="${data.listingUrl ?? 'https://spacesmate.com/search'}"
       style="display:inline-block;background:#048c73;color:#fff;font-size:14px;font-weight:700;padding:13px 30px;border-radius:10px;text-decoration:none">
      ${data.listingUrl ? 'ดูประกาศของฉัน' : 'ดูประกาศทั้งหมดบนเว็บ'}
    </a>
  </div>

  <!-- Support -->
  <div style="margin:22px 32px 28px;padding-top:20px;border-top:1px solid #f1f5f9">
    <p style="font-size:13px;color:#94a3b8;margin:0;line-height:1.75">
      ต้องการแก้ไขประกาศหรือต้องการความช่วยเหลือ?<br>
      <a href="mailto:support@spacesmate.com" style="color:#048c73;text-decoration:none">support@spacesmate.com</a>
      &nbsp;·&nbsp; LINE: <strong style="color:#334155">@spacesmate</strong>
    </p>
  </div>`)

  await sendEmail(
    [data.contactEmail],
    subject,
    html
  )
}

// ── 3. Payment confirmation — subscription renewed ────────────────────────────

export interface PaymentEmailData {
  contactEmail:  string
  contactName?:  string | null
  packageType?:  string | null
  amount?:       number | null   // in THB
  expiresAt?:    string | null   // ISO date string
  listingTitle?: string | null
}

export async function sendPaymentConfirmation(data: PaymentEmailData): Promise<void> {
  if (!data.contactEmail) return

  const pkgLabel   = data.packageType ? (PACKAGE_LABEL[data.packageType] ?? data.packageType) : '—'
  const subject    = await ownerSubject('payment_success', { package: pkgLabel })
  if (!subject) return
  const amountStr  = data.amount ? `฿${data.amount.toLocaleString()}` : '—'
  const expiryStr  = data.expiresAt
    ? new Date(data.expiresAt).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })
    : '—'

  const html = layout(`
  <!-- Header -->
  <div style="background:#02402e;padding:30px 32px 26px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 10px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate</p>
    <h1 style="color:#fff;font-size:22px;font-weight:700;margin:0 0 6px;line-height:1.3">ชำระเงินสำเร็จ</h1>
    <p style="color:rgba(255,255,255,0.72);font-size:14px;margin:0">ขอบคุณ${data.contactName ? ' คุณ' + data.contactName : ''} ที่ใช้บริการ SpacesMate</p>
  </div>

  <!-- Success badge -->
  <div style="background:#eaf6f1;padding:14px 32px;border-bottom:1px solid #c9eedd">
    <p style="font-size:13.5px;color:#02402e;font-weight:600;margin:0">
      การชำระเงินของคุณเสร็จสมบูรณ์ และแพ็กเกจพร้อมใช้งานแล้ว
    </p>
  </div>

  <!-- Payment summary card -->
  <div style="margin:24px 32px 0;border:1.5px solid #e2e8f0;border-radius:12px;overflow:hidden">
    <div style="background:#f8fafc;padding:12px 20px;border-bottom:1px solid #e2e8f0">
      <p style="font-size:11px;font-weight:700;color:#94a3b8;margin:0;text-transform:uppercase;letter-spacing:.5px">สรุปการชำระเงิน</p>
    </div>
    <table style="width:100%;border-collapse:collapse;padding:0">
      ${data.listingTitle ? `
      <tr>
        <td style="padding:12px 20px;border-bottom:1px solid #f1f5f9;color:#94a3b8;font-size:13px;width:130px">ประกาศ</td>
        <td style="padding:12px 20px;border-bottom:1px solid #f1f5f9;color:#1e293b;font-size:13.5px;font-weight:600">${data.listingTitle}</td>
      </tr>` : ''}
      <tr>
        <td style="padding:12px 20px;border-bottom:1px solid #f1f5f9;color:#94a3b8;font-size:13px">แพ็กเกจ</td>
        <td style="padding:12px 20px;border-bottom:1px solid #f1f5f9;color:#1e293b;font-size:13.5px">${pkgLabel}</td>
      </tr>
      <tr>
        <td style="padding:12px 20px;border-bottom:1px solid #f1f5f9;color:#94a3b8;font-size:13px">ยอดชำระ</td>
        <td style="padding:12px 20px;border-bottom:1px solid #f1f5f9;font-size:16px;font-weight:700;color:#d97f11">${amountStr}</td>
      </tr>
      <tr>
        <td style="padding:12px 20px;color:#94a3b8;font-size:13px">ใช้งานถึง</td>
        <td style="padding:12px 20px;color:#02402e;font-size:13.5px;font-weight:600">${expiryStr}</td>
      </tr>
    </table>
  </div>

  <!-- Body text -->
  <div style="padding:20px 32px 0">
    <p style="font-size:14px;color:#334155;line-height:1.75;margin:0">
      ประกาศของคุณจะแสดงบน spacesmate.com จนถึงวันที่ ${expiryStr} ระบบจะแจ้งเตือนคุณก่อนหมดอายุ และจะต่ออายุอัตโนมัติหากคุณยังคงสมัครสมาชิกอยู่
    </p>
  </div>

  <!-- CTA -->
  <div style="padding:22px 32px 0;text-align:center">
    <a href="https://spacesmate.com/owner-dashboard"
       style="display:inline-block;background:#02402e;color:#fff;font-size:14px;font-weight:700;padding:13px 30px;border-radius:10px;text-decoration:none">
      เข้าสู่ Owner Dashboard
    </a>
  </div>

  <!-- Support -->
  <div style="margin:22px 32px 28px;padding-top:20px;border-top:1px solid #f1f5f9">
    <p style="font-size:13px;color:#94a3b8;margin:0;line-height:1.75">
      หากมีคำถามเกี่ยวกับการชำระเงิน ติดต่อเราได้ที่<br>
      <a href="mailto:support@spacesmate.com" style="color:#048c73;text-decoration:none">support@spacesmate.com</a>
      &nbsp;·&nbsp; LINE: <strong style="color:#334155">@spacesmate</strong>
    </p>
  </div>`)

  await sendEmail(
    [data.contactEmail],
    subject,
    html
  )
}

// ── 4. Package expiring soon — 7-day warning ──────────────────────────────────

export interface ExpiryEmailData {
  contactEmail:  string
  contactName?:  string | null
  packageType?:  string | null
  expiresAt:     string          // ISO date string
  listingTitle?: string | null
  renewUrl?:     string | null
  /** Add the auto-renew / pay-yearly box. False for owners already on auto-renew. */
  planTip?:      boolean
  /**
   * The admin made this owner's account and they have not set a password yet
   * (lib/owner-claim). The button goes through the claim page, then on to
   * renewUrl, because extending needs a signed-in account.
   */
  claimUrl?:     string | null
}

export async function sendPackageExpiringAlert(data: ExpiryEmailData): Promise<void> {
  if (!data.contactEmail) return
  const subject = await ownerSubject('expiring_7d')
  if (!subject) return

  const pkgLabel  = data.packageType ? (PACKAGE_LABEL[data.packageType] ?? data.packageType) : 'แพ็กเกจของคุณ'
  const expiryStr = new Date(data.expiresAt).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'long', day: 'numeric' })
  const renewLink = data.renewUrl ?? 'https://spacesmate.com/owner-dashboard'

  const html = layout(`
  <!-- Header -->
  <div style="background:#02402e;padding:30px 32px 26px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 10px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate</p>
    <h1 style="color:#fff;font-size:22px;font-weight:700;margin:0 0 6px;line-height:1.3">แพ็กเกจใกล้หมดอายุ</h1>
    <p style="color:rgba(255,255,255,0.72);font-size:14px;margin:0">อีก 7 วัน ประกาศของคุณจะหยุดแสดงบนเว็บ</p>
  </div>

  <!-- Warning banner -->
  <div style="background:#fff8f0;padding:14px 32px;border-bottom:1px solid #f5ddb3">
    <p style="font-size:13.5px;color:#78350f;font-weight:600;margin:0">
      แพ็กเกจ ${pkgLabel} จะหมดอายุวันที่ ${expiryStr}
    </p>
  </div>

  <!-- Listing info -->
  <div style="padding:24px 32px 0">
    ${data.listingTitle
      ? `<p style="font-size:14px;color:#334155;line-height:1.75;margin:0 0 12px">ประกาศ <strong style="color:#02402e">"${escHtml(data.listingTitle)}"</strong> จะหยุดแสดงในระบบและผู้เช่าจะไม่สามารถค้นหาพบหากแพ็กเกจหมดอายุ</p>`
      : '<p style="font-size:14px;color:#334155;line-height:1.75;margin:0 0 12px">ประกาศของคุณจะหยุดแสดงในระบบและผู้เช่าจะไม่สามารถค้นหาพบหากแพ็กเกจหมดอายุ</p>'}
    <p style="font-size:14px;color:#334155;line-height:1.75;margin:0">
      ต่ออายุแพ็กเกจตอนนี้เพื่อให้ประกาศของคุณแสดงต่อเนื่องโดยไม่มีสะดุด
    </p>
  </div>

  <!-- Expiry highlight box -->
  <div style="margin:20px 32px 0;padding:16px 20px;background:#f8fafc;border-radius:12px;border:1.5px solid #e2e8f0">
    <p style="font-size:12px;font-weight:700;color:#94a3b8;margin:0 0 6px;text-transform:uppercase;letter-spacing:.5px">วันหมดอายุ</p>
    <p style="font-size:18px;font-weight:700;color:#d97f11;margin:0">${expiryStr}</p>
  </div>

  <!-- CTA -->
  <div style="padding:24px 32px 0;text-align:center">
    <a href="${renewLink}"
       style="display:inline-block;background:#d97f11;color:#fff;font-size:14px;font-weight:700;padding:13px 32px;border-radius:10px;text-decoration:none">
      ต่ออายุแพ็กเกจ
    </a>
  </div>

  ${data.planTip ? planTip() : ''}

  <!-- Support -->
  <div style="margin:22px 32px 28px;padding-top:20px;border-top:1px solid #f1f5f9">
    <p style="font-size:13px;color:#94a3b8;margin:0;line-height:1.75">
      ต้องการความช่วยเหลือ ติดต่อเราได้ที่<br>
      <a href="mailto:support@spacesmate.com" style="color:#048c73;text-decoration:none">support@spacesmate.com</a>
      &nbsp;·&nbsp; LINE: <strong style="color:#334155">@spacesmate</strong>
    </p>
  </div>`)

  await sendEmail(
    [data.contactEmail],
    subject,
    html
  )
}

// ── 4b. Free first listing ends in 14 days ────────────────────────────────────
//
// The one reminder for the free 3 months (Founder, 29 Nov 2026), with what the
// listing has done so far, because that is the reason to keep it up. Sent by
// /api/cron/check-expiry; never twice (listing_slots.reminder_sent_at).

export interface FreeEndingEmailData {
  contactEmail: string
  listingTitle: string | null
  expiresAt:    string
  views:        number
  enquiries:    number
  extendUrl:    string
  /** Unclaimed admin-made account: set a password first (see ExpiryEmailData.claimUrl). */
  claimUrl?:    string | null
}

export async function sendFreeListingEnding(data: FreeEndingEmailData): Promise<boolean> {
  if (!data.contactEmail) return false
  const title = data.listingTitle ? escHtml(data.listingTitle) : 'ประกาศของคุณ'
  const subject = await ownerSubject('free_ending_14d', { title: data.listingTitle ?? 'ประกาศของคุณ' })
  if (!subject) return false

  const expiryTh = new Date(data.expiresAt).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'long', day: 'numeric' })
  const expiryEn = new Date(data.expiresAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'long', day: 'numeric' })
  const n = (v: number) => v.toLocaleString('th-TH')

  const html = layout(`
  <div style="background:#02402e;padding:30px 32px 26px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 10px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate</p>
    <h1 style="color:#fff;font-size:22px;font-weight:700;margin:0 0 6px;line-height:1.3">อีก 14 วัน ครบ 3 เดือนฟรี</h1>
    <p style="color:rgba(255,255,255,0.72);font-size:14px;margin:0">ประกาศ "${title}" แสดงฟรีถึงวันที่ ${expiryTh}</p>
  </div>

  <div style="padding:24px 32px 0">
    <p style="font-size:14px;color:#334155;line-height:1.75;margin:0 0 16px">ตั้งแต่เผยแพร่ ประกาศของคุณได้ผลแบบนี้</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:0">
      <tr>
        <td style="width:50%;padding:16px 18px;background:#f0f7f4;border-radius:12px 0 0 12px;border:1.5px solid #d5e8e0;border-right:none">
          <p style="font-size:12px;color:#5b6b66;margin:0 0 4px">ผู้เข้าชม</p>
          <p style="font-size:24px;font-weight:700;color:#02402e;margin:0">${n(data.views)}</p>
        </td>
        <td style="width:50%;padding:16px 18px;background:#f0f7f4;border-radius:0 12px 12px 0;border:1.5px solid #d5e8e0">
          <p style="font-size:12px;color:#5b6b66;margin:0 0 4px">การติดต่อ (โทร + LINE)</p>
          <p style="font-size:24px;font-weight:700;color:#02402e;margin:0">${n(data.enquiries)}</p>
        </td>
      </tr>
    </table>
    <p style="font-size:14px;color:#334155;line-height:1.75;margin:16px 0 0">
      ถ้าไม่ต่ออายุ ประกาศจะพักไว้ในวันที่ ${expiryTh} ข้อมูลและรูปทั้งหมดยังอยู่ในแดชบอร์ด ไม่ถูกลบ และไม่มีการตัดเงิน
      ต่ออายุตอนนี้ด้วยแพ็กเกจใดก็ได้ วันที่ซื้อจะต่อจากวันที่เหลือ ประกาศแสดงต่อเนื่องไม่สะดุด
    </p>
  </div>

  ${data.claimUrl ? claimNote() : ''}

  <div style="padding:24px 32px 0;text-align:center">
    <a href="${data.claimUrl || data.extendUrl}"
       style="display:inline-block;background:#d97f11;color:#fff;font-size:14px;font-weight:700;padding:13px 32px;border-radius:10px;text-decoration:none">
      ${data.claimUrl ? 'ตั้งรหัสผ่านและต่ออายุ' : 'ต่ออายุประกาศ'}
    </a>
  </div>

  ${planTip()}

  <div style="margin:22px 32px 0;padding-top:18px;border-top:1px solid #f1f5f9">
    <p style="font-size:13px;color:#64748b;margin:0;line-height:1.7">
      Your free 3 months for "${title}" end on ${expiryEn}. So far: ${data.views.toLocaleString('en-GB')} views and ${data.enquiries.toLocaleString('en-GB')} enquiries.
      If you do not extend, the listing is paused (not deleted) and nothing is charged.
    </p>
  </div>

  <div style="margin:18px 32px 28px;padding-top:18px;border-top:1px solid #f1f5f9">
    <p style="font-size:13px;color:#94a3b8;margin:0;line-height:1.75">
      ต้องการความช่วยเหลือ ติดต่อเราได้ที่<br>
      <a href="mailto:support@spacesmate.com" style="color:#048c73;text-decoration:none">support@spacesmate.com</a>
      &nbsp;·&nbsp; LINE: <strong style="color:#334155">@spacesmate</strong>
    </p>
  </div>`)

  return sendEmail([data.contactEmail], subject, html)
}

// ── 4c. The admin listed a room for its owner ─────────────────────────────────
//
// Founder, 1 Dec 2026: sent the moment the admin publishes a listing on an
// owner's behalf (Admin › จัดการประกาศ › ลงประกาศแทนเจ้าของ), so the first
// thing the owner hears from us is "it is live", not a reminder 2.5 months
// later. Carries the claim link while the account has no password.

export interface ListedForOwnerEmailData {
  contactEmail: string
  ownerName?:   string | null
  listingTitle: string | null
  listingUrl:   string | null
  /** End of the free term; null when it was saved as a draft instead. */
  expiresAt:    string | null
  /** Set while the account still needs a password (lib/owner-claim). */
  claimUrl?:    string | null
  dashboardUrl: string
}

export async function sendListedForOwner(data: ListedForOwnerEmailData): Promise<boolean> {
  if (!data.contactEmail) return false
  const subject = await ownerSubject('listed_for_owner', { title: data.listingTitle ?? 'ประกาศของคุณ' })
  if (!subject) return false

  const title = data.listingTitle ? escHtml(data.listingTitle) : 'ห้องของคุณ'
  const name = data.ownerName?.trim() ? escHtml(data.ownerName.trim()) : ''
  const live = !!data.expiresAt
  const dateTh = data.expiresAt ? new Date(data.expiresAt).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'long', day: 'numeric' }) : ''
  const dateEn = data.expiresAt ? new Date(data.expiresAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'long', day: 'numeric' }) : ''

  const html = layout(`
  <div style="background:#02402e;padding:30px 32px 26px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 10px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate</p>
    <h1 style="color:#fff;font-size:22px;font-weight:700;margin:0 0 6px;line-height:1.3">${live ? 'ประกาศของคุณขึ้นเว็บแล้ว' : 'เราเตรียมประกาศของคุณไว้แล้ว'}</h1>
    <p style="color:rgba(255,255,255,0.72);font-size:14px;margin:0">${live ? `"${title}" แสดงฟรี 3 เดือน ถึงวันที่ ${dateTh}` : `"${title}"`}</p>
  </div>

  <div style="padding:24px 32px 0">
    <p style="font-size:14px;color:#334155;line-height:1.75;margin:0 0 12px">
      ${name ? `สวัสดีคุณ${name}<br>` : ''}ทีม SpacesMate ลงประกาศห้องของคุณบน spacesmate.com ตามที่ได้ตกลงกันไว้
      ${live
        ? 'ผู้เช่าเห็นประกาศได้แล้วตอนนี้ และติดต่อคุณได้โดยตรงทางเบอร์โทรหรือ LINE ในประกาศ ไม่มีค่าใช้จ่ายตลอด 3 เดือน ไม่ต้องผูกบัตร'
        : 'ประกาศบันทึกไว้เป็นฉบับร่าง ทีมงานจะติดต่อคุณเพื่อเผยแพร่'}
    </p>
  </div>

  ${data.listingUrl && live ? `
  <div style="padding:12px 32px 0;text-align:center">
    <a href="${data.listingUrl}"
       style="display:inline-block;background:#02402e;color:#fff;font-size:14px;font-weight:700;padding:13px 32px;border-radius:10px;text-decoration:none">
      ดูประกาศของคุณ
    </a>
  </div>` : ''}

  <div style="margin:22px 32px 0;padding:18px 20px;background:#f0f7f4;border-radius:12px;border:1.5px solid #d5e8e0">
    ${data.claimUrl ? `
    <p style="font-size:14px;font-weight:700;color:#02402e;margin:0 0 6px">รับบัญชีของคุณ (เมื่อไหร่ก็ได้)</p>
    <p style="font-size:13.5px;color:#334155;line-height:1.7;margin:0 0 14px">
      เราเปิดบัญชี SpacesMate ให้คุณด้วยอีเมลนี้ ตั้งรหัสผ่านเพื่อเข้าแดชบอร์ด แก้ไขรายละเอียดและรูป ดูยอดผู้เข้าชม และต่ออายุเมื่อครบ 3 เดือน
      ลิงก์นี้ใช้ได้ 180 วัน
    </p>
    <a href="${data.claimUrl}"
       style="display:inline-block;background:#d97f11;color:#fff;font-size:14px;font-weight:700;padding:11px 26px;border-radius:10px;text-decoration:none">
      ตั้งรหัสผ่าน
    </a>` : `
    <p style="font-size:14px;font-weight:700;color:#02402e;margin:0 0 6px">ดูแลประกาศในแดชบอร์ดของคุณ</p>
    <p style="font-size:13.5px;color:#334155;line-height:1.7;margin:0 0 14px">
      ประกาศนี้อยู่ในบัญชีของคุณแล้ว เข้าสู่ระบบด้วยอีเมลนี้เพื่อแก้ไข ดูยอดผู้เข้าชม หรือต่ออายุ
    </p>
    <a href="${data.dashboardUrl}"
       style="display:inline-block;background:#d97f11;color:#fff;font-size:14px;font-weight:700;padding:11px 26px;border-radius:10px;text-decoration:none">
      เข้าสู่แดชบอร์ด
    </a>`}
  </div>

  <div style="margin:22px 32px 0;padding-top:18px;border-top:1px solid #f1f5f9">
    <p style="font-size:13px;color:#64748b;margin:0;line-height:1.7">
      ${live
        ? `The SpacesMate team has listed "${title}" for you, as agreed. It is live now, free for 3 months until ${dateEn}, and tenants contact you directly.`
        : `The SpacesMate team has prepared a listing for "${title}", as agreed. It is saved as a draft for now.`}
      ${data.claimUrl
        ? 'We opened a SpacesMate account for you with this email: set a password any time to edit the listing, see its views and extend it.'
        : 'Sign in with this email to edit it, see its views or extend it.'}
    </p>
  </div>

  <div style="margin:18px 32px 28px;padding-top:18px;border-top:1px solid #f1f5f9">
    <p style="font-size:13px;color:#94a3b8;margin:0;line-height:1.75">
      หากคุณไม่ได้ตกลงให้เราลงประกาศ แจ้งเราได้ที่
      <a href="mailto:support@spacesmate.com" style="color:#048c73;text-decoration:none">support@spacesmate.com</a>
      หรือ LINE <strong style="color:#334155">@spacesmate</strong> เราจะลบประกาศและบัญชีให้ทันที<br>
      If you did not agree to this listing, tell us and we will remove it and the account straight away.
    </p>
  </div>`)

  return sendEmail([data.contactEmail], subject, html)
}

// ── 5. Package expired — listing now hidden ───────────────────────────────────

export async function sendPackageExpiredAlert(data: ExpiryEmailData): Promise<void> {
  if (!data.contactEmail) return
  const subject = await ownerSubject('expired')
  if (!subject) return

  const pkgLabel  = data.packageType ? (PACKAGE_LABEL[data.packageType] ?? data.packageType) : 'แพ็กเกจของคุณ'
  const expiryStr = new Date(data.expiresAt).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'long', day: 'numeric' })
  const renewLink = data.renewUrl ?? 'https://spacesmate.com/owner-dashboard'

  const html = layout(`
  <!-- Header -->
  <div style="background:#02402e;padding:30px 32px 26px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 10px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate</p>
    <h1 style="color:#fff;font-size:22px;font-weight:700;margin:0 0 6px;line-height:1.3">ประกาศของคุณพักไว้แล้ว</h1>
    <p style="color:rgba(255,255,255,0.72);font-size:14px;margin:0">ข้อมูลยังอยู่ครบ กดต่ออายุเพื่อให้กลับมาแสดง</p>
  </div>

  <!-- Alert banner -->
  <div style="background:#fef2f2;padding:14px 32px;border-bottom:1px solid #fecaca">
    <p style="font-size:13.5px;color:#991b1b;font-weight:600;margin:0">
      ${data.packageType === 'free' ? 'สิทธิ์' : 'แพ็กเกจ '}${pkgLabel} สิ้นสุดวันที่ ${expiryStr} — ประกาศพักไว้ ไม่แสดงบนเว็บ
    </p>
  </div>

  <!-- Body -->
  <div style="padding:24px 32px 0">
    ${data.listingTitle
      ? `<p style="font-size:14px;color:#334155;line-height:1.75;margin:0 0 12px">ประกาศ <strong style="color:#02402e">"${escHtml(data.listingTitle)}"</strong> ถูกซ่อนออกจากระบบค้นหาแล้ว ผู้เช่าจะไม่สามารถพบประกาศของคุณจนกว่าจะต่ออายุ</p>`
      : '<p style="font-size:14px;color:#334155;line-height:1.75;margin:0 0 12px">ประกาศของคุณถูกซ่อนออกจากระบบค้นหาแล้ว ผู้เช่าจะไม่สามารถพบประกาศของคุณจนกว่าจะต่ออายุ</p>'}
    <p style="font-size:14px;color:#334155;line-height:1.75;margin:0">
      ต่ออายุแพ็กเกจเพื่อให้ประกาศกลับมาแสดงทันที ข้อมูลทั้งหมดของคุณยังอยู่ครบถ้วน
    </p>
  </div>

  ${data.claimUrl ? claimNote() : ''}

  <!-- CTA -->
  <div style="padding:24px 32px 0;text-align:center">
    <a href="${data.claimUrl || renewLink}"
       style="display:inline-block;background:#02402e;color:#fff;font-size:14px;font-weight:700;padding:13px 32px;border-radius:10px;text-decoration:none">
      ${data.claimUrl ? 'ตั้งรหัสผ่านและต่ออายุ' : 'ต่ออายุประกาศ'}
    </a>
  </div>

  <!-- Reassurance -->
  <div style="margin:20px 32px 0;padding:16px 20px;background:#f8fafc;border-radius:12px">
    <p style="font-size:13px;color:#64748b;margin:0;line-height:1.7">
      ข้อมูลประกาศ รูปภาพ และรายละเอียดทั้งหมดยังคงอยู่ในระบบ — เพียงแค่ต่ออายุแพ็กเกจและประกาศจะกลับมาแสดงทันที
    </p>
  </div>

  ${data.planTip ? planTip() : ''}

  <!-- Support -->
  <div style="margin:22px 32px 28px;padding-top:20px;border-top:1px solid #f1f5f9">
    <p style="font-size:13px;color:#94a3b8;margin:0;line-height:1.75">
      ต้องการความช่วยเหลือ ติดต่อเราได้ที่<br>
      <a href="mailto:support@spacesmate.com" style="color:#048c73;text-decoration:none">support@spacesmate.com</a>
      &nbsp;·&nbsp; LINE: <strong style="color:#334155">@spacesmate</strong>
    </p>
  </div>`)

  await sendEmail(
    [data.contactEmail],
    subject,
    html
  )
}

// ── 6. Management enquiry — /manage lead form submission ─────────────────────

export interface ManagementEnquiryData {
  firstName: string
  lastName:  string
  email:     string
  phone:     string
  type:     string
  location: string
  channel:  string
  building?: string
  rooms?:    string
}

/** Lead form text is typed by the public, so it is escaped before going into the HTML email. */
function escHtml(v: string): string {
  return v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}

export async function sendManagementEnquiry(raw: ManagementEnquiryData): Promise<boolean> {
  const data = {
    firstName: escHtml(raw.firstName), lastName: escHtml(raw.lastName), email: escHtml(raw.email), phone: escHtml(raw.phone), type: escHtml(raw.type),
    location: escHtml(raw.location), channel: raw.channel, building: escHtml(raw.building ?? ''), rooms: escHtml(raw.rooms ?? ''),
  }
  const html = layout(`
  <!-- Header -->
  <div style="background:#02402e;padding:28px 32px 22px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 8px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate · Lead Alert</p>
    <h1 style="color:#fff;font-size:21px;font-weight:700;margin:0 0 6px;line-height:1.3">คำขอรับฝากบริหารทรัพย์ใหม่</h1>
    <p style="color:rgba(255,255,255,0.72);font-size:14px;margin:0">มีเจ้าของทรัพย์ส่งฟอร์มผ่าน /manage</p>
  </div>

  <!-- Lead details -->
  <div style="padding:28px 32px 0">
    <table style="width:100%;border-collapse:collapse">
      ${tableRow('ชื่อ', `<strong style="color:#02402e">${data.firstName}</strong>`)}
      ${tableRow('นามสกุล', `<strong style="color:#02402e">${data.lastName}</strong>`)}
      ${tableRow('เบอร์โทรศัพท์', `<strong style="color:#d97f11">${data.phone}</strong>`)}
      ${tableRow('อีเมล', `<a href="mailto:${data.email}" style="color:#048c73">${data.email}</a>`)}
      ${tableRow('ชื่ออาคาร / โครงการ', data.building || '—')}
      ${tableRow('ประเภทอาคาร', data.type)}
      ${tableRow('ทำเล', data.location || '—')}
      ${tableRow('จำนวนห้องโดยประมาณ', data.rooms || '—')}
      ${tableRow('ช่องทางติดต่อ', data.channel)}
    </table>
  </div>

  <!-- Action note -->
  <div style="margin:20px 32px 0;padding:16px 20px;background:#fff8f0;border-radius:12px;border:1px solid #f5ddb3">
    <p style="font-size:13px;color:#78350f;margin:0;line-height:1.7;font-weight:600">
      โทรกลับภายใน 24 ชั่วโมง — ${data.channel === 'LINE' ? 'ติดต่อผ่าน LINE' : data.channel === 'อีเมล' ? 'ติดต่อผ่านอีเมล' : 'โทรหาลูกค้า'}
    </p>
  </div>

  <!-- CTA -->
  <div style="padding:24px 32px 28px;text-align:center">
    <a href="https://spacesmate.com/dashboard"
       style="display:inline-block;background:#02402e;color:#fff;font-size:14px;font-weight:700;padding:13px 30px;border-radius:10px;text-decoration:none">
      เปิด Dashboard
    </a>
  </div>`,
  `<p style="font-size:12px;color:#94a3b8;margin:0">SpacesMate Management Lead · spacesmate.com/manage</p>`)

  return sendEmail(
    await getAlertEmails('manage'),
    `Lead ใหม่: ${raw.firstName} ${raw.lastName} (${raw.building ? raw.building + ' · ' : ''}${raw.type} · ${raw.location || 'ไม่ระบุทำเล'})`,
    html
  )
}

// ── 7. Contact / Investor-Partner enquiry ────────────────────────────────────

export interface ContactEnquiryData {
  name:    string
  phone:   string
  email:   string
  intent:  string   // 'นักลงทุน' | 'พันธมิตรธุรกิจ' | ''
  message: string
}

export async function sendContactEnquiry(data: ContactEnquiryData): Promise<boolean> {
  const html = layout(`
  <!-- Header -->
  <div style="background:#02402e;padding:28px 32px 22px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 8px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate · Contact Alert</p>
    <h1 style="color:#fff;font-size:21px;font-weight:700;margin:0 0 6px;line-height:1.3">ข้อความจากนักลงทุน / พันธมิตร</h1>
    <p style="color:rgba(255,255,255,0.72);font-size:14px;margin:0">ส่งผ่านฟอร์มหน้า /contact</p>
  </div>

  <!-- Details -->
  <div style="padding:28px 32px 0">
    <table style="width:100%;border-collapse:collapse">
      ${tableRow('ชื่อ-นามสกุล', `<strong style="color:#02402e">${data.name}</strong>`)}
      ${tableRow('เบอร์โทรศัพท์', `<strong style="color:#d97f11">${data.phone}</strong>`)}
      ${tableRow('อีเมล', data.email || '—')}
      ${tableRow('ประเภทความสนใจ', data.intent || '—')}
    </table>
  </div>

  <!-- Message -->
  ${data.message ? `
  <div style="margin:20px 32px 0;padding:16px 20px;background:#f0f7f4;border-radius:12px;border:1px solid #c6ddd7">
    <p style="font-size:12px;font-weight:700;color:#02402e;margin:0 0 8px;text-transform:uppercase;letter-spacing:1px">รายละเอียด</p>
    <p style="font-size:14px;color:#374151;margin:0;line-height:1.75;white-space:pre-wrap">${data.message}</p>
  </div>` : ''}

  <!-- CTA -->
  <div style="padding:24px 32px 28px;text-align:center">
    <a href="https://spacesmate.com/dashboard"
       style="display:inline-block;background:#02402e;color:#fff;font-size:14px;font-weight:700;padding:13px 30px;border-radius:10px;text-decoration:none">
      เปิด Dashboard
    </a>
  </div>`,
  `<p style="font-size:12px;color:#94a3b8;margin:0">SpacesMate Contact · spacesmate.com/contact</p>`)

  return sendEmail(
    await getAlertEmails('contact'),
    `Contact: ${data.name}${data.intent ? ` · ${data.intent}` : ''}`,
    html
  )
}

// ── 7. Welcome — after email confirmation ─────────────────────────────────────

export interface WelcomeEmailData {
  contactEmail: string
  contactName?: string | null
}

export async function sendWelcomeEmail(data: WelcomeEmailData): Promise<void> {
  if (!data.contactEmail) return

  const name = data.contactName ? `คุณ${data.contactName}` : 'คุณ'

  const html = layout(`
  <!-- Header -->
  <div style="background:#02402e;padding:30px 32px 26px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 10px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate</p>
    <h1 style="color:#fff;font-size:22px;font-weight:700;margin:0 0 6px;line-height:1.3">ยินดีต้อนรับ ${name}!</h1>
    <p style="color:rgba(255,255,255,0.72);font-size:14px;margin:0">บัญชีของคุณพร้อมใช้งานแล้ว</p>
  </div>

  <!-- Welcome banner -->
  <div style="background:#eaf6f1;padding:14px 32px;border-bottom:1px solid #c9eedd">
    <p style="font-size:13.5px;color:#02402e;font-weight:600;margin:0">
      ยืนยันอีเมลสำเร็จ — คุณพร้อมลงประกาศบน SpacesMate แล้ว
    </p>
  </div>

  <!-- Intro -->
  <div style="padding:24px 32px 0">
    <p style="font-size:14.5px;color:#334155;line-height:1.8;margin:0 0 20px">
      SpacesMate คือแพลตฟอร์มลงประกาศเช่าอสังหาริมทรัพย์ที่ช่วยให้เจ้าของทรัพย์ในกรุงเทพฯ เข้าถึงผู้เช่าที่ใช้งานจริงได้ง่ายและรวดเร็ว
    </p>
  </div>

  <!-- 3-step guide -->
  <div style="margin:0 32px;border:1.5px solid #e2e8f0;border-radius:12px;overflow:hidden">
    <div style="background:#f8fafc;padding:12px 20px;border-bottom:1px solid #e2e8f0">
      <p style="font-size:11px;font-weight:700;color:#94a3b8;margin:0;text-transform:uppercase;letter-spacing:.5px">เริ่มต้น 3 ขั้นตอน</p>
    </div>
    <div style="padding:18px 20px">
      <table style="width:100%;border-collapse:collapse">
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;vertical-align:top;width:32px">
            <span style="display:inline-block;background:#02402e;color:#fff;font-size:12px;font-weight:700;width:24px;height:24px;border-radius:50%;text-align:center;line-height:24px">1</span>
          </td>
          <td style="padding:10px 0 10px 12px;border-bottom:1px solid #f1f5f9">
            <p style="font-size:14px;font-weight:600;color:#1e293b;margin:0 0 3px">เลือกแพ็กเกจ</p>
            <p style="font-size:13px;color:#64748b;margin:0">Basic 1 เดือน · Standard 3 เดือน · Premium 12 เดือน</p>
          </td>
        </tr>
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;vertical-align:top">
            <span style="display:inline-block;background:#048c73;color:#fff;font-size:12px;font-weight:700;width:24px;height:24px;border-radius:50%;text-align:center;line-height:24px">2</span>
          </td>
          <td style="padding:10px 0 10px 12px;border-bottom:1px solid #f1f5f9">
            <p style="font-size:14px;font-weight:600;color:#1e293b;margin:0 0 3px">ลงประกาศ</p>
            <p style="font-size:13px;color:#64748b;margin:0">กรอกรายละเอียด เพิ่มรูปภาพ และตำแหน่งที่ตั้ง</p>
          </td>
        </tr>
        <tr>
          <td style="padding:10px 0;vertical-align:top">
            <span style="display:inline-block;background:#d97f11;color:#fff;font-size:12px;font-weight:700;width:24px;height:24px;border-radius:50%;text-align:center;line-height:24px">3</span>
          </td>
          <td style="padding:10px 0 10px 12px">
            <p style="font-size:14px;font-weight:600;color:#1e293b;margin:0 0 3px">รอผู้เช่าติดต่อ</p>
            <p style="font-size:13px;color:#64748b;margin:0">ประกาศของคุณจะแสดงบน spacesmate.com ทันที</p>
          </td>
        </tr>
      </table>
    </div>
  </div>

  <!-- CTA -->
  <div style="padding:24px 32px 0;text-align:center">
    <a href="https://spacesmate.com/list-your-property"
       style="display:inline-block;background:#048c73;color:#fff;font-size:15px;font-weight:700;padding:14px 36px;border-radius:10px;text-decoration:none">
      เริ่มลงประกาศ
    </a>
  </div>

  <!-- Support -->
  <div style="margin:22px 32px 28px;padding-top:20px;border-top:1px solid #f1f5f9">
    <p style="font-size:13px;color:#94a3b8;margin:0;line-height:1.75">
      มีคำถาม? ติดต่อเราได้ที่<br>
      <a href="mailto:support@spacesmate.com" style="color:#048c73;text-decoration:none">support@spacesmate.com</a>
      &nbsp;·&nbsp; LINE: <strong style="color:#334155">@spacesmate</strong>
    </p>
  </div>`)

  await sendEmail(
    [data.contactEmail],
    `ยินดีต้อนรับสู่ SpacesMate — เริ่มลงประกาศได้เลย`,
    html
  )
}

// ── Email code before first payment ────────────────────────────────────────────
//
// A 6-digit code rather than a link: owners from Facebook ads are inside the
// Facebook app's browser, and a link opens in a different browser where they
// are not signed in. A code is read in the mail app and typed back into the
// page they never left.
export async function sendEmailCode(to: string, code: string): Promise<boolean> {
  const html = layout(`
  <div style="background:#02402e;padding:28px 32px 24px">
    <p style="color:#d97f11;font-size:11px;font-weight:700;margin:0 0 10px;text-transform:uppercase;letter-spacing:1.5px">SpacesMate</p>
    <h1 style="color:#fff;font-size:21px;font-weight:700;margin:0;line-height:1.35">รหัสยืนยันอีเมลของคุณ</h1>
  </div>
  <div style="padding:26px 32px 8px">
    <p style="font-size:14.5px;color:#334155;line-height:1.8;margin:0 0 18px">กรอกรหัสนี้ในหน้าลงประกาศเพื่อยืนยันอีเมลก่อนเผยแพร่ รหัสใช้ได้ 15 นาที</p>
    <p style="font-size:34px;font-weight:700;letter-spacing:10px;color:#02402e;margin:0 0 18px;font-family:monospace">${code}</p>
    <p style="font-size:13px;color:#64748b;line-height:1.7;margin:0">Your SpacesMate confirmation code. It works for 15 minutes.<br>ถ้าคุณไม่ได้ขอรหัสนี้ ไม่ต้องทำอะไร</p>
  </div>`)
  return sendEmail([to], `รหัสยืนยัน SpacesMate: ${code}`, html)
}
