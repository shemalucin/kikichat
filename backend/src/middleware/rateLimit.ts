import { rateLimit } from 'express-rate-limit'

const limiter = (limit: number, skipSuccessfulRequests = false) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    skipSuccessfulRequests,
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
