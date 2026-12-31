import { Router } from 'express'
import { z } from 'zod'
import { rateLimit } from 'express-rate-limit'
import { ApiError } from '../lib/errors.js'
import { admin } from '../lib/supabase.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { clientKey } from '../middleware/rateLimit.js'

export const verificationRouter = Router()
verificationRouter.use(requireAuth)

const requestLimit = rateLimit({ windowMs: 60 * 60_000, limit: 5, keyGenerator: clientKey, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Too many verification requests. Try again later.' } } })

/** The signed-in user's badges and latest verification requests. */
verificationRouter.get('/me', async (req, res) => {
  const me = (req as AuthedRequest).user.id
  const [badges, requests] = await Promise.all([
    admin.from('verified_badges').select('kind, created_at').eq('user_id', me),
    admin.from('verification_requests').select('id, kind, reason, status, review_note, created_at, reviewed_at').eq('user_id', me).order('created_at', { ascending: false }).limit(10),
  ])
  if (requests.error) {
    if (['42P01', 'PGRST205'].includes(requests.error.code ?? '')) return void res.json({ badges: (badges.data ?? []).map((row) => row.kind), requests: [], available: false })
    throw new ApiError(503, 'database_error', 'Verification status is unavailable right now.')
  }
  res.json({ badges: (badges.data ?? []).map((row) => row.kind), requests: requests.data ?? [], available: true })
})

/** Ask KikiChat to review the account for a verification badge. */
verificationRouter.post('/request', requestLimit, async (req, res) => {
  const me = (req as AuthedRequest).user.id
  const parsed = z.object({
    kind: z.enum(['verified', 'premium']).default('verified'),
    reason: z.string().trim().min(10, 'Tell us a little about your account (at least 10 characters).').max(1000),
    category: z.enum(['creator', 'public_figure', 'brand', 'organization', 'journalist', 'other']).default('creator'),
    known_as: z.string().trim().max(120).default(''),
    links: z.array(z.string().trim().max(300).regex(/^https:\/\/\S+$/i, 'Links must start with https://')).max(5, 'Add up to 5 links.').default([]),
  }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', parsed.error.issues[0]?.message ?? 'Describe why you are requesting verification.')
  const existing = await admin.from('verified_badges').select('kind').eq('user_id', me).eq('kind', parsed.data.kind).maybeSingle()
  if (existing.data) throw new ApiError(409, 'already_verified', 'Your account already has this badge.')
  const { kind, reason, category, known_as, links } = parsed.data
  const { data, error } = await admin.from('verification_requests').insert({ user_id: me, kind, reason, category, known_as, links }).select('id, kind, reason, status, created_at').single()
  if (error) {
    if (error.code === '23505') throw new ApiError(409, 'already_pending', 'You already have a verification request waiting for review.')
    if (['42P01', 'PGRST205'].includes(error.code ?? '')) throw new ApiError(503, 'unavailable', 'Verification requests are not available yet. Please try again later.')
    console.error('Verification request failed:', error.message)
    throw new ApiError(503, 'database_error', 'Your request could not be saved. Please try again.')
  }
  res.status(201).json({ request: data })
})
