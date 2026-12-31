import { EmojiField } from '../../emoji/EmojiField'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ImagePlus,
  Info,
  LockKeyhole,
  Pencil,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ApiClientError, call, json } from './api'
import { formatDate, formatDateTime, REPORT_MINIMUM_DAYS, reportEarliestDate } from './helpContent'

type Step = 1 | 2 | 3
type Details = { email: string; phone: string; username: string; details: string }
type Errors = Partial<Record<keyof Details | 'id' | 'selfie', string>>
type Submitted = { reference: string; emailed: boolean; submittedAt: string; email: string }

type Props = {
  onTrack?: (reference: string, email: string) => void
  onAskAi?: (question: string) => void
}

const EMPTY: Details = { email: '', phone: '', username: '', details: '' }
const ACCEPTED_IMAGES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

function validateStep1(values: Details): Errors {
  const errors: Errors = {}
  if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) errors.email = 'Enter the email address registered on the account.'
  if (!/^\+?[0-9 ()-]{7,20}$/.test(values.phone.trim())) errors.phone = 'Enter the phone number on the account (7–20 digits).'
  if (!/^@?[a-z0-9._]{3,30}$/i.test(values.username.trim())) errors.username = 'Usernames are 3–30 letters, numbers, periods or underscores.'
  if (values.details.trim().length < 30) errors.details = 'Add at least 30 characters so administrators can verify the account is yours.'
  return errors
}

function UploadField(props: {
  name: 'idDocument' | 'selfie'
  label: string
  hint: string
  file: File | null
  preview: string
  error?: string
  capture?: boolean
  onPick: (file: File | null) => void
}) {
  const inputId = `hcx-file-${props.name}`
  return (
    <div className={`hcx-upload${props.error ? ' has-error' : ''}`}>
      <input
        id={inputId}
        className="hcx-upload-input"
        type="file"
        accept={ACCEPTED_IMAGES.join(',')}
        capture={props.capture ? 'user' : undefined}
        onChange={(event) => {
          props.onPick(event.target.files?.[0] ?? null)
          event.target.value = ''
        }}
      />
      <label htmlFor={inputId} className="hcx-upload-zone">
        {props.preview ? (
          <img src={props.preview} alt={`Preview of ${props.label.toLowerCase()}`} />
        ) : (
          <span className="hcx-upload-icon" aria-hidden="true">
            <ImagePlus size={22} />
          </span>
        )}
        <span className="hcx-upload-title">{props.file ? props.file.name : props.label}</span>
        <span className="hcx-upload-hint">
          {props.file ? `${Math.max(1, Math.round(props.file.size / 1024))} KB · Choose another image` : props.hint}
        </span>
      </label>
      {props.error && (
        <small className="hcx-fielderror" role="alert">
          {props.error}
        </small>
      )}
    </div>
  )
}

