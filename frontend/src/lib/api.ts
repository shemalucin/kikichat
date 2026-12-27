const BASE_URL = import.meta.env.VITE_API_URL ?? '' // empty in development: Vite proxies /api

export type Tokens = { access_token: string; refresh_token: string }

export class ApiError extends Error {
  code: string
  fields: Record<string, string>

  constructor(message: string, code = 'network', fields: Record<string, string> = {}) {
    super(message)
    this.code = code
    this.fields = fields
  }
}

const OFFLINE = 'Can’t reach the server. Check that the backend is running, then try again.'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${BASE_URL}/api/auth${path}`, init)
  } catch {
    throw new ApiError(OFFLINE)
  }
  const body = await response.json().catch(() => null)
  if (!response.ok || !body) {
    const error = body?.error
    throw new ApiError(error?.message ?? OFFLINE, error?.code, error?.fields)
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
  resendOtp: (email: string) =>
    request<{ message: string; expiresAt?: string }>('/resend-otp', json({ email })),
  forgotPassword: (email: string) => request<{ message: string }>('/forgot-password', json({ email })),
  usernameAvailable: (username: string, signal: AbortSignal) =>
    request<{ available: boolean }>(`/username-available?username=${encodeURIComponent(username)}`, { signal }),
}
