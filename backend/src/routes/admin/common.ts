import type { Request, RequestHandler } from 'express'
import { ApiError } from '../../lib/errors.js'
import { admin } from '../../lib/supabase.js'
import type { AuthedRequest } from '../../middleware/auth.js'
import { clientIp } from '../../middleware/blockedIps.js'
import { ALL_PERMISSIONS, ROLE_INFO, normalizeRole, type AdminRole, type Permission } from './permissions.js'

export { ALL_PERMISSIONS, ROLE_INFO, normalizeRole }
export type { AdminRole, Permission }

export type AdminContext = { id: string; email: string; role: AdminRole; permissions: Permission[] }
export type AdminRequest = AuthedRequest & { admin?: AdminContext }

export async function loadAdmin(userId: string, email: string): Promise<AdminContext | null> {
  const { data, error } = await admin.from('admin_users').select('role').eq('user_id', userId).maybeSingle()
  if (error) {
    // Before the admin-panel migration the role column may be missing; any admin_users row is still an administrator.
    if (!['42703', 'PGRST204', '42P01', 'PGRST205'].includes(error.code ?? '')) console.error('Admin lookup failed:', error.message)
    if (error.code === '42703' || error.code === 'PGRST204') {
      const legacy = await admin.from('admin_users').select('user_id').eq('user_id', userId).maybeSingle()
      return legacy.data ? { id: userId, email, role: 'super_admin', permissions: [...ALL_PERMISSIONS] } : null
    }
    return null
  }
  if (!data) return null
  const role = normalizeRole((data as { role?: string }).role)
  return { id: userId, email, role, permissions: ROLE_INFO[role].permissions }
}

export const requireAdmin: RequestHandler = async (req, _res, next) => {
  const authed = req as AdminRequest
  const ctx = await loadAdmin(authed.user.id, authed.user.email ?? '')
  if (!ctx) return next(new ApiError(403, 'forbidden', 'Administrator access is required.'))
  authed.admin = ctx
  next()
}

export const allow = (permission: Permission): RequestHandler => (req, _res, next) => {
  const ctx = (req as AdminRequest).admin
  if (!ctx?.permissions.includes(permission)) return next(new ApiError(403, 'forbidden', 'Your administrator role does not include this permission.'))
  next()
}

export const adminOf = (req: Request) => {
  const ctx = (req as AdminRequest).admin
  if (!ctx) throw new ApiError(403, 'forbidden', 'Administrator access is required.')
  return ctx
}

export function check<T extends { error: { message: string; code?: string } | null }>(result: T): T {
  if (result.error) {
    console.error(`Admin database error${result.error.code ? ` (${result.error.code})` : ''}:`, result.error.message)
    throw new ApiError(503, 'database_error', 'The database request failed. Please retry in a moment.')
  }
  return result
}

export function uuid(value: unknown, label = 'id') {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new ApiError(400, 'bad_request', `Invalid ${label}.`)
  }
  return value
}

export const escapeLike = (value: string) => value.replace(/[\\%_]/g, '').slice(0, 80)

export function paging(req: Request, maxLimit = 100) {
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1)
  const limit = Math.min(maxLimit, Math.max(5, Number.parseInt(String(req.query.limit ?? '25'), 10) || 25))
  return { page, limit, from: (page - 1) * limit, to: (page - 1) * limit + limit - 1 }
}

export const dateKey = (date: Date) => date.toISOString().slice(0, 10)

export function logAdmin(req: Request, action: string, target: string | null = null, details: Record<string, unknown> = {}) {
  const ctx = (req as AdminRequest).admin
  const row = {
    admin_id: ctx?.id ?? null,
    action: action.slice(0, 120),
    target: target ? String(target).slice(0, 200) : null,
    details: details as Record<string, unknown>,
    ip: clientIp(req),
    user_agent: String(req.headers['user-agent'] ?? '').slice(0, 300),
  }
  return admin.from('admin_audit_log').insert(row).then(({ error }) => {
    if (error) console.error('Admin audit log failed:', error.message)
  }, (error) => console.error('Admin audit log failed:', error))
}

/** Sends a notification through the real notifications inbox; never throws. */
export async function notifyUser(userId: string | null | undefined, input: { title: string; body: string; priority?: 'normal' | 'high' | 'critical'; target_url?: string }) {
  if (!userId) return false
  const { error } = await admin.from('notifications').insert({
    recipient_id: userId, type: 'system', category: 'system', priority: input.priority ?? 'normal',
    title: input.title.slice(0, 120), body: input.body.slice(0, 1000), target_url: input.target_url ?? '#/notifications',
  })
  return !error
}