export function HelpReport({ onTrack, onAskAi }: Props) {
  const [step, setStep] = useState<Step>(1)
  const [values, setValues] = useState<Details>(EMPTY)
  const [token, setToken] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [idFile, setIdFile] = useState<File | null>(null)
  const [selfieFile, setSelfieFile] = useState<File | null>(null)
  const [consent, setConsent] = useState(false)
  const [submitted, setSubmitted] = useState<Submitted | null>(null)
  const rootRef = useRef<HTMLElement>(null)

  const idPreview = useMemo(() => (idFile ? URL.createObjectURL(idFile) : ''), [idFile])
  const selfiePreview = useMemo(() => (selfieFile ? URL.createObjectURL(selfieFile) : ''), [selfieFile])
  useEffect(() => () => { if (idPreview) URL.revokeObjectURL(idPreview) }, [idPreview])
  useEffect(() => () => { if (selfiePreview) URL.revokeObjectURL(selfiePreview) }, [selfiePreview])

  const goTo = (next: Step) => {
    setStep(next)
    setError('')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.requestAnimationFrame(() => rootRef.current?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' }))
  }

  const fail = (failure: unknown) => {
    if (failure instanceof ApiClientError) {
      if (failure.fields) setErrors(failure.fields as Errors)
      if (failure.code === 'step1_required') {
        goTo(1)
        setError(failure.message)
        return
      }
      setError(failure.message)
      return
    }
    setError(failure instanceof Error ? failure.message : 'Something went wrong. Please try again.')
  }

  const setField = (key: keyof Details, value: string) => {
    setValues((current) => ({ ...current, [key]: value }))
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const continueToStep2 = async (event: FormEvent) => {
    event.preventDefault()
    const found = validateStep1(values)
    setErrors(found)
    if (Object.values(found).some(Boolean)) {
      setError('Check the highlighted fields to continue.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const response = await call<{ token: string }>(
        '/recovery/step1',
        json({
          email: values.email.trim(),
          phone: values.phone.trim(),
          username: values.username.trim(),
          details: values.details.trim(),
        }),
      )
      setToken(response.token)
      goTo(2)
    } catch (failure) {
      fail(failure)
    } finally {
      setBusy(false)
    }
  }

  const pickImage = (kind: 'id' | 'selfie', file: File | null) => {
    setErrors((current) => ({ ...current, [kind]: undefined }))
    if (!file) return
    if (!ACCEPTED_IMAGES.includes(file.type)) {
      setErrors((current) => ({ ...current, [kind]: 'Choose a JPG, PNG or WebP image.' }))
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setErrors((current) => ({ ...current, [kind]: 'Choose an image smaller than 5 MB.' }))
      return
    }
    if (kind === 'id') setIdFile(file)
    else setSelfieFile(file)
  }

  const submitReport = async (event: FormEvent) => {
    event.preventDefault()
    if (!idFile || !selfieFile) {
      setError('Upload both your ID document and a clear photo of yourself.')
      return
    }
    if (!consent) {
      setError('Confirm your information and agree to the identity check to continue.')
      return
    }
    const form = new FormData()
    form.append('email', values.email.trim())
    form.append('phone', values.phone.trim())
    form.append('username', values.username.trim())
    form.append('details', values.details.trim())
    form.append('token', token)
    form.append('consent', 'yes')
    form.append('idDocument', idFile)
    form.append('selfie', selfieFile)
    setBusy(true)
    setError('')
    try {
      const response = await call<{ reference: string; emailed: boolean; minimumDays: number }>('/recovery/submit', {
        method: 'POST',
        body: form,
      })
      setSubmitted({
        reference: response.reference,
        emailed: response.emailed,
        submittedAt: new Date().toISOString(),
        email: values.email.trim(),
      })
      goTo(3)
    } catch (failure) {
      fail(failure)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section ref={rootRef} className="hcx-panel hcx-report" aria-labelledby="hcx-report-heading">
      <div className="hcx-section-head">
        <div>
          <p className="hcx-kicker">Account help</p>
          <h2 id="hcx-report-heading">
            Report an <em>account problem.</em>
          </h2>
          <p className="hcx-sub">
            Lost access to your account or email, or think someone took it over? Send a secure report to KikiChat
            administrators. Verification takes two short steps, and review takes at least {REPORT_MINIMUM_DAYS} days.
          </p>
        </div>
      </div>

      <ol className="hcx-steps" aria-label="Report progress">
        <li aria-current={step === 1 ? 'step' : undefined} data-done={step > 1}>
          <span aria-hidden="true">{step > 1 ? <Check size={15} /> : '1'}</span>
          <div>
            <strong>Account information</strong>
            <small>Tell us which account</small>
          </div>
        </li>
        <li aria-current={step === 2 ? 'step' : undefined} data-done={step > 2}>
          <span aria-hidden="true">{step > 2 ? <Check size={15} /> : '2'}</span>
          <div>
            <strong>Identity verification</strong>
            <small>Upload your ID and photo</small>
          </div>
        </li>
        <li aria-current={step === 3 ? 'step' : undefined}>
          <span aria-hidden="true">3</span>
          <div>
            <strong>Submitted</strong>
            <small>Wait for the review</small>
          </div>
        </li>
      </ol>

      {onAskAi && step !== 3 && (
        <aside className="hcx-ai-tip">
          <Sparkles size={17} aria-hidden="true" />
          <p>
            <strong>Not sure what to include?</strong> KIKI AI can explain each step and the waiting period.{' '}
            <button
              type="button"
              className="hcx-linkbtn"
              onClick={() => onAskAi('How does the account recovery report work, and what information do I need to provide?')}
            >
              Ask KIKI AI
            </button>
          </p>
        </aside>
      )}

      {error && (
        <p className="hcx-error" role="alert">
          {error}
        </p>
      )}

      {step === 1 && (
        <form className="hcx-form" onSubmit={continueToStep2} noValidate>
          <p className="hcx-notice">
            <LockKeyhole size={17} aria-hidden="true" />
            <span>
              <strong>We never ask for your password.</strong> Enter only the details below. If anyone asks for your
              password or verification code, stop and report it.
            </span>
          </p>

          <div className="hcx-grid2">
            <label className="hcx-field">
              <span>Previously registered email</span>
              <input
                id="hcx-r-email"
                name="email"
                type="email"
                autoComplete="email"
                value={values.email}
                onChange={(event) => setField('email', event.target.value)}
                placeholder="you@example.com"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'hcx-err-email' : undefined}
              />
              {errors.email && (
                <small id="hcx-err-email" className="hcx-fielderror">
                  {errors.email}
                </small>
              )}
            </label>

            <label className="hcx-field">
              <span>Phone number on the account</span>
              <input
                id="hcx-r-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                value={values.phone}
                onChange={(event) => setField('phone', event.target.value)}
                placeholder="+250 7xx xxx xxx"
                aria-invalid={Boolean(errors.phone)}
                aria-describedby={errors.phone ? 'hcx-err-phone' : undefined}
              />
              {errors.phone && (
                <small id="hcx-err-phone" className="hcx-fielderror">
                  {errors.phone}
                </small>
              )}
            </label>

            <label className="hcx-field">
              <span>Username</span>
              <input
                id="hcx-r-username"
                name="username"
                value={values.username}
                onChange={(event) => setField('username', event.target.value)}
                placeholder="@username"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={Boolean(errors.username)}
                aria-describedby={errors.username ? 'hcx-err-username' : undefined}
              />
              {errors.username && (
                <small id="hcx-err-username" className="hcx-fielderror">
                  {errors.username}
                </small>
              )}
            </label>

            <label className="hcx-field hcx-field--wide">
              <span>Account verification information</span>
              <EmojiField><textarea
                id="hcx-r-details"
                name="details"
                rows={4}
                maxLength={2000}
                value={values.details}
                onChange={(event) => setField('details', event.target.value)}
                placeholder="For example: when you joined, your recent posts, the people you follow and what happened to your account."
                aria-invalid={Boolean(errors.details)}
                aria-describedby={errors.details ? 'hcx-err-details' : 'hcx-hint-details'}
              /></EmojiField>
              {errors.details ? (
                <small id="hcx-err-details" className="hcx-fielderror">
                  {errors.details}
                </small>
              ) : (
                <small id="hcx-hint-details" className="hcx-hint">
                  At least 30 characters. This helps administrators confirm the account is yours.
                </small>
              )}
            </label>
          </div>

          <div className="hcx-form-actions">
            <button type="submit" className="hcx-btn hcx-btn--primary" disabled={busy}>
              {busy ? 'Checking your details…' : 'Continue to identity verification'}{' '}
              {!busy && <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </div>
        </form>
      )}

      {step === 2 && (
        <form className="hcx-form" onSubmit={submitReport} noValidate>
          <div className="hcx-summary">
            <div>
              <span>Email</span>
              <strong>{values.email.trim()}</strong>
            </div>
            <div>
              <span>Phone</span>
              <strong>{values.phone.trim()}</strong>
            </div>
            <div>
              <span>Username</span>
              <strong>@{values.username.trim().replace(/^@/, '')}</strong>
            </div>
            <button type="button" className="hcx-linkbtn" onClick={() => goTo(1)}>
              <Pencil size={13} aria-hidden="true" /> Edit Step 1
            </button>
          </div>

          <p className="hcx-notice">
            <ShieldCheck size={17} aria-hidden="true" />
            <span>
              <strong>Your documents stay private.</strong> Only KikiChat administrators can view them, and they are
              deleted once a decision is made.
            </span>
          </p>

          <div className="hcx-grid2">
            <UploadField
              name="idDocument"
              label="Valid identification document"
              hint="Passport, national ID or driver’s licence — JPG, PNG or WebP up to 5 MB."
              file={idFile}
              preview={idPreview}
              error={errors.id}
              onPick={(file) => pickImage('id', file)}
            />
            <UploadField
              name="selfie"
              label="Clear photograph of yourself"
              hint="A recent photo of your face — JPG, PNG or WebP up to 5 MB."
              file={selfieFile}
              preview={selfiePreview}
              error={errors.selfie}
              capture
              onPick={(file) => pickImage('selfie', file)}
            />
          </div>

          <label className="hcx-consent">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span>
              I confirm the information in Step 1 is accurate, and I agree that KikiChat administrators may view my ID
              document and photo to verify my identity.
            </span>
          </label>

          <div className="hcx-form-actions">
            <button
              type="submit"
              className="hcx-btn hcx-btn--primary"
              disabled={busy || !idFile || !selfieFile || !consent}
            >
              {busy ? 'Submitting your report…' : 'Submit report securely'} {!busy && <Send size={15} aria-hidden="true" />}
            </button>
            <button type="button" className="hcx-btn hcx-btn--ghost" disabled={busy} onClick={() => goTo(1)}>
              <ArrowLeft size={15} aria-hidden="true" /> Back to Step 1
            </button>
          </div>
        </form>
      )}

      {step === 3 && submitted && (
        <div className="hcx-done">
          <span className="hcx-done-icon" aria-hidden="true">
            <Check size={26} />
          </span>
          <p className="hcx-kicker">Report submitted</p>
          <h3>Your report is with the administrators</h3>
          <p className="hcx-sub">
            Keep your reference number safe. You need it, together with your email, to track the report.
          </p>

          <div className="hcx-ref">
            <span>Reference number</span>
            <strong>{submitted.reference}</strong>
            <button
              type="button"
              className="hcx-btn hcx-btn--ghost"
              onClick={() => void navigator.clipboard?.writeText(submitted.reference)}
            >
              <Copy size={15} aria-hidden="true" /> Copy
            </button>
          </div>

          <dl className="hcx-factlist">
            <div>
              <dt>Submitted</dt>
              <dd>{formatDateTime(submitted.submittedAt)}</dd>
            </div>
            <div>
              <dt>Current status</dt>
              <dd>
                <span className="hcx-status" data-tone="wait">
                  Submitted — awaiting review
                </span>
              </dd>
            </div>
            <div>
              <dt>Expected response</dt>
              <dd>At least {REPORT_MINIMUM_DAYS} days — earliest around {formatDate(reportEarliestDate(submitted.submittedAt))}</dd>
            </div>
            <div>
              <dt>Email confirmation</dt>
              <dd>{submitted.emailed ? `Sent to ${submitted.email}` : 'Not sent — save your reference number'}</dd>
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
              <li>
                If an administrator asks for more information, submit a new report that includes your reference number
                and the requested details.
              </li>
            </ul>
          </div>

          <div className="hcx-form-actions">
            {onTrack && (
              <button
                type="button"
                className="hcx-btn hcx-btn--primary"
                onClick={() => onTrack(submitted.reference, submitted.email)}
              >
                Track this report <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
            {onAskAi && (
              <button
                type="button"
                className="hcx-btn hcx-btn--ghost"
                onClick={() => onAskAi('What should I do while I wait for my account report to be reviewed?')}
              >
                <Sparkles size={15} aria-hidden="true" /> Ask KIKI AI what happens next
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
