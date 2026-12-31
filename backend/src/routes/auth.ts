import { Router } from 'express'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { clientIp } from '../middleware/blockedIps.js'
import { emailLimiter, loginLimiter, lookupLimiter, otpResendLimiter, otpVerifyLimiter, registerLimiter } from '../middleware/rateLimit.js'
import { avatarUpload } from '../middleware/upload.js'
import * as auth from '../services/auth.service.js'
import { availabilitySchema, forgotSchema, loginSchema, registerSchema, resendOtpSchema, verifyOtpSchema } from '../validation/auth.js'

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
  try {
    const session = await auth.login(identifier, password)
    void recordLoginAttempt('app', identifier, req, true)
    res.json(session)
  } catch (error) {
    void recordLoginAttempt('app', identifier, req, false, error instanceof Error ? error.message.slice(0, 120) : 'failed')
    throw error
  }
})

/** Failed and successful sign-ins feed Admin Panel > Security (suspicious activity monitoring). */
async function recordLoginAttempt(scope: 'admin' | 'app', identifier: string, req: Parameters<typeof clientIp>[0], success: boolean, reason = '') {
  const { admin } = await import('../lib/supabase.js')
  await admin.from('login_attempts').insert({
    scope, email: identifier.includes('@') ? identifier.toLowerCase().slice(0, 254) : '', ip: clientIp(req),
    user_agent: String(req.headers['user-agent'] ?? '').slice(0, 300), success, reason,
  }).then(({ error }) => { if (error && !['42P01', 'PGRST205', '42703'].includes(error.code ?? '')) console.error('Login attempt log failed:', error.message) }, () => {})
}

authRouter.post('/forgot-password', emailLimiter, async (req, res) => {
  const { email } = forgotSchema.parse(req.body ?? {})
  await auth.sendPasswordReset(email)
  res.json({ message: 'If that email has an account, a reset link is on its way.' })
})

authRouter.get('/me', requireAuth, async (req, res) => {
  const { user } = req as AuthedRequest
  res.json({ user: { id: user.id, email: user.email }, profile: await auth.getProfile(user.id) })
})

authRouter.post('/logout', requireAuth, async (req, res) => {
  await auth.logout((req as AuthedRequest).token)
  res.status(204).end()
})
