import { Router, type RequestHandler } from 'express'
import { ApiError } from '../lib/errors.js'
import { admin } from '../lib/supabase.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { loadAdmin, type AdminRequest, type Permission } from './admin/common.js'

export const adminRouter = Router()

const isAdmin = async (id: string) => Boolean(await loadAdmin(id, ''))
const requireAdmin: RequestHandler = async (req, _res, next) => {
  const authed = req as AdminRequest
  const ctx = await loadAdmin(authed.user.id, authed.user.email ?? '')
  if (!ctx) return next(new ApiError(403, 'forbidden', 'Admins only.'))
  authed.admin = ctx
  next()
}

/** The website's inline admin view keeps working, but every route now respects the admin's role. */
const permissionFor = (method: string, path: string): Permission | null => {
  if (path === '/me') return null
  if (path === '/overview') return 'dashboard:read'
  if (path === '/users') return 'users:read'
  if (/^\/users\/[^/]+\/[a-z]+$/.test(path)) {
    return path.endsWith('/verify') ? 'verification:review' : 'users:write'
  }
  if (path === '/posts') return 'moderation:read'
  if (path.startsWith('/posts/')) return 'moderation:write'
  if (path === '/requests') return 'moderation:read'
  if (path.startsWith('/requests/')) return 'moderation:write'
  if (path === '/announcements') return method === 'GET' ? 'announcements:read' : 'announcements:write'
  if (path === '/settings') return 'settings:read'
  if (path.startsWith('/settings/')) return 'settings:write'
  if (path === '/reports') return 'reports:read'
  if (path.startsWith('/reports/')) return 'reports:write'
  if (path === '/logs') return 'logs:read'
  return null
}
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

async function act(adminId: string, userId: string, action: string) {
  if (action === 'verify') check(await admin.from('verified_badges').upsert({ user_id: userId, kind: 'verified' }))
  else if (action in DURATION) {
    if (await isAdmin(userId)) throw new ApiError(400, 'bad_request', 'Admin accounts cannot be suspended.')
    check(await admin.auth.admin.updateUserById(userId, { ban_duration: DURATION[action as keyof typeof DURATION] }))
    const accountStatus = action === 'ban' ? 'banned_forever' : action === 'suspend' ? 'suspended' : 'active'
    check(await admin.from('profiles').update({ account_status: accountStatus, suspended_until: action === 'suspend' ? new Date(Date.now() + 30 * 86400000).toISOString() : null, restored_at: action === 'restore' ? new Date().toISOString() : null }).eq('id', userId))
  } else throw new ApiError(400, 'bad_request', 'Unknown action.')
  await log(adminId, action, userId)
}

adminRouter.use(requireAuth)
adminRouter.get('/me', async (req, res) => {
  const authed = req as AuthedRequest
  const ctx = await loadAdmin(authed.user.id, authed.user.email ?? '')
  res.json({ admin: Boolean(ctx), role: ctx?.role ?? null, permissions: ctx?.permissions ?? [] })
})
adminRouter.use(requireAdmin)
adminRouter.use((req, _res, next) => {
  const need = permissionFor(req.method, req.path)
  const ctx = (req as AdminRequest).admin
  if (!need || ctx?.permissions.includes(need)) return next()
  next(new ApiError(403, 'forbidden', 'Your administrator role does not include this permission.'))
})

const count = async (table: string, since?: string) => {
  let query = admin.from(table).select('*', { count: 'exact', head: true })
  if (since) query = query.gte('created_at', since)
  return check(await query).count ?? 0
}
const allUsers = async () => check(await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })).data.users

