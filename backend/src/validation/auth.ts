import { z } from 'zod'

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.'))

const username = z.string().trim().toLowerCase()
  .regex(/^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9_.]{3,30}$/, 'Use 3–30 letters, numbers, dots or underscores.')

const newPassword = z.string()
  .min(8, 'Use at least 8 characters.')
  .refine((value) => Buffer.byteLength(value) <= 72, 'Use a shorter password (72 characters at most).')
  .regex(/[A-Z]/, 'Include at least one uppercase letter.')
  .regex(/[a-z]/, 'Include at least one lowercase letter.')
  .regex(/[0-9]/, 'Include at least one number.')
  .regex(/[^A-Za-z0-9\\s]/, 'Include at least one special character.')

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.').max(80, 'Keep your name under 80 characters.'),
  username,
  email,
  password: newPassword,
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your email or username.').max(254),
  password: z.string().min(1, 'Enter your password.').max(256),
})

export const forgotSchema = z.object({ email })

export const availabilitySchema = z.object({ username })

export const verifyOtpSchema = z.object({
  email,
  code: z.string().regex(/^\d{6}$/, 'Enter the six-digit verification code.'),
})

export const resendOtpSchema = z.object({ email })

export const passwordResetVerifySchema = verifyOtpSchema
export const passwordResetCompleteSchema = z.object({
  email,
  resetToken: z.string().min(32).max(256),
  password: newPassword,
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})
