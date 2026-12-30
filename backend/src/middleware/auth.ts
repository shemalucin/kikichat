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
  Object.assign(req, { user: data.user, token })
  const now = Date.now()
  if (now - (lastSeenWrites.get(data.user.id) ?? 0) > 60_000) {
    lastSeenWrites.set(data.user.id, now)
    void admin.from('profiles').update({ last_seen_at: new Date(now).toISOString() }).eq('id', data.user.id)
  }
  next()
}
