import { API_URL } from '../config'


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
    response = await fetch(`${API_URL}/api/auth${path}`, init)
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
    request<{ message: string; expiresAt?: string; expiresInSeconds?: number }>('/resend-otp', json({ email })),
  forgotPassword: (email: string) => request<{ message: string; expiresInSeconds: number; resendAfterSeconds: number }>('/forgot-password', json({ email })),
  verifyPasswordResetOtp: (email: string, code: string) => request<{ resetToken: string; expiresInSeconds: number }>('/verify-password-reset-otp', json({ email, code })),
  resendPasswordResetOtp: (email: string) => request<{ message: string; expiresInSeconds: number; resendAfterSeconds: number }>('/resend-password-reset-otp', json({ email })),
  completePasswordReset: (email: string, resetToken: string, password: string, confirmPassword: string) => request<{ message: string }>('/reset-password', json({ email, resetToken, password, confirmPassword })),
  usernameAvailable: (username: string, signal: AbortSignal) =>
    request<{ available: boolean }>(`/username-available?username=${encodeURIComponent(username)}`, { signal }),
}


export async function submitContentReport(token: string, input: { targetType: 'post' | 'comment' | 'user' | 'story'; targetId: string; reason: 'spam' | 'harassment' | 'hate' | 'nudity' | 'violence' | 'scam' | 'impersonation' | 'other'; details: string }) {
  let response: Response
  try {
    response = await fetch(API_URL + '/api/reports', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(input) })
  } catch { throw new ApiError(OFFLINE) }
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(body?.error?.message ?? 'Could not submit your report.', body?.error?.code ?? 'report_failed')
  return body as { ok: true; reportId: string }
}
