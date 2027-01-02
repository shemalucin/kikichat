import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { ApiError } from '../lib/errors.js'
import { admin } from '../lib/supabase.js'
import { assertAdminPermission, getAdminRole, requireAdminPermission } from '../lib/admin-access.js'
import type { AdminPermission } from '../lib/admin-permissions.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { BADGE_TIERS, getBadges, setBadge, type BadgeTier } from '../lib/verification.js'

export const adminRouter = Router()

const isAdmin = async (id: string) => Boolean(await getAdminRole(id))
const roleSchema = z.enum(['super_admin', 'moderator', 'support_agent'])
const check = <T extends { error: { message: string } | null }>(result: T) => {
  if (result.error) throw new Error(result.error.message)
  return result
}
const uuid = (value: unknown) => {
  if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/i.test(value)) throw new ApiError(400, 'bad_request', 'Invalid id.')
  return value
}
const log = async (adminId: string, action: string, target: string) => check(await admin.from('admin_audit_log').insert({ admin_id: adminId, action, target }))
const DURATION = { suspend: '720h', ban: '876000h', restore: 'none' } as const

async function act(adminId: string, userId: string, action: string, reason = 'Account suspended by KikiChat administration.') {
  if (action === 'verify') {
    // Approved AI requests grant a blue tick, without replacing a tick an admin already chose.
    if (!(await getBadges([userId])).has(userId)) return setBadge(userId, 'blue', adminId)
  } else if (action in DURATION) {
    if (await isAdmin(userId)) throw new ApiError(400, 'bad_request', 'Admin accounts cannot be suspended.')
    check(await admin.auth.admin.updateUserById(userId, { ban_duration: action === 'suspend' || action === 'restore' ? 'none' : DURATION[action as keyof typeof DURATION] }))
    const accountStatus = action === 'ban' ? 'banned_forever' : action === 'suspend' ? 'suspended' : 'active'
    check(await admin.from('profiles').update({ account_status: accountStatus, suspended_until: action === 'suspend' ? new Date(Date.now() + 30 * 86400000).toISOString() : null, suspension_reason: action === 'suspend' ? reason : null, suspension_started_at: action === 'suspend' ? new Date().toISOString() : null, suspended_by: action === 'suspend' ? adminId : null, restored_at: action === 'restore' ? new Date().toISOString() : null }).eq('id', userId))
  } else throw new ApiError(400, 'bad_request', 'Unknown action.')
  await log(adminId, action, userId)
}

adminRouter.use(requireAuth)
adminRouter.get('/me', async (req, res) => {
  const user = (req as AuthedRequest).user
  const role = await getAdminRole(user.id)
  res.json({ admin: Boolean(role), role, userId: user.id, email: user.email ?? null })
})

const count = async (table: string, since?: string) => {
  let query = admin.from(table).select('*', { count: 'exact', head: true })
  if (since) query = query.gte('created_at', since)
  return check(await query).count ?? 0
}
const allUsers = async () => check(await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })).data.users

adminRouter.get('/overview', requireAdminPermission('overview.view'), async (_req, res) => {
  const day = new Date(Date.now() - 864e5).toISOString()
  const users = await allUsers()
  res.json({
    'Users (profiles)': await count('profiles'),
    'Recent sign-ins (first 1,000 accounts)': users.filter((u) => Date.parse(u.last_sign_in_at ?? '') > Date.now() - 6048e5).length,
    'Posts': await count('posts'),
    'Uploaded media': (await count('post_media')) + (await count('stories')),
    'Messages (24h)': await count('messages', day),
    'Story reports': check(await admin.from('content_reports').select('*', { count: 'exact', head: true }).eq('target_type', 'story')).count ?? 0,
    'Content reports': await count('content_reports'),
    'AI requests': check(await admin.from('ai_action_requests').select('*', { count: 'exact', head: true }).eq('status', 'pending')).count ?? 0,
  })
})
type AuthUserList = Awaited<ReturnType<typeof allUsers>>

async function enrichUsers(users: AuthUserList) {
  if (!users.length) return []
  const ids = users.map((user) => user.id)
  const profiles = check(await admin.from('profiles').select('id, username, full_name, account_status, suspended_until').in('id', ids)).data ?? []
  const adminRows = check(await admin.from('admin_users').select('user_id, role').in('user_id', ids)).data ?? []
  const badges = await getBadges(ids)
  return users.map((user) => ({
    ...profiles.find((profile) => profile.id === user.id),
    id: user.id,
    verification: badges.get(user.id) ?? null,
    email: user.email,
    banned: Date.parse(user.banned_until ?? '') > Date.now() || ['suspended','banned_forever'].includes(profiles.find((profile) => profile.id === user.id)?.account_status ?? ''),
    adminRole: adminRows.find((member) => member.user_id === user.id)?.role ?? null,
  }))
}

