export type Values = {
  identifier: string
  fullName: string
  username: string
  email: string
  dateOfBirth: string
  countryOfBirth: string
  region: string
  password: string
  confirmPassword: string
  otp: string
}
export type Errors = Partial<Record<keyof Values | 'avatar', string>>
export type Mode = 'signin' | 'signup' | 'forgot' | 'verify' | 'resetOtp' | 'resetPassword'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const USERNAME = /^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9_.]{3,30}$/i

export const passwordRules = [
  { label: '8+ characters', test: (value: string) => value.length >= 8 },
  { label: 'A letter', test: (value: string) => /[A-Za-z]/.test(value) },
  { label: 'A number', test: (value: string) => /[0-9]/.test(value) },
]

export function passwordError(value: string) {
  if (!passwordRules.every((rule) => rule.test(value))) return 'Use at least 8 characters with a letter and a number.'
  if (new TextEncoder().encode(value).length > 72) return 'Use a shorter password (72 characters at most).'
}

function latestAllowedBirthDate() {
  const cutoff = new Date()
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 13)
  return cutoff.toISOString().slice(0, 10)
}

export function validate(mode: Mode, values: Values, signupStep?: 1): Errors {
  const errors: Errors = {}
  if (mode === 'signin') {
    if (!values.identifier.trim()) errors.identifier = 'Enter your email or username.'
    if (!values.password) errors.password = 'Enter your password.'
    return errors
  }
  if (mode === 'verify') {
    if (!/^\d{6}$/.test(values.otp)) errors.otp = 'Enter the six-digit code from your email.'
    return errors
  }
  if (!EMAIL.test(values.email.trim())) errors.email = 'Enter a valid email address.'
  if (mode === 'forgot') return errors
  if (mode === 'resetOtp') {
    if (!/^\d{6}$/.test(values.otp)) errors.otp = 'Enter the six-digit code from your email.'
    return errors
  }
  if (mode === 'resetPassword') {
    const password = passwordError(values.password)
    if (password) errors.password = password
    if (!values.confirmPassword) errors.confirmPassword = 'Type your password again.'
    else if (values.confirmPassword !== values.password) errors.confirmPassword = 'Passwords do not match.'
    return errors
  }

  if (values.fullName.trim().length < 2) errors.fullName = 'Enter your full name.'
  if (!USERNAME.test(values.username.trim())) errors.username = 'Use 3–30 letters, numbers, dots or underscores.'
  // First screen validates account credentials only; step two validates everything.
  if (signupStep !== 1) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.dateOfBirth)) {
      errors.dateOfBirth = 'Choose your date of birth.'
    } else {
      const parsed = new Date(`${values.dateOfBirth}T00:00:00.000Z`)
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== values.dateOfBirth || values.dateOfBirth < '1900-01-01') {
        errors.dateOfBirth = 'Enter a valid date of birth.'
      } else if (values.dateOfBirth > latestAllowedBirthDate()) {
        errors.dateOfBirth = 'You must be at least 13 years old to create an account.'
      }
    }
    if (!/^[A-Z]{2}$/.test(values.countryOfBirth)) errors.countryOfBirth = 'Select your country of birth.'
    if (values.region.trim().length < 2 || values.region.trim().length > 80) errors.region = 'Enter your region or province.'
  }
  const password = passwordError(values.password)
  if (password) errors.password = password
  if (!values.confirmPassword) errors.confirmPassword = 'Type your password again.'
  else if (values.confirmPassword !== values.password) errors.confirmPassword = 'Passwords do not match.'
  return errors
}
