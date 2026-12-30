import { Router, type RequestHandler } from 'express'
import { isIP } from 'node:net'
import { z } from 'zod'
import { ApiError } from '../lib/errors.js'
import { admin, publicClient } from '../lib/supabase.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'

type AdminRole = 'super_admin' | 'moderator' | 'support_agent'
type AdminRequest = AuthedRequest & { adminRole?: AdminRole }
export const adminConsoleRouter = Router()

const result = <T extends { error: { message: string } | null }>(value: T): T => {
  if (value.error) throw new ApiError(503, 'admin_database_error', 'The admin operation could not be completed.')
  return value
}
const getRole = async (userId: string): Promise<AdminRole | null> => {
  const value = await admin.from('admin_users').select('role').eq('user_id', userId).maybeSingle()
  if (value.error) throw new ApiError(503, 'admin_role_check_failed', 'Could not verify administrator access.')
  return (value.data?.role as AdminRole | undefined) ?? null
}
const guard: RequestHandler = async (req, _res, next) => {
  try {
    const role = await getRole((req as AuthedRequest).user.id)
    if (!role) return next(new ApiError(403, 'forbidden', 'Administrator access is required.'))
    ;(req as AdminRequest).adminRole = role
    next()
  } catch (error) { next(error) }
}
const permit = (...roles: AdminRole[]): RequestHandler => (req, _res, next) => {
  if (!roles.includes((req as AdminRequest).adminRole ?? 'support_agent')) {
    return next(new ApiError(403, 'forbidden', 'Your administrator role cannot perform this action.'))
  }
  next()
}
const recordId = (value: unknown) => {
  const parsed = z.string().uuid().safeParse(value)
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Invalid record id.')
  return parsed.data
}
const audit = async (req: AdminRequest, action: string, target: string, metadata: Record<string, unknown> = {}) => {
  const saved = await admin.from('admin_audit_log').insert({ admin_id: req.user.id, action, target, metadata })
  if (saved.error) console.error('Admin audit log could not be saved:', saved.error.message)
}
async function listAuthUsers() {
  const users: any[] = []
  for (let page = 1; page <= 100; page += 1) {
    const response = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (response.error) throw new ApiError(503, 'users_unavailable', 'Could not load registered users.')
    users.push(...response.data.users)
    if (response.data.users.length < 1000) break
  }
  return users
}
async function countRows(table: string, since?: string) {
  let query = admin.from(table as any).select('id', { count: 'exact', head: true })
  if (since) query = query.gte('created_at', since)
  const value = result(await query)
  return value.count ?? 0
}

adminConsoleRouter.use(requireAuth)

adminConsoleRouter.post('/verification-request', async (req, res) => {
  const parsed = z.object({
    reason: z.string().trim().min(20).max(2000),
    evidence_url: z.string().trim().url().optional().or(z.literal('')),
  }).safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Add a reason of 20–2,000 characters and an optional evidence link.')
  if (parsed.data.evidence_url && !parsed.data.evidence_url.startsWith('https://')) {
    throw new ApiError(400, 'bad_request', 'Evidence links must use HTTPS.')
  }
  const userId = (req as AuthedRequest).user.id
  const pending = result(await admin.from('admin_verification_requests').select('id').eq('user_id', userId).eq('status', 'pending').maybeSingle())
  if (pending.data) throw new ApiError(409, 'request_pending', 'You already have a pending verification request.')
  const inserted = result(await admin.from('admin_verification_requests').insert({
    user_id: userId, reason: parsed.data.reason, evidence_url: parsed.data.evidence_url || null,
  }).select('id,status,created_at').single())
  res.status(201).json(inserted.data)
})

adminConsoleRouter.get('/me', async (req, res) => {
  const role = await getRole((req as AuthedRequest).user.id)
  res.json({ authorized: Boolean(role), role })
})
adminConsoleRouter.use(guard)

