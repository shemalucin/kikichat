import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { ApiError } from '../lib/errors.js'
import { admin } from '../lib/supabase.js'
import { clientKey } from '../middleware/rateLimit.js'

/**
 * Public appeals (`/api/appeals`). Suspended and banned members cannot sign in, so an appeal is
 * matched to the account by its username and registered email instead of a session.
 */
export const appealsRouter = Router()

const limiter = (limit: number) => rateLimit({
  windowMs: 60 * 60_000, limit, keyGenerator: clientKey, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Too many attempts. Please wait an hour and try again.' } },
})

const RESTRICTED = ['suspended', 'suspended_review', 'banned_forever']
const NO_MATCH = 'We could not find a restricted account with that username and email. Check both and try again.'

const submitInput = z.object({
  username: z.string().trim().regex(/^@?[a-zA-Z0-9_.]{3,30}$/, 'Enter your KikiChat username.'),
  email: z.string().trim().toLowerCase().email('Enter the email registered on the account.').max(254),
  message: z.string().trim().min(20, 'Explain your appeal in at least 20 characters.').max(3000),
})

async function findRestrictedAccount(username: string, email: string) {
  const handle = username.replace(/^@/, '').replace(/[\\%_]/g, (char) => `\\${char}`)
  const profile = (await admin.from('profiles').select('id, username, account_status, shadow_banned').ilike('username', handle).maybeSingle()).data
  if (!profile) return null
  const authUser = (await admin.auth.admin.getUserById(profile.id)).data.user
  if (!authUser?.email || authUser.email.toLowerCase() !== email) return null
  if (!RESTRICTED.includes(profile.account_status) && !profile.shadow_banned) return null
  return profile
}

appealsRouter.post('/', limiter(5), async (req, res) => {
  const parsed = submitInput.safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', parsed.error.issues[0]?.message ?? 'Check the appeal details.')
  const { username, email, message } = parsed.data
  const profile = await findRestrictedAccount(username, email)
  if (!profile) throw new ApiError(404, 'not_found', NO_MATCH)
  const status = profile.shadow_banned && !RESTRICTED.includes(profile.account_status) ? 'restricted' : profile.account_status
  const { data, error } = await admin.from('account_appeals')
    .insert({ user_id: profile.id, email, account_status: status, message })
    .select('reference, status, created_at').single()
  if (error) {
    if (error.code === '23505') throw new ApiError(409, 'already_open', 'You already have an appeal waiting for review. Track it with your reference number.')
    console.error('Appeal insert failed:', error.message)
    throw new ApiError(503, 'database_error', 'Your appeal could not be saved. Please try again.')
  }
  res.status(201).json({ appeal: data })
})

appealsRouter.post('/status', limiter(30), async (req, res) => {
  const parsed = z.object({
    reference: z.string().trim().toUpperCase().regex(/^AP-[A-F0-9]{8}$/, 'Enter the AP- reference you received.'),
    email: z.string().trim().toLowerCase().email().max(254),
  }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', parsed.error.issues[0]?.message ?? 'Enter your reference and email.')
  const { data } = await admin.from('account_appeals')
    .select('reference, status, admin_response, created_at, reviewed_at, email')
    .eq('reference', parsed.data.reference).maybeSingle()
  if (!data || data.email.toLowerCase() !== parsed.data.email) throw new ApiError(404, 'not_found', 'No appeal matches that reference and email.')
  res.json({ appeal: { reference: data.reference, status: data.status, admin_response: data.admin_response, created_at: data.created_at, reviewed_at: data.reviewed_at } })
})
