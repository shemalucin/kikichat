import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AtSign, CalendarDays, Check, ChevronDown, Globe2, LoaderCircle, Lock, Mail, MapPin, Search, User, X } from 'lucide-react'
import { api, ApiError, type Tokens } from '../lib/api'
import { setRememberMe, supabase } from '../lib/supabase'
import { useToast } from '../components/toast-context'
import { AuthLayout } from './AuthLayout'
import type { BunnyMood } from './Bunny'
import { Field, RevealButton } from './Field'
import { PasswordStrength } from './PasswordStrength'
import { USERNAME, validate, type Errors, type Mode, type Values } from './validation'
import { SIGNUP_COUNTRIES } from './location-data'

const EMPTY: Values = { identifier: '', fullName: '', username: '', email: '', dateOfBirth: '', countryOfBirth: '', region: '', password: '', confirmPassword: '', otp: '' }

const latestBirthDate = (() => {
  const date = new Date()
  date.setUTCFullYear(date.getUTCFullYear() - 13)
  return date.toISOString().slice(0, 10)
})()

const HEADINGS: Record<Mode, [string, string]> = {
  signin: ['Welcome back', 'Sign in to see what’s new.'],
  signup: ['Create your account', 'It takes about a minute.'],
  forgot: ['Reset your password', 'We’ll email you a one-time code.'],
  resetOtp: ['Verify your email', 'Enter the six-digit code sent to your email.'],
  resetPassword: ['Choose a new password', 'Create a strong password for your KikiChat account.'], 
  verify: ['Check your inbox', 'Enter the six-digit code to verify your email and finish signing up.'],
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
  const [checked, setChecked] = useState<{ username: string; available: boolean } | null>(null)
  const [otpExpiresAt, setOtpExpiresAt] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [signupStep, setSignupStep] = useState<1 | 2>(1)
  const [countryPickerOpen, setCountryPickerOpen] = useState(false)
  const [countrySearch, setCountrySearch] = useState('')
  const [regionPickerOpen, setRegionPickerOpen] = useState(false)
  const [regionSearch, setRegionSearch] = useState('')

  const signup = mode === 'signup'
  const username = values.username.trim().toLowerCase()
  const selectedCountry = SIGNUP_COUNTRIES.find((country) => country.code === values.countryOfBirth)
  const regionOptions = selectedCountry?.regions ?? []
  const normalizeLocationSearch = (value: string) => value.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim()
  const countryTerm = normalizeLocationSearch(countrySearch)
  const filteredCountries = SIGNUP_COUNTRIES.filter((country) => normalizeLocationSearch(country.name).includes(countryTerm) || country.code.toLowerCase().startsWith(countryTerm))
  const regionTerm = normalizeLocationSearch(regionSearch)
  const filteredRegions = regionOptions.filter((region) => normalizeLocationSearch(region).includes(regionTerm))
  const regionSearchValue = regionSearch.trim()

  useEffect(() => {
    if (!countryPickerOpen && !regionPickerOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCountryPickerOpen(false)
        setRegionPickerOpen(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [countryPickerOpen, regionPickerOpen])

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
    setSignupStep(1)
    setCountryPickerOpen(false)
    setCountrySearch('')
    setRegionPickerOpen(false)
    setRegionSearch('')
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

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const found = validate(mode, values, signup && signupStep === 1 ? 1 : undefined)
    if (signup && availability === false) found.username = 'This username is taken.'
    setErrors(found)
    setNotice(null)
    if (Object.keys(found).length) return focusFirstError()
    if (signup && signupStep === 1) {
      setNotice(null)
      setSignupStep(2)
      return
    }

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
        setMode('resetOtp')
        setNotice({ kind: 'success', text: `${message} If the account exists, enter the code below.` })
        toast('success', 'If the account exists, a reset code is on its way.')
      } else if (mode === 'resetOtp') {
        const { resetToken: token } = await api.verifyPasswordResetOtp(values.email.trim(), values.otp)
        setResetToken(token)
        setValues((current) => ({ ...current, otp: '' }))
        setMode('resetPassword')
        setNotice({ kind: 'success', text: 'Email verified. You can now choose a new password.' })
      } else if (mode === 'resetPassword') {
        await api.completePasswordReset(values.email.trim(), resetToken, values.password)
        toast('success', 'Password changed. Sign in with your new password.')
        setValues((current) => ({
          ...current,
          identifier: current.identifier || current.email,
          password: '',
          confirmPassword: '',
          otp: '',
        }))
        setErrors({})
        setNotice(null)
        setResetToken('')
        setShowPassword(false)
        setMode('signin')
      } else {
        const data = new FormData()
        for (const key of ['fullName', 'username', 'email', 'dateOfBirth', 'countryOfBirth', 'region', 'password', 'confirmPassword'] as const) data.set(key, values[key])
        const result = await api.register(data)
        if (result.warning) toast('error', result.warning)
        setValues((current) => ({ ...current, password: '', confirmPassword: '', otp: '' }))
        setShowPassword(false)
        setOtpExpiresAt(result.expiresAt)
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

  const mood: BunnyMood = focused === 'password' || focused === 'confirmPassword'
    ? showPassword ? 'peeking' : 'hiding'
    : showPassword && values.password ? 'peeking' : focused ? 'watching' : 'idle'

  const [title, subtitle] = HEADINGS[mode]
  const visibleSubtitle = signup ? (signupStep === 1 ? 'Step 1 of 2 · Set up your account details.' : 'Step 2 of 2 · Add your date of birth and region.') : subtitle
  const action = mode === 'signin' ? 'Sign in' : signup ? (signupStep === 1 ? 'Continue' : 'Create account') : mode === 'verify' ? 'Verify email' : mode === 'forgot' ? 'Send reset code' : mode === 'resetOtp' ? 'Verify code' : 'Save new password'
  const working = mode === 'signin' ? 'Signing in…' : signup ? 'Creating account…' : mode === 'verify' || mode === 'resetOtp' ? 'Verifying code…' : mode === 'forgot' ? 'Sending code…' : 'Saving password…'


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
        <p>{visibleSubtitle}</p>
      </header>

      <form ref={formRef} onSubmit={submit} noValidate>
        {signup && (
          <div className="au-stepper" aria-label={`Step ${signupStep} of 2`}>
            <div className="au-stepper-top"><span>ACCOUNT SETUP</span><strong>{signupStep}/2</strong></div>
            <div className="au-stepper-track"><span style={{ width: signupStep === 1 ? '50%' : '100%' }} /></div>
          </div>
        )}

        <Collapse open={signup && signupStep === 1}>
          <div className="au-row">
            <Field label="Full name" icon={User} autoComplete="name" maxLength={80} {...bind('fullName')} />
            <Field
              label="Username" icon={AtSign} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30}
              {...bind('username')}
              error={errors.username || (availability === false ? 'This username is taken.' : undefined)}
              hint={availability ? <span className="ok">Username is available.</span> : undefined}
            />
          </div>
          <Field label="Email address" icon={Mail} type="email" autoComplete="email" {...bind('email')} />
          <Field
            label="Password" icon={Lock} type={showPassword ? 'text' : 'password'} autoComplete="new-password"
            {...bind('password')}
            trailing={<RevealButton shown={showPassword} onToggle={() => setShowPassword((shown) => !shown)} />}
          />
          <PasswordStrength value={values.password} />
          <Field label="Confirm password" icon={Lock} type={showPassword ? 'text' : 'password'} autoComplete="new-password" {...bind('confirmPassword')} />
        </Collapse>

        <Collapse open={signup && signupStep === 2}>
          <div className="au-row">
            <Field
              label="Date of birth" icon={CalendarDays} type="date" min="1900-01-01" max={latestBirthDate}
              autoComplete="bday" {...bind('dateOfBirth')}
            />
            <div className={`au-field au-country-field ${errors.countryOfBirth ? 'invalid' : ''}`}>
              <label htmlFor="signup-country-of-birth">Country of birth</label>
              <button
                id="signup-country-of-birth"
                type="button"
                className="au-control au-country-trigger"
                aria-haspopup="dialog"
                aria-expanded={countryPickerOpen}
                aria-invalid={Boolean(errors.countryOfBirth)}
                aria-describedby={errors.countryOfBirth ? 'signup-country-note' : undefined}
                onClick={() => { setCountrySearch(''); setCountryPickerOpen(true) }}
              >
                {selectedCountry
                  ? <><span className="au-country-flag" aria-hidden="true">{selectedCountry.flag}</span><span className="au-country-selected">{selectedCountry.name}</span></>
                  : <><Globe2 size={17} aria-hidden="true" /><span className="au-country-placeholder">Choose a country</span></>}
                <ChevronDown size={17} aria-hidden="true" />
              </button>
              {errors.countryOfBirth && <div className="au-note" id="signup-country-note">{errors.countryOfBirth}</div>}
            </div>
          </div>
          <div className={`au-field au-region-field ${errors.region ? 'invalid' : ''}`}>
            <label htmlFor="signup-region-trigger">Province / State / Region</label>
            <button
              id="signup-region-trigger"
              type="button"
              className="au-control au-region-trigger"
              aria-haspopup="dialog"
              aria-expanded={regionPickerOpen}
              aria-invalid={Boolean(errors.region)}
              disabled={!selectedCountry}
              onClick={() => { if (!selectedCountry) return; setRegionSearch(''); setRegionPickerOpen(true) }}
            >
              <MapPin size={17} aria-hidden="true" />
              <span className={values.region ? 'selected' : 'placeholder'}>{values.region || (selectedCountry ? 'Choose a province, state or region' : 'Choose a country first')}</span>
              <ChevronDown size={17} aria-hidden="true" />
            </button>
            {errors.region && <div className="au-note">{errors.region}</div>}
          </div>
          <p className="au-privacy-note">Your date of birth and location are private and are not shown on your public profile.</p>
        </Collapse>

        <Collapse open={mode === 'verify' || mode === 'resetOtp'}>
          <Field
            label={mode === 'resetOtp' ? 'Password reset code' : 'Verification code'} icon={Mail} type="text" inputMode="numeric" autoComplete="one-time-code"
            maxLength={6} {...bind('otp')}
            onChange={(event) => {
              setValues((current) => ({ ...current, otp: event.target.value.replace(/\D/g, '').slice(0, 6) }))
              setErrors((current) => ({ ...current, otp: undefined }))
            }}
          />
          <div className="au-otp-meta">
            <span>{otpExpiresAt ? `Expires at ${new Date(otpExpiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Code expires in 10 minutes.'}</span>
          </div>
        </Collapse>

        {mode === 'signin'
          ? <Field key="identifier" label="Email or username" icon={User} autoComplete="username" autoCapitalize="none" spellCheck={false} {...bind('identifier')} />
          : mode === 'verify' || mode === 'resetOtp' || mode === 'resetPassword'
            ? <div className="au-otp-email"><Mail size={17} /><span>{mode === 'verify' ? 'Verification code sent to' : 'Password reset for'} <strong>{values.email}</strong></span></div>
            : null}

        <Collapse open={mode === 'signin' || mode === 'resetPassword'}>
          <Field
            label={mode === 'resetPassword' ? 'New password' : 'Password'} icon={Lock} type={showPassword ? 'text' : 'password'}
            autoComplete={mode === 'resetPassword' ? 'new-password' : 'current-password'}
            {...bind('password')}
            trailing={<RevealButton shown={showPassword} onToggle={() => setShowPassword((shown) => !shown)} />}
          />
        </Collapse>
        <Collapse open={mode === 'resetPassword'}>
          <PasswordStrength value={values.password} />
          <Field label="Confirm new password" icon={Lock} type={showPassword ? 'text' : 'password'} autoComplete="new-password" {...bind('confirmPassword')} />
        </Collapse>

        <Collapse open={mode === 'signin'}>
          <div className="au-options">
            <label><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />Remember me</label>
            <button type="button" className="au-link" onClick={() => switchMode('forgot')}>Forgot password?</button>
          </div>
        </Collapse>

        {notice && <div className={`au-notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</div>}

        {signup && signupStep === 2 && <button type="button" className="au-step-back" onClick={() => { setNotice(null); setErrors({}); setSignupStep(1) }}>Back to step 1</button>}

        <button className={`au-submit ${busy ? 'filling' : ''}`} disabled={busy}>
          {busy && <LoaderCircle size={18} className="au-spin" />}
          <span>{busy ? working : action}</span>
        </button>
      </form>

      <p className="au-footnote">
        {mode === 'signin' && <>
          New to KikiChat? <button type="button" className="au-link" onClick={() => switchMode('signup')}>Create an account</button>
        </>}
        {signup && <>Already have an account? <button type="button" className="au-link" onClick={() => switchMode('signin')}>Sign in</button></>}
        {mode === 'forgot' && <button type="button" className="au-link" onClick={() => switchMode('signin')}>Back to sign in</button>}
        {(mode === 'verify' || mode === 'resetOtp' || mode === 'resetPassword') && <button type="button" className="au-link" onClick={() => switchMode('signin')}>Back to sign in</button>}
      </p>
      <div className="au-about-line"><span>Curious about KikiChat?</span><nav className="au-footer-links" aria-label="Information links"><a href="/about">About KikiChat <span aria-hidden="true">↗</span></a><span className="au-footer-sep" aria-hidden="true">·</span><a href="/help">Help Center <span aria-hidden="true">↗</span></a></nav></div>

      {signup && countryPickerOpen && (
        <div className="au-country-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setCountryPickerOpen(false)
        }}>
          <section className="au-country-sheet" role="dialog" aria-modal="true" aria-labelledby="au-country-title" onMouseDown={(event) => event.stopPropagation()}>
            <header className="au-region-header">
              <div>
                <span>LOCATION</span>
                <h2 id="au-country-title">Choose your country</h2>
                <p>Search and select your country of birth.</p>
              </div>
              <button type="button" className="au-region-close" aria-label="Close country selector" onClick={() => setCountryPickerOpen(false)}><X size={19} /></button>
            </header>
            <label className="au-region-search">
              <Search size={17} aria-hidden="true" />
              <input type="search" value={countrySearch} onChange={(event) => setCountrySearch(event.target.value)} placeholder="Search country or code..." autoComplete="off" />
            </label>
            <div className="au-country-list" role="listbox" aria-label="Countries">
              {filteredCountries.length ? filteredCountries.map((country) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={values.countryOfBirth === country.code}
                  className="au-country-option"
                  key={country.code}
                  onClick={() => {
                    setValues((current) => ({ ...current, countryOfBirth: country.code, region: '' }))
                    setErrors((current) => ({ ...current, countryOfBirth: undefined, region: undefined }))
                    setCountryPickerOpen(false)
                    setCountrySearch('')
                  }}
                >
                  <span className="au-country-flag" aria-hidden="true">{country.flag}</span>
                  <span className="au-country-option-name">{country.name}</span>
                  <span className={values.countryOfBirth === country.code ? 'au-country-radio selected' : 'au-country-radio'}>
                    {values.countryOfBirth === country.code && <Check size={13} />}
                  </span>
                </button>
              )) : <p className="au-region-empty">No country found. Try another name or ISO code.</p>}
            </div>
            <footer className="au-country-footnote">250 countries and territories · searchable by name or ISO code</footer>
          </section>
        </div>
      )}

      {signup && regionPickerOpen && (
        <div className="au-region-backdrop" role="presentation" onClick={() => setRegionPickerOpen(false)}>
          <section className="au-region-sheet" role="dialog" aria-modal="true" aria-labelledby="au-region-title" onClick={(event) => event.stopPropagation()}>
            <header className="au-region-header">
              <div>
                <span>LOCATION</span>
                <h2 id="au-region-title">Choose a province or region</h2>
                <p>{selectedCountry ? <><span className="au-country-flag" aria-hidden="true">{selectedCountry.flag}</span> {selectedCountry.name}</> : 'Choose your country of birth first'}</p>
              </div>
              <button type="button" className="au-region-close" aria-label="Close region selector" onClick={() => setRegionPickerOpen(false)}><X size={19} /></button>
            </header>
            <label className="au-region-search">
              <Search size={17} aria-hidden="true" />
              <input type="search" value={regionSearch} onChange={(event) => setRegionSearch(event.target.value)} placeholder="Search region or province..." autoComplete="off" />
            </label>
            <div className="au-region-list">
              {!selectedCountry ? (
                <p className="au-region-empty">Select your country of birth on Step 2, then choose a region.</p>
              ) : filteredRegions.length ? filteredRegions.map((region) => (
                <button type="button" className="au-region-option" key={region} onClick={() => {
                  setValues((current) => ({ ...current, region }))
                  setErrors((current) => ({ ...current, region: undefined }))
                  setRegionPickerOpen(false)
                }}>
                  <span>{region}</span>
                  {values.region === region ? <Check size={18} /> : <span className="au-region-radio" />}
                </button>
              )) : (
                <p className="au-region-empty">{regionOptions.length ? 'No matching regions. You can use the text you searched for below.' : 'No first-level regions are listed for this country in the current reference data. Enter your official local province, state or region name below.'}</p>
              )}
            </div>
            {selectedCountry && regionSearchValue.length >= 2 && (
              <button type="button" className="au-region-custom" onClick={() => {
                setValues((current) => ({ ...current, region: regionSearchValue }))
                setErrors((current) => ({ ...current, region: undefined }))
                setRegionPickerOpen(false)
              }}>
                Use “{regionSearchValue}”
              </button>
            )}
            <p className="au-region-footnote">Choose a listed subdivision, or type its official local name if it is missing. KikiChat does not invent region names.</p>
          </section>
        </div>
      )}
    </AuthLayout>
  )
}
