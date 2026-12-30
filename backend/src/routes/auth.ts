import { Router } from 'express'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { emailLimiter, loginLimiter, lookupLimiter, otpResendLimiter, otpVerifyLimiter, registerLimiter } from '../middleware/rateLimit.js'
import { avatarUpload } from '../middleware/upload.js'
import * as auth from '../services/auth.service.js'
import { availabilitySchema, forgotSchema, loginSchema, passwordResetCompleteSchema, passwordResetVerifySchema, registerSchema, resendOtpSchema, verifyOtpSchema } from '../validation/auth.js'

export const authRouter = Router()

authRouter.get('/username-available', lookupLimiter, async (req, res) => {
  const { username } = availabilitySchema.parse(req.query)
  res.json({ available: await auth.isUsernameAvailable(username) })
})

authRouter.post('/register', registerLimiter, avatarUpload, async (req, res) => {
  const account = registerSchema.parse(req.body ?? {})
  res.status(201).json(await auth.register(account, req.file?.buffer))
})

authRouter.post('/verify-otp', otpVerifyLimiter, async (req, res) => {
  const { email, code } = verifyOtpSchema.parse(req.body ?? {})
  res.json(await auth.verifySignupOtp(email, code))
})

authRouter.post('/resend-otp', otpResendLimiter, async (req, res) => {
  const { email } = resendOtpSchema.parse(req.body ?? {})
  res.json(await auth.resendSignupOtp(email))
})

authRouter.post('/login', loginLimiter, async (req, res) => {
  const { identifier, password } = loginSchema.parse(req.body ?? {})
  res.json(await auth.login(identifier, password))
})

authRouter.post('/refresh', loginLimiter, async (req, res) => {
  const refreshToken = String(req.body?.refresh_token ?? '')
  if (refreshToken.length < 20 || refreshToken.length > 4096) {
    return res.status(400).json({ error: { code: 'bad_request', message: 'Invalid refresh token.' } })
  }
  res.json(await auth.refreshSession(refreshToken))
})

authRouter.post('/forgot-password', emailLimiter, async (req, res) => {
  const { email } = forgotSchema.parse(req.body ?? {})
  res.json(await auth.sendPasswordReset(email))
})

authRouter.post('/verify-password-reset-otp', otpVerifyLimiter, async (req, res) => {
  const { email, code } = passwordResetVerifySchema.parse(req.body ?? {})
  res.json(await auth.verifyPasswordResetOtp(email, code))
})

authRouter.post('/resend-password-reset-otp', otpResendLimiter, async (req, res) => {
  const { email } = forgotSchema.parse(req.body ?? {})
  res.json(await auth.resendPasswordResetOtp(email))
})

authRouter.post('/reset-password', otpVerifyLimiter, async (req, res) => {
  const { email, resetToken, password } = passwordResetCompleteSchema.parse(req.body ?? {})
  res.json(await auth.completePasswordReset(email, resetToken, password))
})

authRouter.get('/me', requireAuth, async (req, res) => {
  const { user } = req as AuthedRequest
  res.json({ user: { id: user.id, email: user.email }, profile: await auth.getProfile(user.id) })
})

authRouter.post('/logout', requireAuth, async (req, res) => {
  await auth.logout((req as AuthedRequest).token)
  res.status(204).end()
})