adminConsoleRouter.get('/overview', permit('super_admin', 'moderator', 'support_agent'), async (_req, res) => {
  const users = await listAuthUsers()
  const now = Date.now()
  const today = new Date(now); today.setUTCHours(0, 0, 0, 0)
  const presence = result(await admin.from('profiles').select('id,last_seen_at').limit(10000)).data ?? []
  const signups = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now); date.setUTCHours(0, 0, 0, 0); date.setUTCDate(date.getUTCDate() - 6 + index)
    const key = date.toISOString().slice(0, 10)
    return { date: key, count: users.filter(user => String(user.created_at ?? '').slice(0, 10) === key).length }
  })
  const [posts, stories, comments, messages, moderation, reports] = await Promise.all([
    countRows('posts'), countRows('stories'), countRows('comments'),
    countRows('messages', new Date(now - 86400000).toISOString()),
    countRows('moderation_queue'),
    admin.from('content_reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ])
  res.json({
    total_users: users.length,
    new_today: users.filter(user => Date.parse(user.created_at ?? '') >= today.getTime()).length,
    active_7d: users.filter(user => Date.parse(user.last_sign_in_at ?? '') >= now - 7 * 86400000).length,
    active_5m: presence.filter(row => Date.parse(row.last_seen_at ?? '') >= now - 5 * 60000).length,
    posts, stories, comments, messages_24h: messages, moderation_queue: moderation,
    pending_reports: result(reports).count ?? 0, signups_7d: signups, generated_at: new Date().toISOString(),
  })
})

adminConsoleRouter.get('/users', permit('super_admin', 'moderator', 'support_agent'), async (req, res) => {
  const [users, profileResponse, badgeResponse] = await Promise.all([
    listAuthUsers(),
    admin.from('profiles').select('id,username,full_name,avatar_url,account_status,last_seen_at,is_shadowbanned').limit(10000),
    admin.from('verified_badges').select('user_id,kind').limit(10000),
  ])
  const profiles = result(profileResponse).data ?? []
  const badges = result(badgeResponse).data ?? []
  const search = String(req.query.search ?? '').trim().toLowerCase()
  const rows = users.map(user => {
    const profile = profiles.find(item => item.id === user.id)
    return {
      id: user.id, email: user.email ?? '', created_at: user.created_at,
      last_sign_in_at: user.last_sign_in_at ?? null,
      username: profile?.username ?? '', full_name: profile?.full_name ?? '',
      avatar_url: profile?.avatar_url ?? null, account_status: profile?.account_status ?? 'active',
      last_seen_at: profile?.last_seen_at ?? null, shadowbanned: profile?.is_shadowbanned === true,
      badges: badges.filter(item => item.user_id === user.id).map(item => item.kind),
    }
  }).filter(user => !search || [user.email, user.username, user.full_name].some(value => String(value).toLowerCase().includes(search)))
  const page = Math.max(1, Number(req.query.page) || 1)
  const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 50))
  res.json({ users: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, limit })
})

