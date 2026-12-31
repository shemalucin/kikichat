import type { User } from '@supabase/supabase-js'
import type { Request, RequestHandler } from 'express'
import { ApiError } from '../lib/errors.js'
import { admin } from '../lib/supabase.js'

export type AuthedRequest = Request & { user: User; token: string }

/** Protects a route: the request must carry a valid Supabase access token. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return next(new ApiError(401, 'unauthorized', 'Sign in to continue.'))
  const { data, error } = await admin.auth.getUser(token)
  if (error) {
    // Do not tell users their token is invalid when Supabase itself is restricted or unavailable.
    const upstreamStatus = Number((error as { status?: number }).status)
    if (upstreamStatus === 402 || upstreamStatus >= 500) {
      return next(new ApiError(503, 'auth_unavailable', 'Authentication is temporarily unavailable. Please try again shortly.'))
    }
    return next(new ApiError(401, 'unauthorized', 'Your session has ended. Sign in again.'))
  }
  if (!data.user) return next(new ApiError(401, 'unauthorized', 'Your session has ended. Sign in again.'))
  Object.assign(req, { user: data.user, token })
  next()
}