adminRouter.get('/users', requireAdminPermission('users.view'), async (_req, res) => {
  res.json(await enrichUsers(await allUsers()))
})
adminRouter.get('/users/page', requireAdminPermission('users.view'), async (req, res) => {
  const query = z.object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    perPage: z.coerce.number().int().min(20).max(100).default(50),
  }).safeParse(req.query)
  if (!query.success) throw new ApiError(400, 'bad_request', 'Invalid user page.')
  const { page, perPage } = query.data
  const result = check(await admin.auth.admin.listUsers({ page, perPage }))
  res.json({ users: await enrichUsers(result.data.users), page, perPage, hasMore: result.data.users.length === perPage })
})
adminRouter.post('/users/:id/:action', async (req, res) => {
  const actorId = (req as unknown as AuthedRequest).user.id
  const action = String(req.params.action)
  const actionPermissions: Record<string, AdminPermission> = {
    suspend: 'users.suspend', restore: 'users.suspend', ban: 'users.ban',
  }
  const permission = actionPermissions[action]
  if (!permission) throw new ApiError(400, 'bad_request', 'Unknown user action.')
  await assertAdminPermission(actorId, permission)
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 1000) : 'Account suspended by KikiChat administration.'
  if (action === 'suspend' && reason.length < 5) throw new ApiError(400, 'bad_request', 'Add a clear suspension reason.')
  await act(actorId, uuid(req.params.id), action, reason)
  res.json({ ok: true })
})

const tierSchema = z.object({ tier: z.enum(BADGE_TIERS) })
async function changeBadge(req: Request, res: Response, tier: BadgeTier | null) {
  const userId = uuid(req.params.id)
  const account = await admin.auth.admin.getUserById(userId)
  if (account.error || !account.data.user) throw new ApiError(404, 'not_found', 'That account could not be found.')
  await setBadge(userId, tier, (req as AuthedRequest).user.id)
  res.json({ userId, verification: tier })
}
adminRouter.put('/users/:id/verification', requireAdminPermission('users.verify'), async (req, res) => {
  const body = tierSchema.safeParse(req.body)
  if (!body.success) throw new ApiError(400, 'bad_request', 'Choose a blue or white tick.')
  await changeBadge(req, res, body.data.tier)
})
adminRouter.delete('/users/:id/verification', requireAdminPermission('users.verify'), async (req, res) => {
  await changeBadge(req, res, null)
})

adminRouter.get('/members', requireAdminPermission('admins.manage'), async (_req, res) => {
  const members = check(await admin.from('admin_users').select('user_id,role,created_at').order('created_at')).data ?? []
  if (!members.length) return void res.json([])
  const ids = members.map((member) => member.user_id)
  const profiles = check(await admin.from('profiles').select('id,username,full_name').in('id', ids)).data ?? []
  const authResults = await Promise.all(members.map((member) => admin.auth.admin.getUserById(member.user_id)))
  if (authResults.some((result) => result.error)) throw new ApiError(503, 'auth_unavailable', 'Administrator account details could not be loaded.')
  res.json(members.map((member, index) => ({
    ...member,
    email: authResults[index].data.user?.email ?? null,
    ...profiles.find((profile) => profile.id === member.user_id),
  })))
})
adminRouter.patch('/members/:id/role', requireAdminPermission('admins.manage'), async (req, res) => {
  const userId = uuid(req.params.id)
  const role = roleSchema.safeParse(req.body?.role)
  if (!role.success) throw new ApiError(400, 'bad_request', 'Choose a valid administrator role.')
  const actorId = (req as unknown as AuthedRequest).user.id
  if (userId === actorId) throw new ApiError(400, 'self_role_change', 'You cannot change your own administrator role.')
  const account = await admin.auth.admin.getUserById(userId)
  if (account.error || !account.data.user) throw new ApiError(404, 'not_found', 'That account could not be found.')
  const previous = check(await admin.from('admin_users').select('role').eq('user_id', userId).maybeSingle()).data
  if (previous?.role === 'super_admin' && role.data !== 'super_admin') await ensureSuperAdminCanBeRemoved()
  const result = check(await admin.from('admin_users').upsert({ user_id: userId, role: role.data }, { onConflict: 'user_id' }).select('user_id,role,created_at').single())
  await log(actorId, 'set_admin_role', `${userId}:${role.data}`)
  res.json({ member: { ...result.data, email: account.data.user.email } })
})
adminRouter.delete('/members/:id', requireAdminPermission('admins.manage'), async (req, res) => {
  const userId = uuid(req.params.id)
  const actorId = (req as unknown as AuthedRequest).user.id
  if (userId === actorId) throw new ApiError(400, 'self_role_change', 'You cannot remove your own administrator access.')
  const member = check(await admin.from('admin_users').select('user_id,role').eq('user_id', userId).maybeSingle()).data
  if (!member) throw new ApiError(404, 'not_found', 'Administrator account not found.')
  if (member.role === 'super_admin') await ensureSuperAdminCanBeRemoved()
  check(await admin.from('admin_users').delete().eq('user_id', userId))
  await log(actorId, 'remove_admin_access', userId)
  res.json({ ok: true })
})

