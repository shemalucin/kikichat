import { Router } from 'express'
import { z } from 'zod'
import { ApiError } from '../../lib/errors.js'
import { admin } from '../../lib/supabase.js'
import { ALL_PERMISSIONS, ROLE_INFO, adminOf, allow, check, logAdmin, uuid, type AdminRole } from './common.js'

export const rolesRouter = Router()

const roleEnum = z.enum(['super_admin', 'moderator', 'support_agent'])

async function adminDirectory() {
  const [{ data: rows, error }, usersResult] = await Promise.all([
    admin.from('admin_users').select('user_id, role, created_at, added_by').order('created_at'),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
  ])
  if (error) throw new ApiError(503, 'database_error', 'Administrator roles could not be loaded. Apply the latest admin migration and retry.')
  const users = usersResult.data?.users ?? []
  const ids = (rows ?? []).map((row) => row.user_id as string)
  const profiles = ids.length ? await admin.from('profiles').select('id, username, full_name, avatar_url').in('id', ids) : { data: [] }
  const byId = new Map(users.map((user) => [user.id, user]))
  const profileById = new Map((profiles.data ?? []).map((profile) => [profile.id, profile]))
  return (rows ?? []).map((row) => {
    const user = byId.get(row.user_id)
    const profile = profileById.get(row.user_id)
    return {
      id: row.user_id as string,
      email: user?.email ?? null,
      last_sign_in_at: user?.last_sign_in_at ?? null,
      role: row.role as AdminRole,
      created_at: row.created_at,
      username: profile?.username ?? null,
      full_name: profile?.full_name ?? null,
      avatar_url: profile?.avatar_url ?? null,
    }
  })
}

rolesRouter.get('/', allow('roles:read'), async (_req, res) => {
  const admins = await adminDirectory()
  const roles = (Object.keys(ROLE_INFO) as AdminRole[]).map((role) => ({
    role,
    label: ROLE_INFO[role].label,
    description: ROLE_INFO[role].description,
    permissions: ROLE_INFO[role].permissions,
    admins: admins.filter((entry) => entry.role === role),
  }))
  res.json({ roles, admins, permissions: ALL_PERMISSIONS })
})

rolesRouter.post('/admins', allow('roles:write'), async (req, res) => {
  const parsed = z.object({ email: z.string().trim().toLowerCase().email().max(254), role: roleEnum }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Enter a valid email address and role.')
  const { data: list, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (listError) throw new ApiError(503, 'database_error', 'Could not search accounts right now.')
  const user = list.users.find((entry) => (entry.email ?? '').toLowerCase() === parsed.data.email)
  if (!user) throw new ApiError(404, 'not_found', 'No KikiChat account uses that email. Ask them to sign up first.')
  check(await admin.from('admin_users').upsert({ user_id: user.id, role: parsed.data.role, added_by: adminOf(req).id }, { onConflict: 'user_id' }))
  await logAdmin(req, 'add_admin', user.id, { email: parsed.data.email, role: parsed.data.role })
  res.status(201).json({ ok: true })
})

rolesRouter.patch('/admins/:userId', allow('roles:write'), async (req, res) => {
  const userId = uuid(req.params.userId, 'admin id')
  const parsed = z.object({ role: roleEnum }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Choose a valid role.')
  const current = check(await admin.from('admin_users').select('user_id, role').eq('user_id', userId).maybeSingle()).data
  if (!current) throw new ApiError(404, 'not_found', 'That account is not an administrator.')
  const isLastSuper = current.role === 'super_admin' && parsed.data.role !== 'super_admin'
  if (isLastSuper) {
    const { count } = await admin.from('admin_users').select('*', { count: 'exact', head: true }).eq('role', 'super_admin')
    if ((count ?? 0) <= 1) throw new ApiError(409, 'last_super_admin', 'KikiChat needs at least one Super Admin.')
  }
  if (userId === adminOf(req).id && parsed.data.role !== 'super_admin') throw new ApiError(400, 'bad_request', 'You cannot lower your own role.')
  check(await admin.from('admin_users').update({ role: parsed.data.role }).eq('user_id', userId))
  await logAdmin(req, 'update_admin_role', userId, { role: parsed.data.role })
  res.json({ ok: true })
})

rolesRouter.delete('/admins/:userId', allow('roles:write'), async (req, res) => {
  const userId = uuid(req.params.userId, 'admin id')
  if (userId === adminOf(req).id) throw new ApiError(400, 'bad_request', 'You cannot remove your own administrator access.')
  const current = check(await admin.from('admin_users').select('user_id, role').eq('user_id', userId).maybeSingle()).data
  if (!current) throw new ApiError(404, 'not_found', 'That account is not an administrator.')
  if (current.role === 'super_admin') {
    const { count } = await admin.from('admin_users').select('*', { count: 'exact', head: true }).eq('role', 'super_admin')
    if ((count ?? 0) <= 1) throw new ApiError(409, 'last_super_admin', 'KikiChat needs at least one Super Admin.')
  }
  check(await admin.from('admin_users').delete().eq('user_id', userId))
  await logAdmin(req, 'remove_admin', userId, { role: current.role })
  res.json({ ok: true })
})