adminConsoleRouter.patch('/users/:id', permit('super_admin'), async (req, res) => {
  const userId = recordId(String(req.params.id))
  const parsed = z.object({
    action: z.enum(['verify', 'unverify', 'shadowban', 'unshadowban', 'suspend', 'ban', 'restore', 'warn', 'delete']),
    days: z.number().int().min(1).max(365).optional(),
    note: z.string().trim().max(1000).optional(),
  }).safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Invalid user moderation action.')
  if (await getRole(userId)) throw new ApiError(400, 'protected_admin', 'Administrator accounts are protected.')
  const now = new Date().toISOString()
  const note = parsed.data.note ?? ''
  switch (parsed.data.action) {
    case 'delete':
      result(await admin.auth.admin.deleteUser(userId))
      break
    case 'verify':
      result(await admin.from('verified_badges').upsert({ user_id: userId, kind: 'verified' }, { onConflict: 'user_id,kind' }))
      break
    case 'unverify':
      result(await admin.from('verified_badges').delete().eq('user_id', userId).eq('kind', 'verified'))
      break
    case 'shadowban':
    case 'unshadowban': {
      const active = parsed.data.action === 'shadowban'
      result(await admin.from('profiles').update({
        is_shadowbanned: active, shadowban_reason: active ? note : null, shadowbanned_at: active ? now : null,
      }).eq('id', userId))
      break
    }
    case 'suspend': {
      const days = parsed.data.days ?? 3
      result(await admin.auth.admin.updateUserById(userId, { ban_duration: String(days * 24) + 'h' }))
      result(await admin.from('profiles').update({
        account_status: 'suspended_review',
        suspended_until: new Date(Date.now() + days * 86400000).toISOString(), moderation_note: note,
      }).eq('id', userId))
      break
    }
    case 'ban':
      result(await admin.auth.admin.updateUserById(userId, { ban_duration: '876000h' }))
      result(await admin.from('profiles').update({ account_status: 'banned_forever', suspended_until: null, moderation_note: note }).eq('id', userId))
      break
    case 'restore':
      result(await admin.auth.admin.updateUserById(userId, { ban_duration: 'none' }))
      result(await admin.from('profiles').update({ account_status: 'active', suspended_until: null, restored_at: now, moderation_note: null }).eq('id', userId))
      break
    case 'warn': {
      const profile = result(await admin.from('profiles').select('warning_count').eq('id', userId).single()).data
      result(await admin.from('profiles').update({
        warning_count: Number(profile?.warning_count ?? 0) + 1, moderation_note: note || 'Administrator warning',
      }).eq('id', userId))
      break
    }
  }
  await audit(req as AdminRequest, parsed.data.action, userId, { note, days: parsed.data.days ?? null })
  res.json({ ok: true })
})

adminConsoleRouter.get('/verification', permit('super_admin', 'moderator'), async (_req, res) => {
  const rows = result(await admin.from('admin_verification_requests').select('*').order('created_at', { ascending: false }).limit(300)).data ?? []
  const ids = [...new Set(rows.map(row => row.user_id))]
  const profiles = ids.length ? result(await admin.from('profiles').select('id,username,full_name,avatar_url').in('id', ids)).data ?? [] : []
  res.json(rows.map(row => ({ ...row, profile: profiles.find(profile => profile.id === row.user_id) ?? null })))
})
adminConsoleRouter.patch('/verification/:id', permit('super_admin', 'moderator'), async (req, res) => {
  const requestId = recordId(String(req.params.id))
  const parsed = z.object({ status: z.enum(['approved', 'rejected']), note: z.string().trim().max(2000).optional() }).safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Invalid verification decision.')
  const request = result(await admin.from('admin_verification_requests').select('*').eq('id', requestId).eq('status', 'pending').maybeSingle()).data
  if (!request) throw new ApiError(409, 'conflict', 'This request has already been reviewed.')
  const updated = result(await admin.from('admin_verification_requests').update({
    status: parsed.data.status, admin_note: parsed.data.note ?? '',
    reviewed_by: (req as AdminRequest).user.id, reviewed_at: new Date().toISOString(),
  }).eq('id', requestId).eq('status', 'pending').select('id').maybeSingle())
  if (!updated.data) throw new ApiError(409, 'conflict', 'This request has already been reviewed.')
  if (parsed.data.status === 'approved') {
    result(await admin.from('verified_badges').upsert({ user_id: request.user_id, kind: request.kind }, { onConflict: 'user_id,kind' }))
  }
  await audit(req as AdminRequest, 'verification_' + parsed.data.status, requestId, { user_id: request.user_id })
  res.json({ ok: true })
})

