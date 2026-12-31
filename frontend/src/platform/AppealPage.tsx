import { ArrowLeft, MessageSquareQuote, Search, Send } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { call, json } from './help/api'
import { formatDateTime } from './help/helpContent'
import './help-center.css'

type Appeal = { reference: string; status: string; admin_response: string; created_at: string; reviewed_at: string | null }

const STATUS: Record<string, { label: string; tone: 'wait' | 'progress' | 'good' | 'bad'; help: string }> = {
  pending: { label: 'Waiting for review', tone: 'wait', help: 'Your appeal is in the queue. An administrator will review your account and moderation history.' },
  more_info: { label: 'More information needed', tone: 'progress', help: 'Read the message below. Once this appeal is closed you can submit a new one with the requested details.' },
  approved: { label: 'Approved', tone: 'good', help: 'Your appeal was approved. If access was restored you can sign in again now.' },
  rejected: { label: 'Not approved', tone: 'bad', help: 'Your appeal was reviewed and the restriction remains in place.' },
}

/** Public page at /appeal for members whose account is suspended, banned or restricted. */
export function AppealPage() {
  const [view, setView] = useState<'submit' | 'track'>('submit')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState<string | null>(null)
  const [appeal, setAppeal] = useState<Appeal | null>(null)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const result = await call<{ appeal: { reference: string } }>('/appeals', json({ username: username.trim(), email: email.trim(), message: message.trim() }))
      setSubmitted(result.appeal.reference)
      setReference(result.appeal.reference)
      setMessage('')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Your appeal could not be sent. Please try again.')
    } finally { setBusy(false) }
  }

  const track = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(''); setAppeal(null)
    try {
      const result = await call<{ appeal: Appeal }>('/appeals/status', json({ reference: reference.trim().toUpperCase(), email: email.trim() }))
      setAppeal(result.appeal)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Status is unavailable right now.')
    } finally { setBusy(false) }
  }

  const switchView = (next: 'submit' | 'track') => { setView(next); setError(''); setAppeal(null) }
  const meta = appeal ? STATUS[appeal.status] ?? { label: appeal.status, tone: 'wait' as const, help: '' } : null

  return (
    <main className="hc hcx hcx-public">
      <header className="hcx-top">
        <div className="hcx-top-inner">
          <a className="hcx-brand" href="/">
            <span className="hcx-mark" aria-hidden="true">k</span>
            <span>KikiChat <i aria-hidden="true">/</i> <em>Account appeal</em></span>
          </a>
          <a className="hcx-back" href="/"><ArrowLeft size={15} aria-hidden="true" /> Back to sign in</a>
        </div>
      </header>

      <div className="hcx-body">
        <nav className="hcx-tabs" aria-label="Appeal sections">
          <button type="button" className={view === 'submit' ? 'is-active' : undefined} aria-current={view === 'submit' ? 'true' : undefined} onClick={() => switchView('submit')}>Submit an appeal</button>
          <button type="button" className={view === 'track' ? 'is-active' : undefined} aria-current={view === 'track' ? 'true' : undefined} onClick={() => switchView('track')}>Track an appeal</button>
        </nav>

        <div className="hcx-view" key={view}>
          <section className="hcx-panel" aria-labelledby="appeal-heading">
            <div className="hcx-section-head">
              <div>
                <p className="hcx-kicker">{view === 'submit' ? 'Suspended, banned or restricted' : 'Appeal status'}</p>
                <h2 id="appeal-heading">{view === 'submit' ? <>Ask us to <em>review</em> your account.</> : <>Track your <em>appeal.</em></>}</h2>
                <p className="hcx-sub">
                  {view === 'submit'
                    ? 'Tell us what happened and why you think the restriction should be lifted. An administrator reviews your account and its moderation history, then replies by email.'
                    : 'Enter the AP- reference you received and the email registered on your account.'}
                </p>
              </div>
            </div>

            {view === 'submit' && submitted ? (
              <div className="hcx-note" role="status">
                <MessageSquareQuote size={18} aria-hidden="true" />
                <div>
                  <span>Appeal received</span>
                  <p>Your reference is <strong>{submitted}</strong>. Keep it to track your appeal. We will email you when an administrator responds.</p>
                  <button type="button" className="hcx-btn hcx-btn--ghost" onClick={() => switchView('track')}>Track this appeal</button>
                </div>
              </div>
            ) : view === 'submit' ? (
              <form className="hcx-track-form" onSubmit={(event) => void submit(event)}>
                <label className="hcx-field"><span>Username</span><input required value={username} onChange={(event) => setUsername(event.target.value)} placeholder="@yourname" autoComplete="username" spellCheck={false} /></label>
                <label className="hcx-field"><span>Email registered on the account</span><input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" /></label>
                <label className="hcx-field" style={{ gridColumn: '1 / -1' }}>
                  <span>Your appeal</span>
                  <textarea required rows={6} minLength={20} maxLength={3000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Explain what happened and why the restriction should be reviewed (at least 20 characters)." />
                </label>
                <button type="submit" className="hcx-btn hcx-btn--primary" disabled={busy || message.trim().length < 20}><Send size={15} aria-hidden="true" /> {busy ? 'Sending…' : 'Submit appeal'}</button>
              </form>
            ) : (
              <form className="hcx-track-form" onSubmit={(event) => void track(event)}>
                <label className="hcx-field"><span>Reference number</span><input required value={reference} onChange={(event) => setReference(event.target.value)} placeholder="AP-1A2B3C4D" autoCapitalize="characters" autoComplete="off" spellCheck={false} /></label>
                <label className="hcx-field"><span>Email on the account</span><input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" /></label>
                <button type="submit" className="hcx-btn hcx-btn--primary" disabled={busy}><Search size={15} aria-hidden="true" /> {busy ? 'Checking…' : 'Check status'}</button>
              </form>
            )}

            {error && <p className="hcx-error" role="alert">{error}</p>}

            {appeal && meta && (
              <article className="hcx-track-card" aria-live="polite">
                <header className="hcx-track-head">
                  <div><span className="hcx-side-label">Reference number</span><strong className="hcx-track-ref">{appeal.reference}</strong></div>
                  <span className="hcx-status" data-tone={meta.tone}>{meta.label}</span>
                </header>
                {meta.help && <p className="hcx-track-help">{meta.help}</p>}
                {appeal.admin_response && (
                  <div className="hcx-note">
                    <MessageSquareQuote size={18} aria-hidden="true" />
                    <div><span>Message from the KikiChat team</span><p>{appeal.admin_response}</p></div>
                  </div>
                )}
                <dl className="hcx-factlist">
                  <div><dt>Submitted</dt><dd>{formatDateTime(appeal.created_at)}</dd></div>
                  <div><dt>Reviewed</dt><dd>{appeal.reviewed_at ? formatDateTime(appeal.reviewed_at) : 'Not yet'}</dd></div>
                </dl>
              </article>
            )}
          </section>
        </div>
      </div>

      <footer className="hcx-foot">
        <span>KikiChat Account Appeals</span>
        <span>We never ask for your password or verification codes.</span>
      </footer>
    </main>
  )
}
