import type { User } from '@supabase/supabase-js'
import type { Request, RequestHandler } from 'express'
import { ApiError } from '../lib/errors.js'
import { admin } from '../lib/supabase.js'

export type AuthedRequest = Request & { user: User; token: string }
const lastSeenWrites = new Map<string, number>()

/** Protects a route: the request must carry a valid Supabase access token. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return next(new ApiError(401, 'unauthorized', 'Sign in to continue.'))
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) return next(new ApiError(401, 'unauthorized', 'Your session has ended. Sign in again.'))
  const profile = await admin.from('profiles').select('account_status,suspended_until').eq('id', data.user.id).maybeSingle()
  if (profile.error) return next(new ApiError(503, 'account_status_unavailable', 'Could not verify account access. Try again shortly.'))
  const status = profile.data?.account_status ?? 'active'
  const suspendedUntil = profile.data?.suspended_until ? Date.parse(profile.data.suspended_until) : null
  if (status === 'banned_forever' || (status === 'suspended_review' && (suspendedUntil === null || suspendedUntil > Date.now()))) {
    return next(new ApiError(403, 'account_restricted', 'This account is temporarily or permanently restricted. Contact KikiChat Support.'))
  }
  if (status === 'suspended_review' && suspendedUntil !== null && suspendedUntil <= Date.now()) {
    void admin.from('profiles').update({ account_status: 'active', suspended_until: null }).eq('id', data.user.id)
  }
  Object.assign(req, { user: data.user, token })
  const now = Date.now()
  if (now - (lastSeenWrites.get(data.user.id) ?? 0) > 60_000) {
    lastSeenWrites.set(data.user.id, now)
    void admin.from('profiles').update({ last_seen_at: new Date(now).toISOString() }).eq('id', data.user.id)
  }
  next()
}
