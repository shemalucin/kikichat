import { z } from 'zod'

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.'))

const username = z.string().trim().toLowerCase()
  .regex(/^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9_.]{3,30}$/, 'Use 3–30 letters, numbers, dots or underscores.')

const dateOfBirth = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter your date of birth.')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`)
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && value >= '1900-01-01'
  }, 'Enter a valid date of birth.')
  .refine((value) => {
    const cutoff = new Date()
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 13)
    return value <= cutoff.toISOString().slice(0, 10)
  }, 'You must be at least 13 years old to create an account.')

const newPassword = z.string()
  .min(8, 'Use at least 8 characters.')
  .refine((value) => Buffer.byteLength(value) <= 72, 'Use a shorter password (72 characters at most).')
  .regex(/[A-Za-z]/, 'Include at least one letter.')
  .regex(/[0-9]/, 'Include at least one number.')

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.').max(80, 'Keep your name under 80 characters.'),
  username,
  email,
  dateOfBirth,
  countryOfBirth: z.string().regex(/^[A-Z]{2}$/, 'Select your country of birth.'),
  region: z.string().trim().min(2, 'Enter your region or province.').max(80, 'Keep your region under 80 characters.'),
  password: newPassword,
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  path: ['confirmPassword'], message: 'Passwords do not match.',
})

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your email or username.').max(254),
  password: z.string().min(1, 'Enter your password.').max(256),
})
export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(4096) })

export const forgotSchema = z.object({ email })
export const availabilitySchema = z.object({ username })
export const verifyOtpSchema = z.object({ email, code: z.string().regex(/^\d{6}$/, 'Enter the six-digit verification code.') })
export const resetOtpSchema = z.object({ email, code: z.string().regex(/^\d{6}$/, 'Enter the six-digit reset code.') })
export const completePasswordResetSchema = z.object({
  email,
  resetToken: z.string().min(32).max(128),
  password: newPassword,
})