adminConsoleRouter.get('/staff', permit('super_admin'), async (_req, res) => {
  const staff = result(await admin.from('admin_users').select('user_id,role,created_at').order('created_at')).data ?? []
  const [users, profiles] = await Promise.all([
    listAuthUsers(),
    staff.length ? admin.from('profiles').select('id,username,full_name').in('id', staff.map(item => item.user_id)) : Promise.resolve({ data: [], error: null }),
  ])
  const profileRows = result(profiles as any).data ?? []
  res.json(staff.map(item => {
    const user = users.find((candidate: any) => candidate.id === item.user_id)
    const profile = profileRows.find((candidate: any) => candidate.id === item.user_id)
    return { ...item, email: user?.email ?? '', username: profile?.username ?? '', full_name: profile?.full_name ?? '' }
  }))
})
adminConsoleRouter.post('/staff', permit('super_admin'), async (req, res) => {
  const parsed = z.object({ user_id: z.string().uuid(), role: z.enum(['super_admin', 'moderator', 'support_agent']) }).safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Select a valid registered user and role.')
  const user = await admin.auth.admin.getUserById(parsed.data.user_id)
  if (user.error || !user.data.user) throw new ApiError(404, 'not_found', 'User not found.')
  result(await admin.from('admin_users').upsert({ user_id: parsed.data.user_id, role: parsed.data.role }, { onConflict: 'user_id' }))
  await audit(req as AdminRequest, 'assign_admin_role', parsed.data.user_id, { role: parsed.data.role })
  res.status(201).json({ ok: true })
})
adminConsoleRouter.delete('/staff/:id', permit('super_admin'), async (req, res) => {
  const userId = recordId(String(req.params.id))
  if (userId === (req as AdminRequest).user.id) throw new ApiError(400, 'self_remove', 'You cannot remove your own administrator access.')
  const role = await getRole(userId)
  if (!role) throw new ApiError(404, 'not_found', 'Administrator not found.')
  if (role === 'super_admin') {
    const count = result(await admin.from('admin_users').select('user_id', { count: 'exact', head: true }).eq('role', 'super_admin')).count ?? 0
    if (count <= 1) throw new ApiError(409, 'last_super_admin', 'At least one Super Admin must remain.')
  }
  result(await admin.from('admin_users').delete().eq('user_id', userId))
  await audit(req as AdminRequest, 'remove_admin_role', userId, { previous_role: role })
  res.json({ ok: true })
})

adminConsoleRouter.get('/reports', permit('super_admin', 'moderator'), async (_req, res) => {
  res.json(result(await admin.from('content_reports').select('*').order('created_at', { ascending: false }).limit(300)).data ?? [])
})
adminConsoleRouter.patch('/reports/:id', permit('super_admin', 'moderator'), async (req, res) => {
  const reportId = recordId(String(req.params.id))
  const parsed = z.object({ status: z.enum(['reviewed', 'actioned', 'dismissed']) }).safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Invalid report decision.')
  const report = result(await admin.from('content_reports').select('*').eq('id', reportId).eq('status', 'pending').maybeSingle()).data
  if (!report) throw new ApiError(409, 'conflict', 'This report has already been reviewed.')
  if (parsed.data.status === 'actioned') {
    if (report.target_type === 'post') result(await admin.from('posts').update({ moderation_status: 'removed' }).eq('id', report.target_id))
    else if (report.target_type === 'story') result(await admin.from('stories').update({ moderation_status: 'removed' }).eq('id', report.target_id))
    else if (report.target_type === 'comment') result(await admin.from('comments').delete().eq('id', report.target_id))
    else if (report.target_type === 'user') {
      if (await getRole(report.target_id)) throw new ApiError(400, 'protected_admin', 'Administrator accounts are protected.')
      result(await admin.auth.admin.updateUserById(report.target_id, { ban_duration: '72h' }))
      result(await admin.from('profiles').update({ account_status: 'suspended_review', suspended_until: new Date(Date.now() + 3 * 86400000).toISOString() }).eq('id', report.target_id))
    }
  }
  result(await admin.from('content_reports').update({
    status: parsed.data.status, reviewed_by: (req as AdminRequest).user.id, reviewed_at: new Date().toISOString(),
  }).eq('id', reportId).eq('status', 'pending'))
  await audit(req as AdminRequest, 'report_' + parsed.data.status, reportId, { target_type: report.target_type, target_id: report.target_id })
  res.json({ ok: true })
})

