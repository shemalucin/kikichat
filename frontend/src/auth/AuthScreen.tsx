import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AtSign, Check, ImagePlus, LoaderCircle, Lock, Mail, User, X } from 'lucide-react'
import { api, ApiError, type Tokens } from '../lib/api'
import { setRememberMe, supabase } from '../lib/supabase'
import { useToast } from '../components/toast-context'
import { AuthLayout } from './AuthLayout'
import type { BunnyMood } from './Bunny'
import { Field, RevealButton } from './Field'
import { passwordRules, USERNAME, validate, type Errors, type Mode, type Values } from './validation'

const EMPTY: Values = { identifier: '', fullName: '', username: '', email: '', password: '', confirmPassword: '', otp: '' }

const HEADINGS: Record<Mode, [string, string]> = {
  signin: ['Welcome back', 'Sign in to see what’s new.'],
  signup: ['Create your account', 'It takes about a minute.'],
  forgot: ['Reset your password', 'We’ll email you a link to choose a new one.'],
  verify: ['Check your inbox', 'Enter the six-digit code to verify your email and finish signing up.'],
  resend: ['Get a verification code', 'Enter your signup email and we’ll resend the code if verification is pending.'],
}

/** Animates fields in and out. Hidden fields cannot be focused or read by screen readers. */
function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={`au-collapse ${open ? 'open' : ''}`} inert={!open}>
      <div><div className="au-collapse-body">{children}</div></div>
    </div>
  )
}

