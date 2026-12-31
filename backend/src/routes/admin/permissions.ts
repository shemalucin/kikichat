/** Role-based access control for the KikiChat Admin Panel (shared by the API and the panel UI). */

export const ALL_PERMISSIONS = [
  'dashboard:read',
  'users:read', 'users:write', 'users:delete',
  'verification:read', 'verification:review',
  'roles:read', 'roles:write',
  'moderation:read', 'moderation:write',
  'reports:read', 'reports:write',
  'support:read', 'support:write',
  'announcements:read', 'announcements:write',
  'settings:read', 'settings:write',
  'logs:read',
  'security:read', 'security:write',
  'monetization:read', 'monetization:write',
  'trending:read', 'trending:write',
  'system:read', 'backup:write',
  'ai:read', 'ai:write',
] as const

export type Permission = (typeof ALL_PERMISSIONS)[number]
export type AdminRole = 'super_admin' | 'moderator' | 'support_agent'

const MODERATOR_PERMISSIONS: Permission[] = [
  'dashboard:read', 'users:read', 'verification:read', 'verification:review',
  'moderation:read', 'moderation:write', 'reports:read', 'reports:write',
  'trending:read', 'trending:write', 'logs:read', 'announcements:read', 'support:read',
]
const SUPPORT_PERMISSIONS: Permission[] = [
  'dashboard:read', 'users:read', 'verification:read', 'support:read', 'support:write', 'announcements:read',
]

export const ROLE_INFO: Record<AdminRole, { label: string; description: string; permissions: Permission[] }> = {
  super_admin: { label: 'Super Admin', description: 'Full control of every module, setting and administrator.', permissions: [...ALL_PERMISSIONS] },
  moderator: { label: 'Moderator', description: 'Reviews content, reports, verification requests and trending.', permissions: MODERATOR_PERMISSIONS },
  support_agent: { label: 'Support Agent', description: 'Helps users through support tickets and account lookup.', permissions: SUPPORT_PERMISSIONS },
}

/** Legacy rows stored the role "admin"; those are Super Admins. Anything unknown becomes the least-privileged role. */
export function normalizeRole(role: unknown): AdminRole {
  if (role === 'super_admin' || role === 'admin') return 'super_admin'
  if (role === 'moderator') return 'moderator'
  return 'support_agent'
}

export const permissionsFor = (role: unknown): Permission[] => ROLE_INFO[normalizeRole(role)].permissions

export const hasPermission = (role: unknown, permission: Permission): boolean =>
  permissionsFor(role).includes(permission)