adminConsoleRouter.get('/content', permit('super_admin', 'moderator'), async (_req, res) => {
  const [posts, stories, comments] = await Promise.all([
    admin.from('posts').select('id,user_id,caption,media_type,media_url,created_at,moderation_status').order('created_at', { ascending: false }).limit(200),
    admin.from('stories').select('id,user_id,caption,media_type,media_url,created_at,expires_at,moderation_status').order('created_at', { ascending: false }).limit(200),
    admin.from('comments').select('id,user_id,post_id,body,created_at').order('created_at', { ascending: false }).limit(300),
  ])
  const postRows = result(posts).data ?? []
  const storyRows = result(stories).data ?? []
  const commentRows = result(comments).data ?? []
  const ids = [...new Set([...postRows, ...storyRows, ...commentRows].map(item => item.user_id))]
  const profiles = ids.length ? result(await admin.from('profiles').select('id,username,full_name').in('id', ids)).data ?? [] : []
  const enrich = (rows: any[]) => rows.map(row => ({ ...row, profile: profiles.find(profile => profile.id === row.user_id) ?? null }))
  res.json({ posts: enrich(postRows), stories: enrich(storyRows), comments: enrich(commentRows) })
})
adminConsoleRouter.delete('/comments/:id', permit('super_admin', 'moderator'), async (req, res) => {
  const commentId = recordId(String(req.params.id))
  const existing = result(await admin.from('comments').select('id,user_id,post_id').eq('id', commentId).maybeSingle()).data
  if (!existing) throw new ApiError(404, 'not_found', 'Comment not found.')
  result(await admin.from('comments').delete().eq('id', commentId))
  await audit(req as AdminRequest, 'moderate_comment_removed', commentId, { user_id: existing.user_id, post_id: existing.post_id })
  res.json({ ok: true })
})
adminConsoleRouter.patch('/content/:type/:id', permit('super_admin', 'moderator'), async (req, res) => {
  const targetId = recordId(String(req.params.id))
  const parsed = z.object({ status: z.enum(['approved', 'review', 'removed']) }).safeParse(req.body)
  if (!parsed.success || !(typeof req.params.type === 'string' && ['post', 'story'].includes(req.params.type))) throw new ApiError(400, 'bad_request', 'Invalid moderation action.')
  const targetType = String(req.params.type)
  const table = targetType === 'post' ? 'posts' : 'stories'
  result(await admin.from(table).update({ moderation_status: parsed.data.status }).eq('id', targetId))
  await audit(req as AdminRequest, 'moderate_' + targetType + '_' + parsed.data.status, targetId)
  res.json({ ok: true })
})

adminConsoleRouter.get('/security/ip-rules', permit('super_admin'), async (_req, res) => {
  res.json(result(await admin.from('admin_ip_rules').select('*').order('created_at', { ascending: false })).data ?? [])
})
adminConsoleRouter.post('/security/ip-rules', permit('super_admin'), async (req, res) => {
  const parsed = z.object({ ip_address: z.string().trim(), reason: z.string().trim().max(500).optional() }).safeParse(req.body)
  if (!parsed.success || !isIP(parsed.data.ip_address)) throw new ApiError(400, 'bad_request', 'Enter a valid IPv4 or IPv6 address.')
  const row = result(await admin.from('admin_ip_rules').insert({
    ip_address: parsed.data.ip_address, reason: parsed.data.reason ?? '', created_by: (req as AdminRequest).user.id,
  }).select().single()).data
  await audit(req as AdminRequest, 'block_ip', parsed.data.ip_address)
  res.status(201).json(row)
})
adminConsoleRouter.delete('/security/ip-rules/:id', permit('super_admin'), async (req, res) => {
  const id = recordId(String(req.params.id))
  result(await admin.from('admin_ip_rules').delete().eq('id', id))
  await audit(req as AdminRequest, 'unblock_ip', id)
  res.json({ ok: true })
})
adminConsoleRouter.get('/security/keywords', permit('super_admin'), async (_req, res) => {
  res.json(result(await admin.from('admin_keyword_rules').select('*').order('created_at', { ascending: false })).data ?? [])
})
adminConsoleRouter.post('/security/keywords', permit('super_admin'), async (req, res) => {
  const parsed = z.object({
    keyword: z.string().trim().min(2).max(100),
    scope: z.enum(['all', 'caption']).default('all'),
    action: z.enum(['block', 'review']).default('review'),
  }).safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Invalid keyword rule.')
  const row = result(await admin.from('admin_keyword_rules').insert({
    ...parsed.data, created_by: (req as AdminRequest).user.id,
  }).select().single()).data
  await audit(req as AdminRequest, 'add_keyword_rule', row.id, parsed.data)
  res.status(201).json(row)
})
adminConsoleRouter.delete('/security/keywords/:id', permit('super_admin'), async (req, res) => {
  const id = recordId(String(req.params.id))
  result(await admin.from('admin_keyword_rules').delete().eq('id', id))
  await audit(req as AdminRequest, 'delete_keyword_rule', id)
  res.json({ ok: true })
})