adminRouter.get('/overview', async (_req, res) => {
  const day = new Date(Date.now() - 864e5).toISOString()
  const users = await allUsers()
  res.json({
    'Users': users.length,
    'Active (7 days)': users.filter((u) => Date.parse(u.last_sign_in_at ?? '') > Date.now() - 6048e5).length,
    'Posts': await count('posts'),
    'Uploaded media': (await count('post_media')) + (await count('stories')),
    'Messages (24h)': await count('messages', day),
    'Story reports': check(await admin.from('content_reports').select('*', { count: 'exact', head: true }).eq('target_type', 'story')).count ?? 0,
    'Content reports': await count('content_reports'),
    'AI requests': check(await admin.from('ai_action_requests').select('*', { count: 'exact', head: true }).eq('status', 'pending')).count ?? 0,
  })
})
adminRouter.get('/users', async (_req, res) => {
  const users = await allUsers()
  const profiles = check(await admin.from('profiles').select('id, username, full_name').in('id', users.map((u) => u.id))).data ?? []
  res.json(users.map((u) => ({ ...profiles.find((p) => p.id === u.id), id: u.id, email: u.email, banned: Date.parse(u.banned_until ?? '') > Date.now() })))
})
adminRouter.post('/users/:id/:action', async (req, res) => {
  await act((req as unknown as AuthedRequest).user.id, uuid(req.params.id), String(req.params.action))
  res.json({ ok: true })
})
adminRouter.get('/posts', async (_req, res) => {
  res.json(check(await admin.from('posts').select('id, user_id, caption, media_type, media_url, created_at').order('created_at', { ascending: false }).limit(200)).data)
})
adminRouter.patch('/posts/:id/moderation', async (req, res) => {
  const id = uuid(req.params.id)
  const status = req.body?.status
  if (!['approved', 'removed', 'review'].includes(status)) throw new ApiError(400, 'bad_request', 'Invalid moderation status.')
  check(await admin.from('posts').update({ moderation_status: status }).eq('id', id))
  await log((req as unknown as AuthedRequest).user.id, 'moderate_post_' + status, id)
  res.json({ ok: true })
})
adminRouter.delete('/posts/:id', async (req, res) => {
  const id = uuid(req.params.id)
  check(await admin.from('posts').delete().eq('id', id))
  await log((req as unknown as AuthedRequest).user.id, 'delete_post', id)
  res.json({ ok: true })
})
adminRouter.get('/requests', async (_req, res) => {
  res.json(check(await admin.from('ai_action_requests').select('*').eq('status', 'pending').order('priority').order('created_at')).data)
})
adminRouter.post('/requests/:id/:decision', async (req, res) => {
  const me = (req as unknown as AuthedRequest).user.id
  const status = req.params.decision === 'approve' ? 'approved' : req.params.decision === 'reject' ? 'rejected' : null
  if (!status) throw new ApiError(400, 'bad_request', 'Unknown decision.')
  // Claim the request first so two clicks cannot run it twice.
  const { data } = check(await admin.from('ai_action_requests').update({ status, decided_by: me, decided_at: new Date().toISOString() }).eq('id', uuid(req.params.id)).eq('status', 'pending').select().maybeSingle())
  if (!data) throw new ApiError(409, 'conflict', 'This request was already decided.')
  try {
    if (status === 'approved') await act(me, data.target_user_id, data.action)
    else await log(me, 'reject_request', data.id)
  } catch (error) {
    await admin.from('ai_action_requests').update({ status: 'pending', decided_by: null, decided_at: null }).eq('id', data.id)
    throw error
  }
  res.json({ ok: true })
})
adminRouter.get('/announcements', async (_req, res) => {
  res.json(check(await admin.from('system_announcements').select('*').order('created_at', { ascending: false }).limit(100)).data)
})
adminRouter.post('/announcements', async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : ''
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : ''
  const severity = req.body?.severity
  if (title.length < 3 || title.length > 120 || body.length < 1 || body.length > 4000 || !['info','success','warning','critical'].includes(severity)) throw new ApiError(400, 'bad_request', 'Enter a valid announcement title, message and severity.')
  const result = check(await admin.from('system_announcements').insert({ title, body, severity, is_published: req.body?.is_published === true, created_by: (req as unknown as AuthedRequest).user.id }).select().single())
  await log((req as unknown as AuthedRequest).user.id, 'publish_announcement', String(result.data.id))
  res.status(201).json(result)
})
adminRouter.get('/settings', async (_req, res) => {
  res.json(check(await admin.from('platform_settings').select('key,value,description,updated_at').order('key')).data)
})
adminRouter.put('/settings/:key', async (req, res) => {
  const key = String(req.params.key)
  if (!['maintenance_mode','registration_enabled','content_moderation_enabled'].includes(key) || typeof req.body?.value !== 'boolean') throw new ApiError(400, 'bad_request', 'Invalid platform setting.')
  const result = check(await admin.from('platform_settings').upsert({ key, value: req.body.value, updated_by: (req as unknown as AuthedRequest).user.id, updated_at: new Date().toISOString() }, { onConflict: 'key' }).select().single())
  await log((req as unknown as AuthedRequest).user.id, 'update_setting_' + key, String(req.body.value))
  res.json(result)
})

adminRouter.get('/reports', async (_req, res) => {
  res.json(check(await admin.from('content_reports').select('*').order('created_at', { ascending: false }).limit(200)).data)
})
adminRouter.patch('/reports/:id', async (req, res) => {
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
      check(await admin.auth.admin.updateUserById(report.target_id, { ban_duration: DURATION.suspend }))
      check(await admin.from('profiles').update({
        account_status: 'suspended',
        suspended_until: new Date(Date.now() + 30 * 86400000).toISOString(),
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

adminRouter.get('/logs', async (_req, res) => {
  res.json(check(await admin.from('admin_audit_log').select('*').order('created_at', { ascending: false }).limit(100)).data)
})
