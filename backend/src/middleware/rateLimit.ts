import type { Request } from 'express'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'

// Render puts Cloudflare in front of the app, which sets the visitor's real address in this header.
// Elsewhere the header could be forged, so it is only read on Render (which sets RENDER=true).
export const clientKey = (req: Request) =>
  ipKeyGenerator((process.env.RENDER && req.get('cf-connecting-ip')) || req.ip || 'unknown')

const limiter = (limit: number, skipSuccessfulRequests = false) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    skipSuccessfulRequests,
    keyGenerator: clientKey,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Too many attempts. Wait 15 minutes, then try again.' } },
  })

export const loginLimiter = limiter(10, true) // only failed sign-ins count
export const registerLimiter = limiter(20)
export const emailLimiter = limiter(5)
export const lookupLimiter = limiter(120)
export const otpVerifyLimiter = limiter(10, true)
export const otpResendLimiter = limiter(8)
export const reportLimiter = limiter(20)
