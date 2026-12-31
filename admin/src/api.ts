declare global {
  interface Window { KIKICHAT_ADMIN_API_URL?: string; KIKICHAT_API_URL?: string }
}

const query = new URLSearchParams(window.location.search).get('api')
export const API_URL = ((import.meta.env.DEV && query) || window.KIKICHAT_ADMIN_API_URL || window.KIKICHAT_API_URL || import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

export type Permission =
  | 'dashboard:read' | 'users:read' | 'users:write' | 'users:delete'
  | 'verification:read' | 'verification:review' | 'roles:read' | 'roles:write'
  | 'moderation:read' | 'moderation:write' | 'reports:read' | 'reports:write'
  | 'support:read' | 'support:write' | 'announcements:read' | 'announcements:write'
  | 'settings:read' | 'settings:write' | 'logs:read' | 'security:read' | 'security:write'
  | 'monetization:read' | 'monetization:write' | 'trending:read' | 'trending:write'
  | 'system:read' | 'backup:write' | 'ai:read' | 'ai:write'

export type AdminRole = 'super_admin' | 'moderator' | 'support_agent'
export type AdminProfile = { id: string; username?: string; full_name?: string; avatar_url?: string | null }
export type Admin = { id: string; email: string; role: AdminRole; permissions: Permission[]; profile?: AdminProfile | null }
type Session = { access_token: string; refresh_token: string; expires_at?: number }
type Stored = { session: Session; admin: Admin }

const KEY = 'kikichat.admin.session'
const listeners = new Set<() => void>()
export const onAuthChange = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
const emit = () => listeners.forEach((listener) => listener())

let stored: Stored | null = read()

function read(): Stored | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Stored
    return parsed?.session?.access_token ? parsed : null
  } catch { return null }
}

function write(next: Stored | null) {
  stored = next
  try { if (next) sessionStorage.setItem(KEY, JSON.stringify(next)); else sessionStorage.removeItem(KEY) } catch { /* storage may be disabled */ }
  emit()
}

export const currentAdmin = () => stored?.admin ?? null
export const isSignedIn = () => Boolean(stored?.session?.access_token)
export const updateCachedAdmin = (admin: Admin) => { if (stored) write({ ...stored, admin }) }

export class ApiError extends Error {
  status: number
  code: string
  fields?: Record<string, string>
  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

async function raw(path: string, init: RequestInit = {}) {
  const url = path.startsWith('http') ? path : `${API_URL}${path}`
  try {
    return await fetch(url, init)
  } catch {
    throw new ApiError(0, 'network_error', 'Could not reach the KikiChat API. Check your connection or the backend address.')
  }
}

async function parse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T
  const body = await response.json().catch(() => null) as { error?: { code?: string; message?: string; fields?: Record<string, string> } } | T | null
  if (!response.ok) {
    const error = (body as { error?: { code?: string; message?: string; fields?: Record<string, string> } } | null)?.error
    throw new ApiError(response.status, error?.code ?? 'request_failed', error?.message ?? `The request failed (${response.status}).`, error?.fields)
  }
  return body as T
}

let refreshing: Promise<boolean> | null = null
async function refresh(): Promise<boolean> {
  if (!stored?.session.refresh_token) return false
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const response = await raw('/api/admin/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: stored?.session.refresh_token }) })
        if (!response.ok) return false
        const data = await parse<{ session: Session; admin: Admin }>(response)
        write({ session: data.session, admin: data.admin })
        return true
      } catch { return false } finally { refreshing = null }
    })()
  }
  return refreshing
}

/** Authenticated request to the Admin Panel API, with one automatic session refresh on expiry. */
export async function api<T>(path: string, options: { method?: string; body?: unknown; retry?: boolean } = {}): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = {}
  if (stored?.session.access_token) headers.Authorization = `Bearer ${stored.session.access_token}`
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await raw(path, { method, headers, body: options.body !== undefined ? JSON.stringify(options.body) : undefined })
  if (response.status === 401 && options.retry !== false && stored?.session.refresh_token) {
    if (await refresh()) return api<T>(path, { ...options, retry: false })
    write(null)
  }
  return parse<T>(response)
}

export async function login(email: string, password: string): Promise<Admin> {
  const response = await raw('/api/admin/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
  const data = await parse<{ session: Session; admin: Admin }>(response)
  write({ session: data.session, admin: data.admin })
  return data.admin
}

export async function logout() {
  try {
    if (stored?.session.access_token) await api('/api/admin/auth/logout', { method: 'POST', retry: false })
  } catch { /* the local session is cleared either way */ }
  write(null)
}

export async function changePassword(currentPassword: string, newPassword: string) {
  await api<{ ok: true }>('/api/admin/auth/change-password', { method: 'POST', body: { current_password: currentPassword, new_password: newPassword } })
}

/** Downloads an authenticated file (for JSON backups) through the browser. */
export async function download(path: string, fallbackName: string) {
  const response = await raw(path, { headers: { Authorization: `Bearer ${stored?.session.access_token ?? ''}` } })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string } } | null
    throw new ApiError(response.status, 'download_failed', body?.error?.message ?? 'The download could not be prepared.')
  }
  const blob = await response.blob()
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
