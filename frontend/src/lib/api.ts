import { API_URL } from '../config'

export type Tokens = { access_token: string; refresh_token: string }

export class ApiError extends Error {
  code: string
  fields: Record<string, string>

  constructor(message: string, code = 'request_failed', fields: Record<string, string> = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.fields = fields
  }
}

const FRIENDLY_MESSAGES: Record<string, string> = {
  invalid_credentials: 'That email or username and password do not match.',
  email_not_confirmed: 'Please verify your email address before signing in.',
  email_taken: 'An account already uses this email. Try signing in instead.',
  username_taken: 'That username is already in use. Please choose another.',
  weak_password: 'Please choose a stronger password.',
  email_rejected: 'Please check your email address and try again.',
  signup_disabled: 'New account registration is temporarily unavailable. Please try again later.',
  user_banned: 'This account is currently unavailable. Please contact support.',
  rate_limited: 'You’ve tried too many times. Please wait a few minutes and try again.',
  validation_failed: 'Please check the information you entered and try again.',
  upload_rejected: 'Please choose a supported image under 5 MB.',
  too_large: 'That file or request is too large. Please try a smaller one.',
  not_found: 'We couldn’t find what you were looking for.',
  auth_unavailable: 'Sign-in is temporarily unavailable. Please wait a moment and try again.',
  server_error: 'Something went wrong. Please try again in a moment.',
}

const WAIT_MESSAGE = 'Please wait a moment or check your internet connection, then try again.'
const SERVICE_MESSAGE = 'KikiChat is taking a little longer to start. Please wait while we reconnect.'

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

/**
 * Render free services can sleep while idle. A lightweight health request wakes
 * the service before an action is sent. Retry transient DNS/network/5xx failures
 * with bounded backoff; never expose browser, server, or database diagnostics.
 */
async function wakeBackend(signal?: AbortSignal): Promise<void> {
  const healthUrl = `${API_URL}/api/health`
  const delays = [0, 1800, 3000, 5000, 7000, 9000, 9000, 9000]
  let lastStatus = 0

  for (let attempt = 0; attempt < delays.length; attempt++) {
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError')
    if (delays[attempt]) await sleep(delays[attempt])
    try {
      const response = await fetch(healthUrl, {
        method: 'GET',
        cache: 'no-store',
        signal: signal ?? AbortSignal.timeout(12000),
        headers: { Accept: 'application/json' },
      })
      lastStatus = response.status
      if (response.ok) return
      if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) {
        throw new ApiError(WAIT_MESSAGE, 'service_unavailable')
      }
    } catch (error) {
      if (error instanceof ApiError) throw error
      if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError')
      // A DNS/network failure may be temporary. Keep retrying until the bounded
      // wake-up window expires, then show one calm, actionable message.
    }
  }

  throw new ApiError(lastStatus >= 500 ? SERVICE_MESSAGE : WAIT_MESSAGE, 'network_unavailable')
}

function safeFields(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  const entries = Object.entries(value as Record<string, unknown>)
  return Object.fromEntries(entries.filter((entry): entry is [string, string] =>
    typeof entry[1] === 'string' && entry[1].length <= 160 &&
    !/(supabase|postgres|database|sql|stack|exception|undefined|null|failed to fetch|https?:\/\/)/i.test(entry[1])))
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const signal = init.signal ?? undefined
  await wakeBackend(signal)

  let response: Response
  try {
    response = await fetch(`${API_URL}/api/auth${path}`, {
      ...init,
      signal,
      headers: { Accept: 'application/json', ...init.headers },
    })
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError')
    throw new ApiError(WAIT_MESSAGE, 'network_unavailable')
  }

  const body = await response.json().catch(() => null)
  if (!response.ok || !body) {
    const error = body?.error
    const code = typeof error?.code === 'string' ? error.code : 'request_failed'
    const message = FRIENDLY_MESSAGES[code] ??
      (response.status === 401 ? FRIENDLY_MESSAGES.invalid_credentials :
        response.status === 429 ? FRIENDLY_MESSAGES.rate_limited :
          response.status >= 500 ? SERVICE_MESSAGE : WAIT_MESSAGE)
    throw new ApiError(message, code, safeFields(error?.fields))
  }
  return body as T
}

const json = (data: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
})

export const api = {
  login: (identifier: string, password: string) =>
    request<{ session: Tokens }>('/login', json({ identifier, password })),
  register: (data: FormData) =>
    request<{ verificationRequired: true; email: string; expiresAt: string; resendAfterSeconds: number; warning?: string }>(
      '/register', { method: 'POST', body: data }),
  verifyOtp: (email: string, code: string) =>
    request<{ session: Tokens }>('/verify-otp', json({ email, code })),
  resendOtp: (email: string) => request<{ message: string; expiresAt?: string }>('/resend-otp', json({ email })),
  forgotPassword: (email: string) => request<{ message: string }>('/forgot-password', json({ email })),
  usernameAvailable: (username: string, signal: AbortSignal) =>
    request<{ available: boolean }>(`/username-available?username=${encodeURIComponent(username)}`, { signal }),
}
