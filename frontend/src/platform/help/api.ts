import { API_URL } from '../../config'
import { supabase } from '../../lib/supabase'

export class ApiClientError extends Error {
  status: number
  code: string
  fields?: Record<string, string>

  constructor(message: string, options: { status?: number; code?: string; fields?: Record<string, string> } = {}) {
    super(message)
    this.name = 'ApiClientError'
    this.status = options.status ?? 0
    this.code = options.code ?? ''
    this.fields = options.fields
  }
}

export async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(API_URL + '/api' + path, init).catch(() => null)
  const body = await response?.json().catch(() => null)
  if (!response?.ok || !body) {
    const message = body?.error?.message ?? body?.message ?? 'Can’t reach the server. Please try again.'
    throw new ApiClientError(message, { status: response?.status, code: body?.error?.code, fields: body?.error?.fields })
  }
  return body as T
}

export const json = (data: unknown, method = 'POST'): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
})

/** Calls a Help Center endpoint with the signed-in user's access token. */
export async function authedCall<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession()
  return call<T>(path, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      ...(data.session?.access_token ? { Authorization: 'Bearer ' + data.session.access_token } : {}),
    },
  })
}
