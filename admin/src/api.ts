import type { AdminIdentity, AdminSession } from './types'

export const API_BASE = import.meta.env.DEV ? '/api' : 'https://kikichatbackend.onrender.com/api'
const SESSION_KEY = 'kikichat.admin.session'

export class AdminApiError extends Error {
  constructor(message: string, readonly status: number, readonly code = '') {
    super(message)
    this.name = 'AdminApiError'
  }
}

type ApiErrorBody = { error?: { message?: string; code?: string }; message?: string }

export async function adminFetcher<T>(key: unknown): Promise<T> {
  if (!Array.isArray(key) || typeof key[0] !== 'string' || typeof key[1] !== 'string') {
    throw new AdminApiError('Invalid authenticated data key.', 400, 'invalid_key')
  }
  return request<T>(key[0], key[1])
}

let refreshInFlight: Promise<AdminSession> | null = null

function storeSession(session: AdminSession) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

async function refreshCurrentSession(): Promise<AdminSession> {
  const current = readSession()
  if (!current?.refresh_token) throw new AdminApiError('Your session has ended. Sign in again.', 401, 'session_expired')
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const result = await request<{ session?: AdminSession }>('/auth/refresh', undefined, {
        method: 'POST',
        body: JSON.stringify({ refreshToken: current.refresh_token }),
      })
      if (!result.session?.access_token) throw new AdminApiError('The session refresh returned no access token.', 502, 'missing_session')
      const renewed = { access_token: result.session.access_token, refresh_token: result.session.refresh_token, expires_at: result.session.expires_at }
      storeSession(renewed)
      return renewed
    })().catch((error: unknown) => {
      if (error instanceof AdminApiError && error.status === 401) sessionStorage.removeItem(SESSION_KEY)
      throw error
    }).finally(() => { refreshInFlight = null })
  }
  return refreshInFlight
}

export async function request<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const send = async (accessToken?: string) => {
    const headers = new Headers(init.headers)
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)
    if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    try {
      return await fetch(API_BASE + path, { ...init, headers, credentials: 'omit' })
    } catch {
      throw new AdminApiError('The KikiChat service could not be reached. Check backend availability and CORS.', 0, 'network_error')
    }
  }

  const savedSession = token ? readSession() : null
  let activeToken = savedSession?.access_token ?? token
  let response = await send(activeToken)
  const refreshable = Boolean(activeToken) && !['/auth/login', '/auth/refresh', '/auth/logout'].includes(path)
  if (response.status === 401 && refreshable) {
    const latest = readSession()
    if (latest && latest.access_token !== activeToken) {
      activeToken = latest.access_token
    } else if (latest?.refresh_token) {
      activeToken = (await refreshCurrentSession()).access_token
    }
    if (activeToken) response = await send(activeToken)
  }

  if (response.status === 204) return undefined as T
  const body = await response.json().catch(() => null) as (T & ApiErrorBody) | null
  if (!response.ok) {
    const message = body?.error?.message ?? body?.message ?? 'The request could not be completed.'
    const code = body?.error?.code ?? ''
    throw new AdminApiError(message, response.status, code)
  }
  if (body === null) throw new AdminApiError('The backend returned an unreadable response.', response.status, 'invalid_response')
  return body as T
}

export async function readHealth() {
  try {
    const response = await fetch(`${API_BASE}/health`, { credentials: 'omit' })
    const body = await response.json().catch(() => null) as { status?: string; message?: string; error?: string } | null
    return {
      ok: response.ok && body?.status === 'ok',
      status: body?.status ?? 'unavailable',
      httpStatus: response.status,
      message: body?.message ?? body?.error ?? 'The health endpoint returned no status detail.',
    }
  } catch {
    return { ok: false, status: 'unavailable', httpStatus: 0, message: 'The backend health endpoint could not be reached.' }
  }
}

export function readSession(): AdminSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as AdminSession
    if (!value.access_token || (value.expires_at && value.expires_at * 1000 <= Date.now() && !value.refresh_token)) {
      sessionStorage.removeItem(SESSION_KEY)
      return null
    }
    return value
  } catch {
    sessionStorage.removeItem(SESSION_KEY)
    return null
  }
}

export async function signIn(identifier: string, password: string) {
  const result = await request<{ session?: AdminSession }>('/auth/login', undefined, {
    method: 'POST',
    body: JSON.stringify({ identifier, password }),
  })
  const session = result.session
  if (!session?.access_token) throw new AdminApiError('The sign-in service did not return a session.', 502, 'missing_session')

  try {
    const identity = await request<AdminIdentity>('/admin/me', session.access_token)
    if (!identity.admin || !identity.role) {
      throw new AdminApiError('This account is not provisioned for KikiChat administration.', 403, 'not_admin')
    }
    const safeSession = { access_token: session.access_token, refresh_token: session.refresh_token, expires_at: session.expires_at }
    storeSession(safeSession)
    return { session: safeSession, identity }
  } catch (error) {
    await request('/auth/logout', session.access_token, { method: 'POST' }).catch(() => undefined)
    throw error
  }
}

export async function signOut(session: AdminSession | null) {
  try {
    if (session?.access_token) {
      const stored = readSession()
      let accessToken = stored?.access_token ?? session.access_token
      if (stored?.refresh_token && stored.expires_at && stored.expires_at * 1000 <= Date.now()) {
        accessToken = (await refreshCurrentSession()).access_token
      }
      await request('/auth/logout', accessToken, { method: 'POST' })
    }
  } finally {
    sessionStorage.removeItem(SESSION_KEY)
  }
}
