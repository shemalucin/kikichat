export const ADMIN_ROLES = ['super_admin', 'moderator', 'support_agent'] as const

export type AdminRole = (typeof ADMIN_ROLES)[number]

export const ADMIN_PERMISSIONS = [
  'overview.view',
  'users.view',
  'users.verify',
  'users.suspend',
  'users.ban',
  'content.view',
  'content.moderate',
  'content.remove',
  'reports.review',
  'ai_requests.review',
  'announcements.manage',
  'settings.manage',
  'audit.view',
  'support.manage',
  'recovery.manage',
  'admins.manage',
] as const

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number]

const permissionsByRole: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  super_admin: new Set(ADMIN_PERMISSIONS),
  moderator: new Set([
    'overview.view',
    'users.view',
    'users.verify',
    'users.suspend',
    'content.view',
    'content.moderate',
    'content.remove',
    'reports.review',
    'audit.view',
  ]),
  support_agent: new Set(['overview.view', 'support.manage']),
}

export function isAdminRole(role: unknown): role is AdminRole {
  return typeof role === 'string' && ADMIN_ROLES.includes(role as AdminRole)
}

export function hasAdminPermission(role: AdminRole, permission: AdminPermission): boolean {
  return permissionsByRole[role].has(permission)
}