const ensureSuperAdminCanBeRemoved = async () => {
  const result = await admin.from('admin_users').select('user_id', { count: 'exact', head: true }).eq('role', 'super_admin')
  if (result.error) throw new ApiError(503, 'admin_access_unavailable', 'Administrator roles could not be verified.')
  if ((result.count ?? 0) <= 1) throw new ApiError(409, 'last_super_admin', 'The final Super Administrator cannot be demoted or removed.')
}

adminRouter.get('/posts', requireAdminPermission('content.view'), async (_req, res) => {
  res.json(check(await admin.from('posts').select('id, user_id, caption, media_type, media_url, created_at').order('created_at', { ascending: false }).limit(200)).data)
})
adminRouter.patch('/posts/:id/moderation', requireAdminPermission('content.moderate'), async (req, res) => {
  const id = uuid(req.params.id)
  const status = req.body?.status
  if (!['approved', 'removed', 'review'].includes(status)) throw new ApiError(400, 'bad_request', 'Invalid moderation status.')
  check(await admin.from('posts').update({ moderation_status: status }).eq('id', id))
  await log((req as unknown as AuthedRequest).user.id, 'moderate_post_' + status, id)
  res.json({ ok: true })
})
adminRouter.delete('/posts/:id', requireAdminPermission('content.remove'), async (req, res) => {
  const id = uuid(req.params.id)
  check(await admin.from('posts').delete().eq('id', id))
  await log((req as unknown as AuthedRequest).user.id, 'delete_post', id)
  res.json({ ok: true })
})
adminRouter.get('/requests', requireAdminPermission('ai_requests.review'), async (_req, res) => {
  res.json(check(await admin.from('ai_action_requests').select('*').eq('status', 'pending').order('priority').order('created_at')).data)
})
adminRouter.post('/requests/:id/:decision', requireAdminPermission('ai_requests.review'), async (req, res) => {
  const me = (req as unknown as AuthedRequest).user.id
  const status = req.params.decision === 'approve' ? 'approved' : req.params.decision === 'reject' ? 'rejected' : null
  if (!status) throw new ApiError(400, 'bad_request', 'Unknown decision.')
  // Claim the request first so two clicks cannot run it twice.
  const { data } = check(await admin.from('ai_action_requests').update({ status, decided_by: me, decided_at: new Date().toISOString() }).eq('id', uuid(req.params.id)).eq('status', 'pending').select().maybeSingle())
  if (!data) throw new ApiError(409, 'conflict', 'This request was already decided.')
  try {
    if (status === 'approved') await act(me, data.target_user_id, data.action, data.recommendation)
    else await log(me, 'reject_request', data.id)
  } catch (error) {
    await admin.from('ai_action_requests').update({ status: 'pending', decided_by: null, decided_at: null }).eq('id', data.id)
    throw error
  }
  res.json({ ok: true })
})
adminRouter.get('/announcements', requireAdminPermission('announcements.manage'), async (_req, res) => {
  res.json(check(await admin.from('system_announcements').select('*').order('created_at', { ascending: false }).limit(100)).data)
})
adminRouter.post('/announcements', requireAdminPermission('announcements.manage'), async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : ''
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : ''
  const severity = req.body?.severity
  if (title.length < 3 || title.length > 120 || body.length < 1 || body.length > 4000 || !['info','success','warning','critical'].includes(severity)) throw new ApiError(400, 'bad_request', 'Enter a valid announcement title, message and severity.')
  const result = check(await admin.from('system_announcements').insert({ title, body, severity, is_published: req.body?.is_published === true, created_by: (req as unknown as AuthedRequest).user.id }).select().single())
  await log((req as unknown as AuthedRequest).user.id, 'publish_announcement', String(result.data.id))
  res.status(201).json(result)
})
adminRouter.get('/settings', requireAdminPermission('settings.manage'), async (_req, res) => {
  res.json(check(await admin.from('platform_settings').select('key,value,description,updated_at').order('key')).data)
})
adminRouter.put('/settings/:key', requireAdminPermission('settings.manage'), async (req, res) => {
  const key = String(req.params.key)
  if (!['maintenance_mode','registration_enabled','content_moderation_enabled'].includes(key) || typeof req.body?.value !== 'boolean') throw new ApiError(400, 'bad_request', 'Invalid platform setting.')
  const result = check(await admin.from('platform_settings').upsert({ key, value: req.body.value, updated_by: (req as unknown as AuthedRequest).user.id, updated_at: new Date().toISOString() }, { onConflict: 'key' }).select().single())
  await log((req as unknown as AuthedRequest).user.id, 'update_setting_' + key, String(req.body.value))
  res.json(result)
})

