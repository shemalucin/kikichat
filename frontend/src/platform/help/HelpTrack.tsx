import { Clock, Info, MessageSquareQuote, Search, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { call, json } from './api'
import { formatDate, formatDateTime, REPORT_MINIMUM_DAYS, reportEarliestDate } from './helpContent'

type Report = { reference: string; status: string; admin_note: string; created_at: string; updated_at: string }
type Seed = { id: number; reference: string; email: string } | null
type Tone = 'wait' | 'progress' | 'good' | 'bad'

const STATUS: Record<string, { label: string; tone: Tone; help: string }> = {
  submitted: {
    label: 'Submitted — awaiting review',
    tone: 'wait',
    help: 'Your report is in the queue. An administrator has not reviewed it yet.',
  },
  in_review: {
    label: 'In review',
    tone: 'progress',
    help: 'An administrator is checking your information and documents.',
  },
  more_info: {
    label: 'More information needed',
    tone: 'wait',
    help: 'Read the administrator’s message below, then submit a new report that includes your reference number and the requested details.',
  },
  approved: {
    label: 'Approved',
    tone: 'good',
    help: 'Your identity was verified. Check the message below and your account email for the next steps.',
  },
  rejected: {
    label: 'Rejected',
    tone: 'bad',
    help: 'This report was not approved. Read the administrator’s message below for the reason.',
  },
}

const statusMeta = (status: string) =>
  STATUS[status] ?? { label: status.replaceAll('_', ' '), tone: 'wait' as Tone, help: '' }

function daysSince(date: string) {
  return Math.max(0, Math.floor((Date.now() - Date.parse(date)) / 86_400_000))
}

type Props = {
  seed?: Seed
  onAskAi?: (question: string) => void
}

export function HelpTrack({ seed, onAskAi }: Props) {
  const [reference, setReference] = useState('')
  const [email, setEmail] = useState('')
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lastSeed = useRef(0)

  const lookup = async (referenceValue = reference, emailValue = email) => {
    const referenceClean = referenceValue.trim().toUpperCase()
    const emailClean = emailValue.trim().toLowerCase()
    setReport(null)
    setError('')
    if (!referenceClean || !/^\S+@\S+\.\S+$/.test(emailClean)) {
      setError('Enter the reference number from your report and the email you used.')
      return
    }
    setBusy(true)
    try {
      const response = await call<{ report: Report }>(
        '/recovery/status',
        json({ reference: referenceClean, email: emailClean }),
      )
      setReport(response.report)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Status is unavailable just now. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!seed || seed.id === lastSeed.current) return
    lastSeed.current = seed.id
    setReference(seed.reference)
    setEmail(seed.email)
    void lookup(seed.reference, seed.email)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed])

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void lookup()
  }

  const meta = report ? statusMeta(report.status) : null
  const days = report ? daysSince(report.created_at) : 0

  return (
    <section className="hcx-panel hcx-track" aria-labelledby="hcx-track-heading">
      <div className="hcx-section-head">
        <div>
          <p className="hcx-kicker">Report status</p>
          <h2 id="hcx-track-heading">
            Track your <em>report.</em>
          </h2>
          <p className="hcx-sub">
            Enter the reference number from your report and the email you used. You’ll see the submission date, current
            status and any message from the administrator.
          </p>
        </div>
      </div>

      <form className="hcx-track-form" onSubmit={submit} noValidate>
        <label className="hcx-field">
          <span>Reference number</span>
          <input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="KC-1A2B3C"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label className="hcx-field">
          <span>Email on the report</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
          />
        </label>
        <button type="submit" className="hcx-btn hcx-btn--primary" disabled={busy}>
          <Search size={15} aria-hidden="true" /> {busy ? 'Checking…' : 'Check status'}
        </button>
      </form>

      {error && (
        <p className="hcx-error" role="alert">
          {error}
        </p>
      )}

      {report && meta && (
        <article className="hcx-track-card" aria-live="polite">
          <header className="hcx-track-head">
            <div>
              <span className="hcx-side-label">Reference number</span>
              <strong className="hcx-track-ref">{report.reference}</strong>
            </div>
            <span className="hcx-status" data-tone={meta.tone}>
              {meta.label}
            </span>
          </header>

          {meta.help && <p className="hcx-track-help">{meta.help}</p>}

          {report.admin_note && (
            <div className="hcx-note">
              <MessageSquareQuote size={18} aria-hidden="true" />
              <div>
                <span>Message from the administrator</span>
                <p>{report.admin_note}</p>
              </div>
            </div>
          )}

          <dl className="hcx-factlist">
            <div>
              <dt>Submitted</dt>
              <dd>{formatDateTime(report.created_at)}</dd>
            </div>
            <div>
              <dt>Last update</dt>
              <dd>{formatDateTime(report.updated_at)}</dd>
            </div>
            <div>
              <dt>Expected response period</dt>
              <dd>
                At least {REPORT_MINIMUM_DAYS} days — earliest around{' '}
                {formatDate(reportEarliestDate(report.created_at))}
              </dd>
            </div>
            <div>
              <dt>Waiting time</dt>
              <dd>
                <Clock size={14} aria-hidden="true" />{' '}
                {days === 0 ? 'Submitted today' : days === 1 ? '1 day since submission' : `${days} days since submission`}
              </dd>
            </div>
          </dl>

          <p className="hcx-notice">
            <Info size={17} aria-hidden="true" />
            <span>
              The {REPORT_MINIMUM_DAYS}-day period is an <strong>estimated minimum</strong>, not a guaranteed resolution
              deadline. Reviews can take longer when more checks are needed.
            </span>
          </p>

          <div className="hcx-wait">
            <h4>What to do while you wait</h4>
            <ul>
              <li>Keep your reference number safe and never share your password with anyone.</li>
              <li>
                If you still have access to the account email, you can reset your password yourself with “Forgot
                password?” on the sign-in screen.
              </li>
              <li>Watch your email and in-app notifications — we notify you when an administrator responds.</li>
              <li>Check back here any time — this page always shows the latest status and message.</li>
            </ul>
          </div>

          {onAskAi && (
            <div className="hcx-form-actions">
              <button
                type="button"
                className="hcx-btn hcx-btn--ghost"
                onClick={() =>
                  onAskAi(
                    `What does the status "${meta.label}" mean for my account report ${report.reference}, and what should I do next?`,
                  )
                }
              >
                <Sparkles size={15} aria-hidden="true" /> Ask KIKI AI about this status
              </button>
            </div>
          )}
        </article>
      )}
    </section>
  )
}
