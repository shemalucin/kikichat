import { Router } from 'express'
import { admin as db } from '../lib/supabase.js'
import { ApiError } from '../lib/errors.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { emailLimiter, loginLimiter, lookupLimiter, otpVerifyLimiter, refreshLimiter, registerLimiter } from '../middleware/rateLimit.js'
import { avatarUpload } from '../middleware/upload.js'
import * as auth from '../services/auth.service.js'
import { availabilitySchema, completePasswordResetSchema, forgotSchema, loginSchema, refreshSchema, registerSchema, resetOtpSchema, verifyOtpSchema } from '../validation/auth.js'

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

authRouter.post('/login', loginLimiter, async (req, res) => {
  const { identifier, password } = loginSchema.parse(req.body ?? {})
  res.json(await auth.login(identifier, password))
})

authRouter.post('/refresh', refreshLimiter, async (req, res) => {
  const { refreshToken } = refreshSchema.parse(req.body ?? {})
  res.json(await auth.refresh(refreshToken))
})

authRouter.post('/forgot-password', emailLimiter, async (req, res) => {
  const { email } = forgotSchema.parse(req.body ?? {})
  res.json(await auth.requestPasswordReset(email))
})

authRouter.post('/verify-reset-otp', otpVerifyLimiter, async (req, res) => {
  const { email, code } = resetOtpSchema.parse(req.body ?? {})
  res.json(await auth.verifyPasswordResetOtp(email, code))
})

authRouter.post('/complete-password-reset', otpVerifyLimiter, async (req, res) => {
  const { email, resetToken, password } = completePasswordResetSchema.parse(req.body ?? {})
  res.json(await auth.completePasswordReset(email, resetToken, password))
})


authRouter.get('/account-status', requireAuth, async (req, res) => {
  const { user } = req as AuthedRequest
  const { data, error } = await db.from('profiles')
    .select('id,username,full_name,avatar_url,account_status,suspended_until,suspension_reason,suspension_started_at')
    .eq('id', user.id).maybeSingle()
  if (error) throw new ApiError(503, 'account_status_unavailable', 'Your account status could not be checked. Please retry.')
  if (!data) throw new ApiError(404, 'profile_not_found', 'Your profile could not be found.')
  const { data: adminMember, error: adminLookupError } = await db.from('admin_users').select('user_id').eq('user_id', user.id).maybeSingle()
  if (adminLookupError) throw new ApiError(503, 'account_status_unavailable', 'Your account status could not be checked. Please retry.')
  if (adminMember) {
    if (data.account_status === 'suspended_review' || data.account_status === 'banned_forever') {
      await db.from('profiles').update({ account_status: 'active', suspended_until: null, suspension_reason: null, suspension_started_at: null, suspended_by: null }).eq('id', user.id)
    }
    await db.auth.admin.updateUserById(user.id, { ban_duration: 'none' })
    return res.json({ status: 'active', profile: { ...data, account_status: 'active', suspended_until: null, suspension_reason: null } })
  }
  if (data.account_status === 'suspended_review' && data.suspended_until && Date.parse(data.suspended_until) <= Date.now()) {
    await db.from('profiles').update({ account_status: 'active', suspended_until: null, suspension_reason: null, suspension_started_at: null }).eq('id', user.id)
    return res.json({ status: 'active', profile: data })
  }
  const resolvedStatus = ['suspended_review', 'banned_forever'].includes(data.account_status ?? '') ? 'suspended' : (data.account_status ?? 'active')
  res.json({ status: resolvedStatus, profile: data })
})

authRouter.get('/data-export', requireAuth, async (req, res) => {
  const userId = (req as AuthedRequest).user.id
  const exportData: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    account: null,
    posts: [], stories: [], follows: [], followers: [], likes: [], comments: [],
    messagesSent: [], notifications: [], drafts: [], supportRequests: [],
  }
  const jobs: Array<[string, string, string]> = [
    ['account','profiles','id'], ['posts','posts','user_id'], ['stories','stories','user_id'],
    ['follows','follows','follower_id'], ['followers','follows','following_id'],
    ['likes','likes','user_id'], ['comments','comments','user_id'],
    ['messagesSent','messages','sender_id'], ['notifications','notifications','recipient_id'],
    ['drafts','content_drafts','user_id'], ['supportRequests','help_support_tickets','user_id'],
  ]
  for (const [key, table, column] of jobs) {
    try {
      const { data, error } = await db.from(table).select('*').eq(column, userId).limit(10000)
      if (error) continue
      exportData[key] = key === 'account' ? data?.[0] ?? null : data ?? []
    } catch { /* optional feature table */ }
  }
  try {
    const { data: conversations } = await db.from('conversations').select('id').or(`user1_id.eq.${userId},user2_id.eq.${userId}`).limit(5000)
    const conversationIds = (conversations ?? []).map((row) => row.id)
    if (conversationIds.length) {
      const { data: messages } = await db.from('messages').select('*').in('conversation_id', conversationIds).order('created_at').limit(20000)
      exportData.messages = messages ?? []
    } else exportData.messages = []
  } catch { exportData.messages = [] }
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="kikichat-my-information.json"')
  res.json(exportData)
})

authRouter.get('/me', requireAuth, async (req, res) => {
  const { user } = req as AuthedRequest
  res.json({ user: { id: user.id, email: user.email }, profile: await auth.getProfile(user.id) })
})

authRouter.post('/logout', requireAuth, async (req, res) => {
  await auth.logout((req as AuthedRequest).token)
  res.status(204).end()
})