adminRouter.get('/reports', requireAdminPermission('reports.review'), async (_req, res) => {
  res.json(check(await admin.from('content_reports').select('*').order('created_at', { ascending: false }).limit(200)).data)
})
adminRouter.patch('/reports/:id', requireAdminPermission('reports.review'), async (req, res) => {
  const id = uuid(req.params.id)
  const status = req.body?.status
  if (!['reviewed', 'actioned', 'dismissed'].includes(status)) throw new ApiError(400, 'bad_request', 'Invalid report status.')
  const adminId = (req as unknown as AuthedRequest).user.id
  const report = check(await admin.from('content_reports').select('*').eq('id', id).eq('status', 'pending').maybeSingle()).data
  if (!report) throw new ApiError(409, 'conflict', 'This report has already been reviewed.')

  // "Actioned" applies a concrete moderation action while retaining the report as an audit record.
  if (status === 'actioned') {
    if (report.target_type === 'post') {
      check(await admin.from('posts').update({ moderation_status: 'removed' }).eq('id', report.target_id))
    } else if (report.target_type === 'comment') {
      check(await admin.from('comments').delete().eq('id', report.target_id))
    } else if (report.target_type === 'story') {
      const story = check(await admin.from('stories').select('media_url').eq('id', report.target_id).maybeSingle()).data
      check(await admin.from('stories').delete().eq('id', report.target_id))
      if (story?.media_url) {
        const removed = await admin.storage.from('stories-media').remove([story.media_url])
        if (removed.error) console.error('Reported story media cleanup failed:', removed.error.message)
      }
    } else if (report.target_type === 'user') {
      if (await isAdmin(report.target_id)) throw new ApiError(400, 'bad_request', 'Admin accounts cannot be suspended from a user report.')
      // Suspensions are enforced by the app-level account gate, not Supabase Auth, so users can still sign in to view the notice and export their data.
      check(await admin.auth.admin.updateUserById(report.target_id, { ban_duration: 'none' }))
      check(await admin.from('profiles').update({
        account_status: 'suspended',
        suspended_until: new Date(Date.now() + 30 * 86400000).toISOString(),
        suspension_reason: String(report.details || report.reason || 'Your account was suspended after a community report.').slice(0, 1000),
        suspension_started_at: new Date().toISOString(),
        suspended_by: adminId,
      }).eq('id', report.target_id))
    }
  }

  const result = check(await admin.from('content_reports')
    .update({ status, reviewed_by: adminId, reviewed_at: new Date().toISOString() })
    .eq('id', id).eq('status', 'pending').select('id').maybeSingle())
  if (!result.data) throw new ApiError(409, 'conflict', 'This report has already been reviewed.')
  await log(adminId, 'review_report_' + status, id)
  res.json({ ok: true })
})

adminRouter.get('/logs', requireAdminPermission('audit.view'), async (_req, res) => {
  res.json(check(await admin.from('admin_audit_log').select('*').order('created_at', { ascending: false }).limit(100)).data)
})
