import { useState, type FormEvent } from 'react'
import { KeyRound, MailCheck, ShieldCheck } from 'lucide-react'
import { request } from '../api'
import type { AdminIdentity, AdminRole } from '../types'
import { PageTitle } from './shared'

type Step = 'request' | 'verify' | 'complete' | 'done'

export function AccountPage({ identity, onLogout }: { identity: AdminIdentity; role: AdminRole; onLogout: () => void }) {
  const [step, setStep] = useState<Step>('request')
  const [code, setCode] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const email = identity.email ?? ''

  const perform = async (event: FormEvent, action: () => Promise<void>) => {
    event.preventDefault()
    setBusy(true)
    setNotice('')
    try { await action() }
    catch (error) { setNotice(error instanceof Error ? error.message : 'The security request failed.') }
    finally { setBusy(false) }
  }

  return <>
    <PageTitle title="Account & password" description="Manage this administrator account through KikiChat’s existing email OTP password-reset service. The reset token remains in memory and is never persisted." />
    <section className="content-grid">
      <article className="panel">
        <div className="panel-head"><div><h2>Signed-in account</h2><p>Identity verified by the backend on each admin request.</p></div><span className="metric-icon"><ShieldCheck size={16} /></span></div>
        <div className="mini-list"><div className="mini-row"><span>Email</span><strong>{email || 'Not returned by the authentication API'}</strong></div><div className="mini-row"><span>Role</span><strong>{identity.role?.replaceAll('_', ' ')}</strong></div></div>
      </article>
      <article className="panel">
        <div className="panel-head"><div><h2>Change password</h2><p>A one-time code is sent to your registered email.</p></div><span className="metric-icon"><KeyRound size={16} /></span></div>
        {step === 'request' && <form onSubmit={(event) => void perform(event, async () => { await request('/auth/forgot-password', undefined, { method: 'POST', body: JSON.stringify({ email }) }); setStep('verify'); setNotice('If this account is eligible, a reset code has been sent.') })}>
          <p className="panel-description">Reset destination: <strong>{email || 'Unavailable'}</strong>. The API response does not reveal whether an address is registered.</p>
          <div className="form-actions"><button className="button button-primary" type="submit" disabled={busy || !email}><MailCheck size={14} /> {busy ? 'Requesting code…' : 'Send reset code'}</button></div>
        </form>}
        {step === 'verify' && <form className="form-grid" onSubmit={(event) => void perform(event, async () => { const result = await request<{ resetToken: string }>('/auth/verify-reset-otp', undefined, { method: 'POST', body: JSON.stringify({ email, code }) }); setResetToken(result.resetToken); setStep('complete') })}>
          <label className="form-field full">Six-digit email code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} minLength={6} pattern="[0-9]{6}" required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
          <div className="form-actions full"><button className="button button-primary" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Checking code…' : 'Verify code'}</button><button className="button button-ghost" type="button" onClick={() => { setStep('request'); setCode(''); setNotice('') }}>Start over</button></div>
        </form>}
        {step === 'complete' && <form className="form-grid" onSubmit={(event) => void perform(event, async () => { if (password.length < 12) throw new Error('Use at least 12 characters for the new password.'); if (password !== confirmPassword) throw new Error('The passwords do not match.'); await request('/auth/complete-password-reset', undefined, { method: 'POST', body: JSON.stringify({ email, resetToken, password }) }); setStep('done'); setResetToken(''); setPassword(''); setConfirmPassword('') })}>
          <label className="form-field">New password<input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <label className="form-field">Confirm password<input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
          <div className="form-actions full"><button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Saving password…' : 'Change password'}</button></div>
        </form>}
        {step === 'done' && <div className="empty-state"><ShieldCheck size={22} /><strong>Password changed</strong><p>Sign out and sign in again using the new password.</p><button className="button button-primary" onClick={onLogout}>Sign out securely</button></div>}
        {notice && <p className="notice-line is-accent" role="status">{notice}</p>}
      </article>
    </section>
  </>
}
