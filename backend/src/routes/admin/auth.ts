import { Router, type Request } from 'express'
import { z } from 'zod'
import { rateLimit } from 'express-rate-limit'
import { env } from '../../config/env.js'
import { ApiError } from '../../lib/errors.js'
import { admin, publicClient } from '../../lib/supabase.js'
import { requireAuth, type AuthedRequest } from '../../middleware/auth.js'
import { clientIp } from '../../middleware/blockedIps.js'
import { clientKey } from '../../middleware/rateLimit.js'
import { adminOf, loadAdmin, logAdmin, requireAdmin } from './common.js'

export const adminAuthRouter = Router()

const loginLimit = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: clientKey,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Too many attempts. Wait 15 minutes, then try again.' } },
})

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
})
const passwordSchema = z.string().min(8, 'Use at least 8 characters.').max(200).refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), 'Use at least one letter and one number.')

type Session = { access_token: string; refresh_token: string; expires_at?: number }
const toSession = (session: Session | null) => session && ({
  access_token: session.access_token,
  refresh_token: session.refresh_token,
  expires_at: session.expires_at,
})

async function recordAttempt(scope: 'admin' | 'app', email: string, req: Request, success: boolean, reason = '') {
  await admin.from('login_attempts').insert({
    scope,
    email: email.slice(0, 254),
    ip: clientIp(req),
    user_agent: String(req.headers['user-agent'] ?? '').slice(0, 300),
    success,
    reason: reason.slice(0, 120),
  }).then(({ error }) => { if (error && !['42P01', 'PGRST205', '42703'].includes(error.code ?? '')) console.error('Login attempt log failed:', error.message) }, () => {})
}

adminAuthRouter.post('/login', loginLimit, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Enter your administrator email and password.')
  const { email, password } = parsed.data

  const { data, error } = await publicClient().auth.signInWithPassword({ email, password })
  if (error || !data.session || !data.user) {
    await recordAttempt('admin', email, req, false, error?.code ?? 'invalid_credentials')
    throw new ApiError(401, 'invalid_credentials', 'Incorrect email or password.')
  }

  // The owner address configured for KikiChat becomes a Super Admin once, on its first admin sign-in.
  if (email === env.ADMIN_EMAIL.toLowerCase()) {
    await admin.from('admin_users').upsert({ user_id: data.user.id, role: 'super_admin' }, { onConflict: 'user_id', ignoreDuplicates: true })
  }

  const ctx = await loadAdmin(data.user.id, data.user.email ?? email)
  if (!ctx) {
    await admin.auth.admin.signOut(data.session.access_token, 'local')
    await recordAttempt('admin', email, req, false, 'not_admin')
    throw new ApiError(403, 'forbidden', 'This account is not an administrator.')
  }

  await recordAttempt('admin', email, req, true)
  const profile = await admin.from('profiles').select('id, username, full_name, avatar_url').eq('id', ctx.id).maybeSingle()
  res.json({ session: toSession(data.session), admin: { ...ctx, profile: profile.data ?? null } })
})

adminAuthRouter.post('/refresh', async (req, res) => {
  const parsed = z.object({ refresh_token: z.string().min(10).max(2000) }).safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Missing refresh token.')
  const { data, error } = await publicClient().auth.refreshSession({ refresh_token: parsed.data.refresh_token })
  if (error || !data.session || !data.user) throw new ApiError(401, 'unauthorized', 'Your administrator session has ended. Sign in again.')
  const ctx = await loadAdmin(data.user.id, data.user.email ?? '')
  if (!ctx) throw new ApiError(403, 'forbidden', 'This account is no longer an administrator.')
  res.json({ session: toSession(data.session), admin: ctx })
})

adminAuthRouter.get('/me', requireAuth, requireAdmin, async (req, res) => {
  const ctx = adminOf(req)
  const profile = await admin.from('profiles').select('id, username, full_name, avatar_url').eq('id', ctx.id).maybeSingle()
  res.json({ admin: { ...ctx, profile: profile.data ?? null } })
})

adminAuthRouter.post('/logout', requireAuth, async (req, res) => {
  const { error } = await admin.auth.admin.signOut((req as AuthedRequest).token, 'local')
  if (error && ![401, 403, 404].includes(error.status ?? 0)) console.error('Admin sign-out failed:', error.message)
  res.status(204).end()
})

adminAuthRouter.post('/change-password', requireAuth, requireAdmin, async (req, res) => {
  const parsed = z.object({ current_password: z.string().min(1).max(200), new_password: passwordSchema }).safeParse(req.body)
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0] === 'new_password' ? 'new_password' : 'form'
    throw new ApiError(400, 'weak_password', 'Choose a new password with at least 8 characters, including a letter and a number.', { [String(field)]: 'Check this field.' })
  }
  const ctx = adminOf(req)
  const email = (req as AuthedRequest).user.email
  if (!email) throw new ApiError(400, 'bad_request', 'This administrator account has no email address.')
  const check = await publicClient().auth.signInWithPassword({ email, password: parsed.data.current_password })
  if (check.error || !check.data.session) throw new ApiError(400, 'invalid_credentials', 'Your current password is incorrect.')
  await admin.auth.admin.signOut(check.data.session.access_token, 'local')
  const { error } = await admin.auth.admin.updateUserById(ctx.id, { password: parsed.data.new_password })
  if (error) throw new ApiError(400, 'password_not_changed', error.code === 'weak_password' ? 'Choose a stronger password.' : 'The password could not be changed. Try again.')
  await logAdmin(req, 'admin_change_password', ctx.id, {})
  res.json({ ok: true })
})

export { recordAttempt }
