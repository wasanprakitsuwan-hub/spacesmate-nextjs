'use client'

import { useEffect, useState } from 'react'
import { createBrowserClient } from '@/lib/supabase'
import { AUTH_T, type Locale } from '@/lib/auth-i18n'
import { localeHref } from '@/lib/routes-i18n'
import TermsTick from '@/components/auth/TermsTick'

/**
 * /claim?t=<token>: an owner the admin listed for sets a password (lib/owner-claim).
 *
 * The link is the proof: no sign-in first. On success the page signs in with
 * the new password and goes to `next` (the extend checkout, from a reminder
 * email) or the owner dashboard.
 */
const INP: React.CSSProperties = {
  width: '100%', padding: '13px 16px', borderRadius: 12,
  border: '1.5px solid #e2e8f0', fontSize: 16, fontFamily: 'inherit',
  outline: 'none', background: '#fff', boxSizing: 'border-box',
}
const LBL: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 6 }

type Phase = 'checking' | 'ready' | 'saving' | 'done' | 'invalid' | 'used' | 'expired'

function safeNext(v: string | null): string | null {
  return v && v.startsWith('/') && !v.startsWith('//') && !v.includes('\\') ? v : null
}

export default function ClaimAccountBody({ locale = 'th' }: { locale?: Locale }) {
  const t = AUTH_T[locale]
  const [phase, setPhase] = useState<Phase>('checking')
  const [token, setToken] = useState('')
  const [next, setNext] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [pwd, setPwd] = useState('')
  const [pwd2, setPwd2] = useState('')
  const [show, setShow] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [marketing, setMarketing] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const tk = q.get('t') ?? ''
    setToken(tk)
    setNext(safeNext(q.get('next')))
    if (!tk) { setPhase('invalid'); return }
    fetch(`/api/auth/claim?t=${encodeURIComponent(tk)}`)
      .then(r => r.json())
      .then(d => {
        if (d.ok) { setEmail(d.email); setPhase('ready') }
        else setPhase(d.error === 'used' ? 'used' : d.error === 'expired' ? 'expired' : 'invalid')
      })
      .catch(() => setPhase('invalid'))
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!pwd || !pwd2) { setError(t.needBothFields); return }
    if (pwd !== pwd2) { setError(t.pwdMismatch); return }
    if (pwd.length < 8) { setError(t.pwdTooShort); return }
    if (!accepted) { setError(t.acceptRequired); return }
    setPhase('saving'); setError('')
    try {
      const res = await fetch('/api/auth/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: pwd, accepted, marketing }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (d.error === 'used' || d.error === 'expired' || d.error === 'invalid') { setPhase(d.error); return }
        setError(d.error === 'too_many' ? t.claimTooMany : (d.message || t.genericError))
        setPhase('ready'); return
      }
      setPhase('done')
      const supabase = createBrowserClient()
      await supabase.auth.signInWithPassword({ email: d.email || email, password: pwd })
      window.location.href = next ?? localeHref('/owner-dashboard', locale)
    } catch {
      setError(t.genericError)
      setPhase('ready')
    }
  }

  const dead = phase === 'invalid' || phase === 'used' || phase === 'expired'

  return (
    <div style={{ minHeight: '100vh', background: '#f8faf9', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: "'Prompt', -apple-system, sans-serif" }}>
      <div style={{ background: '#fff', borderRadius: 20, padding: '32px 28px', maxWidth: 440, width: '100%', boxShadow: '0 8px 40px -10px rgba(2,64,46,0.14)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: '#02402e', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ color: '#d97f11', fontWeight: 800, fontSize: 18 }}>S</span>
          </div>
          <span style={{ fontWeight: 700, fontSize: 17, color: '#02402e' }}>SpacesMate</span>
        </div>

        {phase === 'checking' && (
          <p style={{ fontSize: 14, color: '#64748b', margin: 0, textAlign: 'center', padding: '20px 0' }}>{t.checkingLink}</p>
        )}

        {dead && (
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700, color: '#02402e', margin: '0 0 8px' }}>
              {phase === 'used' ? t.claimUsed : phase === 'expired' ? t.claimExpired : t.claimInvalid}
            </h1>
            <p style={{ fontSize: 14, color: '#475569', lineHeight: 1.7, margin: '0 0 20px' }}>{t.claimDeadSub}</p>
            <a href={localeHref('/login', locale)} style={{ display: 'block', textAlign: 'center', padding: 14, borderRadius: 14, background: '#02402e', color: '#fff', fontSize: 15, fontWeight: 700, textDecoration: 'none' }}>
              {t.claimToLogin}
            </a>
          </div>
        )}

        {phase === 'done' && (
          <div style={{ textAlign: 'center', padding: '16px 0' }}>
            <p style={{ fontSize: 17, fontWeight: 700, color: '#02402e', margin: '0 0 6px' }}>{t.claimOk}</p>
            <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>{t.claimOkSub}</p>
          </div>
        )}

        {(phase === 'ready' || phase === 'saving') && (
          <form onSubmit={submit}>
            <h1 style={{ fontSize: 21, fontWeight: 700, color: '#02402e', margin: '0 0 6px' }}>{t.claimTitle}</h1>
            <p style={{ fontSize: 13.5, color: '#64748b', lineHeight: 1.65, margin: '0 0 20px' }}>{t.claimSub}</p>

            <div style={{ marginBottom: 16 }}>
              <span style={LBL}>{t.claimEmail}</span>
              <div style={{ ...INP, background: '#f4f6f5', color: '#334155', wordBreak: 'break-all' }}>{email}</div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={LBL} htmlFor="claim-pwd">{t.newPwd}</label>
              <input id="claim-pwd" style={INP} type={show ? 'text' : 'password'} value={pwd} autoComplete="new-password"
                onChange={e => { setPwd(e.target.value); setError('') }} placeholder={t.min8} autoFocus />
            </div>
            <div style={{ marginBottom: 8 }}>
              <label style={LBL} htmlFor="claim-pwd2">{t.confirmNewPwd}</label>
              <input id="claim-pwd2" style={INP} type={show ? 'text' : 'password'} value={pwd2} autoComplete="new-password"
                onChange={e => { setPwd2(e.target.value); setError('') }} placeholder={t.repeatPwd} />
            </div>
            <button type="button" onClick={() => setShow(s => !s)}
              style={{ background: 'none', border: 'none', padding: 0, margin: '0 0 18px', color: '#048c73', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
              {show ? t.claimHide : t.claimShow}
            </button>

            <div style={{ marginBottom: 18 }}>
              <TermsTick locale={locale} accepted={accepted} onAccepted={v => { setAccepted(v); setError('') }} marketing={marketing} onMarketing={setMarketing} />
            </div>

            {error && (
              <div role="alert" style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, padding: '10px 12px', color: '#b91c1c', fontSize: 13, marginBottom: 16 }}>
                {error}
              </div>
            )}

            <button type="submit" disabled={phase === 'saving'}
              style={{ width: '100%', padding: 14, borderRadius: 14, border: 'none', background: phase === 'saving' ? '#94a3b8' : '#02402e', color: '#fff', fontSize: 15, fontWeight: 700, cursor: phase === 'saving' ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }}>
              {phase === 'saving' ? t.claimSaving : t.claimBtn}
            </button>

            <p style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.6, margin: '16px 0 0', textAlign: 'center' }}>{t.claimNotMine}</p>
          </form>
        )}
      </div>
    </div>
  )
}