export function AuthScreen() {
  const toast = useToast()
  const formRef = useRef<HTMLFormElement>(null)
  const [mode, setMode] = useState<Mode>('signin')
  const [values, setValues] = useState<Values>(EMPTY)
  const [errors, setErrors] = useState<Errors>({})
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [remember, setRemember] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [focused, setFocused] = useState('')
  const [avatar, setAvatar] = useState<{ file: File; url: string } | null>(null)
  const [checked, setChecked] = useState<{ username: string; available: boolean } | null>(null)
  const [resendAt, setResendAt] = useState(0)
  const [resendSeconds, setResendSeconds] = useState(0)
  const [otpExpiresAt, setOtpExpiresAt] = useState('')

  const signup = mode === 'signup'
  const username = values.username.trim().toLowerCase()

  useEffect(() => () => { if (avatar) URL.revokeObjectURL(avatar.url) }, [avatar])

  useEffect(() => {
    if (!resendAt) return
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000))
      setResendSeconds(remaining)
      if (!remaining) window.clearInterval(timer)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [resendAt])

  // Tell people early if a username is taken. The server checks again on submit.
  useEffect(() => {
    if (!signup || !USERNAME.test(username)) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      api.usernameAvailable(username, controller.signal)
        .then(({ available }) => setChecked({ username, available }))
        .catch(() => {})
    }, 450)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [signup, username])

  const availability = checked?.username === username ? checked.available : null

  const bind = (name: keyof Values) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) => {
      setValues((current) => ({ ...current, [name]: event.target.value }))
      setErrors((current) => ({ ...current, [name]: undefined }))
    },
    onFocus: () => setFocused(name),
    onBlur: () => setFocused(''),
  })

  const switchMode = (next: Mode) => {
    if (busy) return
    setValues((current) => ({
      ...current,
      identifier: next === 'signin' ? current.identifier || current.email : current.identifier,
      password: '',
      confirmPassword: '',
      email: current.email || (current.identifier.includes('@') ? current.identifier : ''),
    }))
    setErrors({})
    setNotice(null)
    setShowPassword(false)
    setMode(next)
  }

  const pickAvatar = (file?: File) => {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setErrors((current) => ({ ...current, avatar: 'Choose a JPG, PNG or WebP image under 5 MB.' }))
      return
    }
    setErrors((current) => ({ ...current, avatar: undefined }))
    setAvatar({ file, url: URL.createObjectURL(file) })
  }

  const startSession = async (tokens: Tokens, keep: boolean, message: string) => {
    setRememberMe(keep)
    const { error } = await supabase.auth.setSession(tokens)
    if (error) throw new ApiError('Signed in, but the session could not be started. Check that frontend and backend use the same Supabase project.')
    toast('success', message)
  }

  const focusFirstError = () =>
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const found = validate(mode, values)
    if (signup && availability === false) found.username = 'This username is taken.'
    setErrors(found)
    setNotice(null)
    if (Object.keys(found).length) return focusFirstError()

    setBusy(true)
    try {
      if (mode === 'signin') {
        const { session } = await api.login(values.identifier.trim(), values.password)
        await startSession(session, remember, 'Signed in.')
      } else if (mode === 'verify') {
        const { session } = await api.verifyOtp(values.email.trim(), values.otp)
        await startSession(session, true, 'Email verified. Welcome to KikiChat.')
      } else if (mode === 'forgot') {
        const { message } = await api.forgotPassword(values.email.trim())
        setNotice({ kind: 'success', text: message })
        toast('success', message)
      } else if (mode === 'resend') {
        const result = await api.resendOtp(values.email.trim())
        setValues((current) => ({ ...current, otp: '' }))
        if (result.expiresAt) setOtpExpiresAt(result.expiresAt)
        setResendAt(Date.now() + 60_000)
        setResendSeconds(60)
        setMode('verify')
        setNotice({ kind: 'success', text: result.message })
        toast('success', 'If verification is pending, a new code is on its way.')
      } else {
        const data = new FormData()
        for (const key of ['fullName', 'username', 'email', 'password', 'confirmPassword'] as const) data.set(key, values[key])
        if (avatar) data.set('avatar', avatar.file)
        const result = await api.register(data)
        if (result.warning) toast('error', result.warning)
        setValues((current) => ({ ...current, password: '', confirmPassword: '', otp: '' }))
        setAvatar(null)
        setShowPassword(false)
        setOtpExpiresAt(result.expiresAt)
        setResendAt(Date.now() + result.resendAfterSeconds * 1000)
        setResendSeconds(result.resendAfterSeconds)
        setMode('verify')
        const ttlMinutes = Math.max(1, Math.ceil((Date.parse(result.expiresAt) - Date.now()) / 60_000))
        setNotice({ kind: 'success', text: `We sent a verification code to ${result.email}. It expires in ${ttlMinutes} minutes.` })
        toast('success', 'Verification code sent.')
      }
    } catch (caught) {
      const error = caught instanceof ApiError ? caught : new ApiError('Something went wrong. Try again.')
      setNotice({ kind: 'error', text: error.message })
      setErrors(error.fields)
      toast('error', error.message)
      focusFirstError()
    } finally {
      setBusy(false)
    }
  }

  const resendOtp = async () => {
    if (busy || resendSeconds > 0) return
    setBusy(true)
    setNotice(null)
    try {
      const result = await api.resendOtp(values.email.trim())
      setNotice({ kind: 'success', text: result.message })
      if (result.expiresAt) setOtpExpiresAt(result.expiresAt)
      setResendAt(Date.now() + 60_000)
      setResendSeconds(60)
    } catch (caught) {
      const error = caught instanceof ApiError ? caught : new ApiError('Could not resend the code. Try again later.')
      setNotice({ kind: 'error', text: error.message })
    } finally {
      setBusy(false)
    }
  }

  const mood: BunnyMood = focused === 'password' || focused === 'confirmPassword'
    ? showPassword ? 'peeking' : 'hiding'
    : showPassword && values.password ? 'peeking' : focused ? 'watching' : 'idle'

  const [title, subtitle] = HEADINGS[mode]
  const action = mode === 'signin' ? 'Sign in' : signup ? 'Create account' : mode === 'verify' ? 'Verify email' : mode === 'resend' ? 'Send verification code' : 'Send reset link'
  const working = mode === 'signin' ? 'Signing in…' : signup ? 'Creating account…' : mode === 'verify' ? 'Verifying code…' : mode === 'resend' ? 'Sending code…' : 'Sending link…'

  return (
    <AuthLayout mood={mood}>
      {(mode === 'signin' || signup) && (
        <div className={`au-switch ${mode}`} role="group" aria-label="Choose sign in or sign up">
          <button type="button" aria-pressed={mode === 'signin'} onClick={() => switchMode('signin')}>Sign In</button>
          <button type="button" aria-pressed={signup} onClick={() => switchMode('signup')}>Sign Up</button>
        </div>
      )}
      <header key={mode} className="au-heading">
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </header>

      <form ref={formRef} onSubmit={submit} noValidate>
        <Collapse open={signup}>
          <div className="au-row">
            <Field emoji label="Full name" icon={User} autoComplete="name" maxLength={80} {...bind('fullName')} />
            <Field
              label="Username" icon={AtSign} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30}
              {...bind('username')}
              error={errors.username || (availability === false ? 'This username is taken.' : undefined)}
              hint={availability ? <span className="ok">Username is available.</span> : undefined}
            />
          </div>
        </Collapse>

        <Collapse open={mode === 'verify'}>
          <Field
            label="Verification code" icon={Mail} type="text" inputMode="numeric" autoComplete="one-time-code"
            maxLength={6} {...bind('otp')}
            onChange={(event) => {
              setValues((current) => ({ ...current, otp: event.target.value.replace(/\D/g, '').slice(0, 6) }))
              setErrors((current) => ({ ...current, otp: undefined }))
            }}
          />
          <div className="au-otp-meta">
            <span>{otpExpiresAt ? `Expires at ${new Date(otpExpiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Code expires in 10 minutes.'}</span>
            <button type="button" className="au-link" disabled={busy || resendSeconds > 0} onClick={resendOtp}>
              {resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Resend code'}
            </button>
          </div>
        </Collapse>

        {mode === 'signin'
          ? <Field key="identifier" label="Email or username" icon={User} autoComplete="username" autoCapitalize="none" spellCheck={false} {...bind('identifier')} />
          : mode === 'verify'
            ? <div className="au-otp-email"><Mail size={17} /><span>Verification code sent to <strong>{values.email}</strong></span></div>
            : <Field key="email" label="Email address" icon={Mail} type="email" autoComplete="email" {...bind('email')} />}

        <Collapse open={mode === 'signin' || signup}>
          <Field
            label="Password" icon={Lock} type={showPassword ? 'text' : 'password'}
            autoComplete={signup ? 'new-password' : 'current-password'}
            {...bind('password')}
            trailing={<RevealButton shown={showPassword} onToggle={() => setShowPassword((shown) => !shown)} />}
          />
        </Collapse>

        <Collapse open={signup}>
          <ul className="au-rules" aria-label="Password requirements">
            {passwordRules.map((rule) => (
              <li key={rule.label} className={rule.test(values.password) ? 'met' : ''}><Check size={13} />{rule.label}</li>
            ))}
          </ul>
          <Field label="Confirm password" icon={Lock} type={showPassword ? 'text' : 'password'} autoComplete="new-password" {...bind('confirmPassword')} />
          <div className="au-avatar">
            <label className="au-avatar-pick">
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { pickAvatar(event.target.files?.[0]); event.target.value = '' }} />
              <span className="au-avatar-preview">{avatar ? <img src={avatar.url} alt="" /> : <ImagePlus size={20} />}</span>
              <span><strong>{avatar ? 'Change photo' : 'Add a profile photo'}</strong><small>Optional. JPG, PNG or WebP up to 5 MB.</small></span>
            </label>
            {avatar && <button type="button" onClick={() => setAvatar(null)} aria-label="Remove photo"><X size={16} /></button>}
          </div>
          {errors.avatar && <p className="au-avatar-error">{errors.avatar}</p>}
        </Collapse>

        <Collapse open={mode === 'signin'}>
          <div className="au-options">
            <label><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />Remember me</label>
            <button type="button" className="au-link" onClick={() => switchMode('forgot')}>Forgot password?</button>
          </div>
        </Collapse>

        {notice && <div className={`au-notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</div>}

        <button className="au-submit" disabled={busy}>
          {busy && <LoaderCircle size={18} className="au-spin" />}
          {busy ? working : action}
        </button>
      </form>

      <p className="au-footnote">
        {mode === 'signin' && <>
          New to KikiChat? <button type="button" className="au-link" onClick={() => switchMode('signup')}>Create an account</button>
          <span className="au-footnote-separator"> · </span>
          <button type="button" className="au-link" onClick={() => switchMode('resend')}>Resend verification code</button>
        </>}
        {signup && <>Already have an account? <button type="button" className="au-link" onClick={() => switchMode('signin')}>Sign in</button></>}
        {mode === 'forgot' && <button type="button" className="au-link" onClick={() => switchMode('signin')}>Back to sign in</button>}
        {mode === 'verify' && <button type="button" className="au-link" onClick={() => switchMode('signin')}>Back to sign in</button>}
        {mode === 'resend' && <button type="button" className="au-link" onClick={() => switchMode('signin')}>Back to sign in</button>}
      </p>
    </AuthLayout>
  )
}
