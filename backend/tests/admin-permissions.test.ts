import { expect, test } from 'bun:test'
import { ALL_PERMISSIONS, ROLE_INFO, hasPermission, normalizeRole, permissionsFor } from '../src/routes/admin/permissions'

test('super admin receives every defined permission', () => {
  expect([...ROLE_INFO.super_admin.permissions].sort()).toEqual([...ALL_PERMISSIONS].sort())
  for (const permission of ALL_PERMISSIONS) expect(hasPermission('super_admin', permission)).toBe(true)
})

test('moderator can moderate content and review verification, but cannot change platform settings', () => {
  for (const permission of ['dashboard:read', 'users:read', 'moderation:write', 'reports:write', 'verification:review', 'trending:write', 'logs:read'] as const) {
    expect(hasPermission('moderator', permission)).toBe(true)
  }
  for (const permission of ['users:delete', 'users:write', 'roles:write', 'roles:read', 'settings:write', 'security:write', 'monetization:write', 'backup:write', 'support:write', 'announcements:write'] as const) {
    expect(hasPermission('moderator', permission)).toBe(false)
  }
})

test('support agent can handle support tickets and look up accounts without moderation powers', () => {
  for (const permission of ['dashboard:read', 'users:read', 'support:read', 'support:write', 'verification:read'] as const) {
    expect(hasPermission('support_agent', permission)).toBe(true)
  }
  for (const permission of ['moderation:write', 'reports:write', 'users:write', 'settings:read', 'logs:read', 'roles:read'] as const) {
    expect(hasPermission('support_agent', permission)).toBe(false)
  }
})

test('legacy admin rows become super admins and unknown roles get the least privilege', () => {
  expect(normalizeRole('admin')).toBe('super_admin')
  expect(normalizeRole('super_admin')).toBe('super_admin')
  expect(normalizeRole('moderator')).toBe('moderator')
  expect(normalizeRole('support_agent')).toBe('support_agent')
  expect(normalizeRole('owner')).toBe('support_agent')
  expect(normalizeRole(null)).toBe('support_agent')
  expect(permissionsFor('made_up_role')).toEqual(ROLE_INFO.support_agent.permissions)
})

test('permission catalogue is unique and every role only lists known permissions', () => {
  expect(new Set(ALL_PERMISSIONS).size).toBe(ALL_PERMISSIONS.length)
  for (const role of Object.values(ROLE_INFO)) {
    expect(role.label.length).toBeGreaterThan(2)
    expect(role.description.length).toBeGreaterThan(10)
    for (const permission of role.permissions) expect((ALL_PERMISSIONS as readonly string[]).includes(permission)).toBe(true)
  }
})
