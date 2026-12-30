import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AtSign, LoaderCircle, Lock, Mail, User } from 'lucide-react'
import { api, ApiError, type Tokens } from '../lib/api'
import { setRememberMe, supabase } from '../lib/supabase'
import { useToast } from '../components/toast-context'
import { AuthLayout } from './AuthLayout'
import { GoogleDriveConnection } from '../platform/GoogleDriveConnection'
import type { BunnyMood } from './Bunny'
import { Field, RevealButton } from './Field'
import { PasswordStrength } from './PasswordStrength'
import { USERNAME, validate, type Errors, type Mode, type Values } from './validation'

const EMPTY: Values = { identifier: '', fullName: '', username: '', email: '', password: '', confirmPassword: '', otp: '' }

const HEADINGS: Record<Mode, [string, string]> = {
  signin: ['Welcome back', 'Sign in to see what’s new.'],
  signup: ['Create your account', 'It takes about a minute.'],
  forgot: ['Forgot your password?', 'Enter your account email and we’ll send a secure one-time code.'],
  resetVerify: ['Verify your email', 'Enter the six-digit code sent by KikiChat to confirm it’s really you.'],
  resetPassword: ['Create a new password', 'Your email is verified. Choose a strong password for your account.'],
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
  const [showDriveStep, setShowDriveStep] = useState(() => sessionStorage.getItem('kikichat.signup-drive-onboarding') === '1')
  const [values, setValues] = useState<Values>(EMPTY)
  const [errors, setErrors] = useState<Errors>({})
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [remember, setRemember] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [focused, setFocused] = useState('')
  const [checked, setChecked] = useState<{ username: string; available: boolean } | null>(null)
  const [resendAt, setResendAt] = useState(0)
  const [resendSeconds, setResendSeconds] = useState(0)
  const [otpExpiresAt, setOtpExpiresAt] = useState('')
  const [resetToken, setResetToken] = useState('')

  const signup = mode === 'signup'
  const username = values.username.trim().toLowerCase()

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
    setResetToken('')
    setMode(next)
  }

  const startSession = async (tokens: Tokens, keep: boolean, message: string) => {
    setRememberMe(keep)
    const { error } = await supabase.auth.setSession(tokens)
    if (error) throw new ApiError('Signed in, but the session could not be started. Check that frontend and backend use the same Supabase project.')
    toast('success', message)
  }

  const focusFirstError = () =>
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())

  const finishDriveOnboarding = () => {
    sessionStorage.removeItem('kikichat.signup-drive-onboarding')
    window.location.replace('/')
  }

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
        // Preserve the onboarding route while Supabase establishes the verified session.
        sessionStorage.setItem('kikichat.signup-drive-onboarding', '1')
        try {
          await startSession(session, true, 'Email verified. Your account is ready.')
          setShowDriveStep(true)
        } catch (error) {
          sessionStorage.removeItem('kikichat.signup-drive-onboarding')
          throw error
        }
      } else if (mode === 'forgot') {
        const result = await api.forgotPassword(values.email.trim())
        setValues((current) => ({ ...current, otp: '', password: '', confirmPassword: '' }))
        setOtpExpiresAt(new Date(Date.now() + result.expiresInSeconds * 1000).toISOString())
        setResendAt(Date.now() + result.resendAfterSeconds * 1000)
        setResendSeconds(result.resendAfterSeconds)
        setMode('resetVerify')
        setNotice({ kind: 'success', text: result.message })
        toast('success', 'If your account exists, a reset code is on its way.')
      } else if (mode === 'resetVerify') {
        const result = await api.verifyPasswordResetOtp(values.email.trim(), values.otp)
        setResetToken(result.resetToken)
        setValues((current) => ({ ...current, otp: '' }))
        setMode('resetPassword')
        setNotice({ kind: 'success', text: 'Email verified. You can now create your new password.' })
        toast('success', 'Email verified successfully.')
      } else if (mode === 'resetPassword') {
        const result = await api.completePasswordReset(values.email.trim(), resetToken, values.password, values.confirmPassword)
        setResetToken('')
        setValues((current) => ({ ...current, password: '', confirmPassword: '', otp: '' }))
        setShowPassword(false)
        setMode('signin')
        setNotice({ kind: 'success', text: result.message })
        toast('success', 'Your password has been updated.')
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
        const result = await api.register(data)
        if (result.warning) toast('error', result.warning)
        setValues((current) => ({ ...current, password: '', confirmPassword: '', otp: '' }))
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

  // Coming back with the browser's Back button restores this page: unlock the buttons.
  useEffect(() => {
    const unlock = (event: PageTransitionEvent) => { if (event.persisted) setBusy(false) }
    window.addEventListener('pageshow', unlock)
    return () => window.removeEventListener('pageshow', unlock)
  }, [])

  const resendOtp = async () => {
    if (busy || resendSeconds > 0) return
    setBusy(true)
    setNotice(null)
    try {
      if (mode === 'resetVerify') {
        const result = await api.resendPasswordResetOtp(values.email.trim())
        setNotice({ kind: 'success', text: result.message })
        setOtpExpiresAt(new Date(Date.now() + result.expiresInSeconds * 1000).toISOString())
      } else {
        const result = await api.resendOtp(values.email.trim())
        setNotice({ kind: 'success', text: result.message })
        if (result.expiresAt) setOtpExpiresAt(result.expiresAt)
      }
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
  const action = mode === 'signin' ? 'Sign in' : signup ? 'Create account' : mode === 'verify' ? 'Verify email' : mode === 'resetVerify' ? 'Verify code' : mode === 'resetPassword' ? 'Save new password' : mode === 'resend' ? 'Send verification code' : 'Send reset code'
  const working = mode === 'signin' ? 'Signing in…' : signup ? 'Creating account…' : mode === 'verify' || mode === 'resetVerify' ? 'Verifying code…' : mode === 'resetPassword' ? 'Updating password…' : mode === 'resend' ? 'Sending code…' : 'Sending reset code…'


  return (
    <AuthLayout mood={mood}>
      {showDriveStep ? (
        <section className="au-drive-onboarding" aria-labelledby="au-drive-title">
          <div className="au-onboarding-progress" aria-label="Signup progress">
            <span className="complete"><b>1</b><small>Account</small></span>
            <span className="complete"><b>2</b><small>Verify email</small></span>
            <span className="active" aria-current="step"><b>3</b><small>Connect Drive</small></span>
          </div>
          <header className="au-heading">
            <h1 id="au-drive-title">Connect Google Drive</h1>
            <p>Add an optional personal Drive connection to your new KikiChat account.</p>
          </header>
          <GoogleDriveConnection
            variant="onboarding"
            onContinue={finishDriveOnboarding}
            onSkip={finishDriveOnboarding}
          />
          <p className="au-drive-note">Your KikiChat account and KikiChat Storage are ready. Google Drive is optional, and you can connect it later in Settings.</p>
        </section>
      ) : (
        <>
          {(signup || mode === 'verify') && (
            <div className="au-onboarding-progress" aria-label="Signup progress">
              <span className={signup ? 'active' : 'complete'} aria-current={signup ? 'step' : undefined}><b>1</b><small>Account</small></span>
              <span className={mode === 'verify' ? 'active' : ''} aria-current={mode === 'verify' ? 'step' : undefined}><b>2</b><small>Verify email</small></span>
              <span><b>3</b><small>Connect Drive</small></span>
            </div>
          )}
      {(mode === 'signin' || signup) && (
        <div className={`au-switch ${mode}`} role="group" aria-label="Choose sign in or sign up">
          <button type="button" aria-pressed={mode === 'signin'} onClick={() => switchMode('signin')}>Sign In</button>
          <button type="button" aria-pressed={signup} onClick={() => switchMode('signup')}>Sign Up</button>
        </div>
      )}
      {(mode === 'forgot' || mode === 'resetVerify' || mode === 'resetPassword') && (
        <div className="au-onboarding-progress" aria-label="Password reset progress">
          <span className={mode === 'forgot' ? 'active' : 'complete'} aria-current={mode === 'forgot' ? 'step' : undefined}><b>1</b><small>Email</small></span>
          <span className={mode === 'resetVerify' ? 'active' : mode === 'resetPassword' ? 'complete' : ''} aria-current={mode === 'resetVerify' ? 'step' : undefined}><b>2</b><small>Verify OTP</small></span>
          <span className={mode === 'resetPassword' ? 'active' : ''} aria-current={mode === 'resetPassword' ? 'step' : undefined}><b>3</b><small>New password</small></span>
        </div>
      )}
      <header key={mode} className="au-heading">
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </header>

      <form ref={formRef} onSubmit={submit} noValidate>
        <Collapse open={signup}>
          <div className="au-row">
            <Field emoji label="Full name 😊" icon={User} autoComplete="name" maxLength={80} {...bind('fullName')} />
            <Field
              label="Username" icon={AtSign} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30}
              {...bind('username')}
              error={errors.username || (availability === false ? 'This username is taken.' : undefined)}
              hint={availability ? <span className="ok">Username is available.</span> : undefined}
            />
          </div>
        </Collapse>

        <Collapse open={mode === 'verify' || mode === 'resetVerify'}>
          <Field
            label={mode === 'resetVerify' ? 'Password reset code' : 'Verification code'} icon={Mail} type="text" inputMode="numeric" autoComplete="one-time-code"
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
          : mode === 'verify' || mode === 'resetVerify' || mode === 'resetPassword'
            ? <div className="au-otp-email"><Mail size={17} /><span>{mode === 'resetPassword' ? 'Verified account' : mode === 'resetVerify' ? 'Reset code sent to' : 'Verification code sent to'} <strong>{values.email}</strong></span></div>
            : <Field key="email" label="Email address" icon={Mail} type="email" autoComplete="email" {...bind('email')} />}

        <Collapse open={mode === 'signin' || signup || mode === 'resetPassword'}>
          <Field
            label={mode === 'resetPassword' ? 'New password' : 'Password'} icon={Lock} type={showPassword ? 'text' : 'password'}
            autoComplete={signup || mode === 'resetPassword' ? 'new-password' : 'current-password'}
            {...bind('password')}
            trailing={<RevealButton shown={showPassword} onToggle={() => setShowPassword((shown) => !shown)} />}
          />
        </Collapse>

        <Collapse open={signup || mode === 'resetPassword'}>
          <PasswordStrength value={values.password} />
          <Field label={mode === 'resetPassword' ? 'Confirm new password' : 'Confirm password'} icon={Lock} type={showPassword ? 'text' : 'password'} autoComplete="new-password" {...bind('confirmPassword')} />
        </Collapse>

        <Collapse open={mode === 'signin'}>
          <div className="au-options">
            <label><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />Remember me</label>
            <button type="button" className="au-link" onClick={() => switchMode('forgot')}>Forgot password?</button>
          </div>
        </Collapse>

        {notice && <div className={`au-notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</div>}

        <button className={`au-submit ${busy ? 'filling' : ''}`} disabled={busy}>
          {busy && <LoaderCircle size={18} className="au-spin" />}
          <span>{busy ? working : action}</span>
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
        {(mode === 'resetVerify' || mode === 'resetPassword') && <button type="button" className="au-link" onClick={() => switchMode('signin')}>Cancel and return to sign in</button>}
        {mode === 'verify' && <button type="button" className="au-link" onClick={() => switchMode('signin')}>Back to sign in</button>}
        {mode === 'resend' && <button type="button" className="au-link" onClick={() => switchMode('signin')}>Back to sign in</button>}
      </p>
      <div className="au-about-line"><span>Curious about KikiChat?</span><a href="/about">About KikiChat <span aria-hidden="true">↗</span></a></div>
        </>
      )}
    </AuthLayout>
  )
}
