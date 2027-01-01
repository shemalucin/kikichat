import type { RequestHandler } from 'express'
import { ApiError } from './errors.js'
import { admin } from './supabase.js'
import type { AuthedRequest } from '../middleware/auth.js'
import { hasAdminPermission, isAdminRole, type AdminPermission } from './admin-permissions.js'

export async function getAdminRole(userId: string) {
  const { data, error } = await admin.from('admin_users').select('role').eq('user_id', userId).maybeSingle()
  if (error) throw new ApiError(503, 'admin_access_unavailable', 'Administrator access could not be verified. Please retry.')
  return isAdminRole(data?.role) ? data.role : null
}

export async function assertAdminPermission(userId: string, permission: AdminPermission) {
  const role = await getAdminRole(userId)
  if (!role) throw new ApiError(403, 'forbidden', 'An authorized administrator account is required.')
  if (!hasAdminPermission(role, permission)) throw new ApiError(403, 'forbidden', 'Your administrator role cannot perform this operation.')
  return role
}

export const requireAdminPermission = (permission: AdminPermission): RequestHandler => async (req, _res, next) => {
  try {
    const role = await assertAdminPermission((req as AuthedRequest).user.id, permission)
    Object.assign(req, { adminRole: role })
    next()
  } catch (error) {
    next(error)
  }
}
