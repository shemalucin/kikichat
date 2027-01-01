import { describe, expect, test } from 'bun:test'
import { hasAdminPermission, isAdminRole, type AdminPermission } from '../src/lib/admin-permissions.js'

const permissions: AdminPermission[] = [
  'overview.view', 'users.view', 'users.verify', 'users.suspend', 'users.ban', 'content.view',
  'content.moderate', 'content.remove', 'reports.review', 'ai_requests.review', 'announcements.manage',
  'settings.manage', 'audit.view', 'support.manage', 'recovery.manage', 'admins.manage',
]

describe('admin role permissions', () => {
  test('super administrators can perform every defined operation', () => {
    for (const permission of permissions) expect(hasAdminPermission('super_admin', permission)).toBe(true)
  })

  test('moderators can moderate but cannot manage admins, settings, support, or recovery documents', () => {
    expect(hasAdminPermission('moderator', 'reports.review')).toBe(true)
    expect(hasAdminPermission('moderator', 'content.remove')).toBe(true)
    expect(hasAdminPermission('moderator', 'admins.manage')).toBe(false)
    expect(hasAdminPermission('moderator', 'settings.manage')).toBe(false)
    expect(hasAdminPermission('moderator', 'support.manage')).toBe(false)
    expect(hasAdminPermission('moderator', 'recovery.manage')).toBe(false)
  })

  test('support agents can handle tickets but not browse users or moderate content', () => {
    expect(hasAdminPermission('support_agent', 'support.manage')).toBe(true)
    expect(hasAdminPermission('support_agent', 'overview.view')).toBe(true)
    expect(hasAdminPermission('support_agent', 'users.view')).toBe(false)
    expect(hasAdminPermission('support_agent', 'content.moderate')).toBe(false)
    expect(hasAdminPermission('support_agent', 'audit.view')).toBe(false)
  })

  test('unknown role values fail closed', () => {
    expect(isAdminRole('super_admin')).toBe(true)
    expect(isAdminRole('admin')).toBe(false)
    expect(isAdminRole('owner')).toBe(false)
    expect(isAdminRole(null)).toBe(false)
    expect(isAdminRole('admin')).toBe(false)
  })
})
