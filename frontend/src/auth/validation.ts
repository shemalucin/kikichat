export type Values = {
  identifier: string
  fullName: string
  username: string
  email: string
  password: string
  confirmPassword: string
  otp: string
}
export type Errors = Partial<Record<keyof Values | 'avatar', string>>
export type Mode = 'signin' | 'signup' | 'forgot' | 'verify' | 'resend' | 'resetVerify' | 'resetPassword'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const USERNAME = /^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9_.]{3,30}$/i

export const passwordRules = [
  { label: '8+ characters', test: (value: string) => value.length >= 8 },
  { label: 'Uppercase letter', test: (value: string) => /[A-Z]/.test(value) },
  { label: 'Lowercase letter', test: (value: string) => /[a-z]/.test(value) },
  { label: 'Number', test: (value: string) => /[0-9]/.test(value) },
  { label: 'Special character', test: (value: string) => /[^A-Za-z0-9\\s]/.test(value) },
]

export function passwordError(value: string) {
  if (!passwordRules.every((rule) => rule.test(value))) return 'Use 8+ characters with uppercase, lowercase, a number and a special character.'
  if (new TextEncoder().encode(value).length > 72) return 'Use a shorter password (72 characters at most).'
}

export function validate(mode: Mode, values: Values): Errors {
  const errors: Errors = {}
  if (mode === 'signin') {
    if (!values.identifier.trim()) errors.identifier = 'Enter your email or username.'
    if (!values.password) errors.password = 'Enter your password.'
    return errors
  }
  if (mode === 'verify' || mode === 'resetVerify') {
    if (!/^\d{6}$/.test(values.otp)) errors.otp = 'Enter the six-digit code from your email.'
    return errors
  }
  if (!EMAIL.test(values.email.trim())) errors.email = 'Enter a valid email address.'
  if (mode === 'forgot' || mode === 'resend') return errors

  if (mode === 'resetPassword') {
    const password = passwordError(values.password)
    if (password) errors.password = password
    if (!values.confirmPassword) errors.confirmPassword = 'Confirm your new password.'
    else if (values.confirmPassword !== values.password) errors.confirmPassword = 'Passwords do not match.'
    return errors
  }
  if (values.fullName.trim().length < 2) errors.fullName = 'Enter your full name.'
  if (!USERNAME.test(values.username.trim())) errors.username = 'Use 3–30 letters, numbers, dots or underscores.'
  const password = passwordError(values.password)
  if (password) errors.password = password
  if (!values.confirmPassword) errors.confirmPassword = 'Type your password again.'
  else if (values.confirmPassword !== values.password) errors.confirmPassword = 'Passwords do not match.'
  return errors
}