adminConsoleRouter.get('/featured', permit('super_admin', 'moderator'), async (_req, res) => {
  res.json(result(await admin.from('admin_featured_content').select('*').order('created_at', { ascending: false }).limit(200)).data ?? [])
})
adminConsoleRouter.post('/featured', permit('super_admin', 'moderator'), async (req, res) => {
  const parsed = z.object({ target_type: z.enum(['post', 'story']), target_id: z.string().uuid(), label: z.string().trim().max(120).optional() }).safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Select a valid post or story.')
  const table = parsed.data.target_type === 'post' ? 'posts' : 'stories'
  if (!result(await admin.from(table).select('id').eq('id', parsed.data.target_id).maybeSingle()).data) throw new ApiError(404, 'not_found', 'Content not found.')
  const row = result(await admin.from('admin_featured_content').upsert({
    ...parsed.data, label: parsed.data.label ?? '', created_by: (req as AdminRequest).user.id,
  }, { onConflict: 'target_type,target_id' }).select().single()).data
  await audit(req as AdminRequest, 'feature_content', row.id)
  res.status(201).json(row)
})
adminConsoleRouter.delete('/featured/:id', permit('super_admin', 'moderator'), async (req, res) => {
  const id = recordId(String(req.params.id))
  result(await admin.from('admin_featured_content').delete().eq('id', id))
  await audit(req as AdminRequest, 'unfeature_content', id)
  res.json({ ok: true })
})

adminConsoleRouter.get('/health', permit('super_admin', 'moderator'), async (_req, res) => {
  const memory = process.memoryUsage()
  const database = await admin.from('profiles').select('id').limit(1)
  res.json({
    api: 'online', database: database.error ? 'degraded' : 'connected',
    uptime_seconds: Math.round(process.uptime()), memory_bytes: memory.rss,
    node_version: process.version, checked_at: new Date().toISOString(),
  })
})

adminConsoleRouter.post('/password', permit('super_admin', 'moderator', 'support_agent'), async (req, res) => {
  const parsed = z.object({
    current_password: z.string().min(1).max(200),
    new_password: z.string().min(12).max(200).refine(value =>
      /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value)),
  }).safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Use 12+ characters with upper/lowercase, a number and a symbol.')
  const user = (req as AdminRequest).user
  if (!user.email) throw new ApiError(400, 'email_missing', 'The account has no email address.')
  const verified = await publicClient().auth.signInWithPassword({ email: user.email, password: parsed.data.current_password })
  if (verified.error || verified.data.user.id !== user.id) throw new ApiError(401, 'invalid_credentials', 'Your current password is incorrect.')
  const updated = await admin.auth.admin.updateUserById(user.id, { password: parsed.data.new_password })
  if (updated.error) throw new ApiError(503, 'password_update_failed', 'Could not change the password.')
  await audit(req as AdminRequest, 'change_admin_password', user.id)
  await admin.auth.admin.signOut((req as AdminRequest).token, 'global')
  res.json({ ok: true, reauthenticate: true })
})
