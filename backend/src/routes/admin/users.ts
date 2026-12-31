import { Router } from 'express'
import { z } from 'zod'
import { ApiError } from '../../lib/errors.js'
import { admin } from '../../lib/supabase.js'
import { adminOf, allow, check, escapeLike, logAdmin, notifyUser, paging, uuid } from './common.js'

export const usersRouter = Router()

async function allAuthUsers() {
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (error) {
    console.error('Auth user list failed:', error.message)
    return []
  }
  return data.users
}

async function adminIdSet() {
  const { data } = await admin.from('admin_users').select('user_id')
  return new Set((data ?? []).map((row) => row.user_id as string))
}

/** Shared guard: only a Super Admin may act on another administrator. */
async function assertCanTarget(actor: { id: string; role: string }, targetId: string) {
  if (actor.id === targetId) throw new ApiError(400, 'bad_request', 'You cannot perform this action on your own account.')
  const target = await admin.from('admin_users').select('role').eq('user_id', targetId).maybeSingle()
  if (target.data && actor.role !== 'super_admin') throw new ApiError(403, 'forbidden', 'Only a Super Admin can manage another administrator.')
  return Boolean(target.data)
}

usersRouter.get('/', allow('users:read'), async (req, res) => {
  const { page, limit, from, to } = paging(req)
  const raw = typeof req.query.query === 'string' ? req.query.query.trim().slice(0, 80) : ''
  const status = typeof req.query.status === 'string' ? req.query.status : 'all'
  const roleFilter = typeof req.query.role === 'string' ? req.query.role : 'all'

  const [authUsers, adminsResult, badgesResult] = await Promise.all([
    allAuthUsers(),
    admin.from('admin_users').select('user_id, role'),
    admin.from('verified_badges').select('user_id, kind'),
  ])
  const roles = new Map((adminsResult.data ?? []).map((row) => [row.user_id as string, String(row.role)]))
  const badges = new Map<string, string[]>()
  for (const row of badgesResult.data ?? []) {
    const list = badges.get(row.user_id) ?? []
    list.push(String(row.kind))
    badges.set(row.user_id, list)
  }

  let query = admin.from('profiles').select(
    'id, username, full_name, avatar_url, biography, website, created_at, last_seen_at, account_status, suspended_until, warning_count, shadow_banned, shadow_banned_at, shadow_ban_reason, moderation_note',
    { count: 'exact' },
  )

  if (status === 'active') query = query.eq('account_status', 'active')
  else if (status === 'suspended') query = query.in('account_status', ['suspended', 'suspended_review'])
  else if (status === 'banned') query = query.eq('account_status', 'banned_forever')
  else if (status === 'shadowbanned') query = query.eq('shadow_banned', true)
  else if (status === 'verified' || status === 'premium') {
    const ids = (badgesResult.data ?? []).filter((row) => row.kind === status).map((row) => row.user_id as string)
    if (!ids.length) return void res.json({ users: [], total: 0, page, limit })
    query = query.in('id', ids)
  }

  if (roleFilter !== 'all') {
    const adminIds = [...roles.keys()]
    if (roleFilter === 'user') {
      if (adminIds.length) query = query.not('id', 'in', `(${adminIds.join(',')})`)
    } else if (roleFilter === 'admin') {
      if (!adminIds.length) return void res.json({ users: [], total: 0, page, limit })
      query = query.in('id', adminIds)
    } else {
      const ids = [...roles.entries()].filter(([, role]) => role === roleFilter || (roleFilter === 'super_admin' && role === 'admin')).map(([id]) => id)
      if (!ids.length) return void res.json({ users: [], total: 0, page, limit })
      query = query.in('id', ids)
    }
  }

  if (raw) {
    const safe = raw.replace(/[^a-zA-Z0-9 @._-]/g, ' ').trim()
    const like = escapeLike(safe)
    const emailIds = raw.includes('@')
      ? authUsers.filter((user) => (user.email ?? '').toLowerCase().includes(raw.toLowerCase())).map((user) => user.id).slice(0, 50)
      : []
    const filters = [`username.ilike.%${like}%`, `full_name.ilike.%${like}%`]
    if (emailIds.length) filters.push(`id.in.(${emailIds.join(',')})`)
    query = query.or(filters.join(','))
  }

  const result = check(await query.order('created_at', { ascending: false }).range(from, to))
  const authById = new Map(authUsers.map((user) => [user.id, user]))
  const users = (result.data ?? []).map((profile) => {
    const authUser = authById.get(profile.id)
    return {
      ...profile,
      email: authUser?.email ?? null,
      email_confirmed: Boolean(authUser?.email_confirmed_at),
      last_sign_in_at: authUser?.last_sign_in_at ?? null,
      banned_until: authUser?.banned_until ?? null,
      role: roles.get(profile.id) ?? null,
      badges: badges.get(profile.id) ?? [],
    }
  })
  res.json({ users, total: result.count ?? users.length, page, limit })
})

usersRouter.get('/:id', allow('users:read'), async (req, res) => {
  const id = uuid(req.params.id, 'user id')
  const profile = check(await admin.from('profiles').select('*').eq('id', id).maybeSingle()).data
  if (!profile) throw new ApiError(404, 'not_found', 'User not found.')

  const authResult = await admin.auth.admin.getUserById(id)
  const authUser = authResult.data.user ?? null
  const head = (table: string, column: string) => admin.from(table).select('*', { count: 'exact', head: true }).eq(column, id)

  const [posts, comments, stories, followers, following, badges, adminRow, reports, violations, verification, recentPosts, transactions] = await Promise.all([
    head('posts', 'user_id'),
    head('comments', 'user_id'),
    head('stories', 'user_id'),
    admin.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', id),
    admin.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', id),
    admin.from('verified_badges').select('kind').eq('user_id', id),
    admin.from('admin_users').select('role, created_at').eq('user_id', id).maybeSingle(),
    admin.from('content_reports').select('id, target_type, target_id, reason, details, status, created_at, reporter_id').eq('target_id', id).order('created_at', { ascending: false }).limit(5),
    admin.from('user_violations').select('id, category, severity, strike_number, summary, review_status, created_at').eq('user_id', id).order('created_at', { ascending: false }).limit(10),
    admin.from('verification_requests').select('id, kind, reason, status, review_note, created_at, reviewed_at').eq('user_id', id).order('created_at', { ascending: false }).limit(10),
    admin.from('posts').select('id, caption, media_type, media_url, thumbnail_url, moderation_status, created_at').eq('user_id', id).order('created_at', { ascending: false }).limit(5),
    admin.from('wallet_transactions').select('id, kind, amount_cents, currency, status, note, created_at').eq('user_id', id).order('created_at', { ascending: false }).limit(5),
  ])

  res.json({
    user: {
      ...profile,
      email: authUser?.email ?? null,
      email_confirmed: Boolean(authUser?.email_confirmed_at),
      last_sign_in_at: authUser?.last_sign_in_at ?? null,
      banned_until: authUser?.banned_until ?? null,
      auth_created_at: authUser?.created_at ?? null,
    },
    role: adminRow.data?.role ?? null,
    badges: (badges.data ?? []).map((row) => row.kind),
    counts: { posts: posts.count ?? 0, comments: comments.count ?? 0, stories: stories.count ?? 0, followers: followers.count ?? 0, following: following.count ?? 0 },
    reports: reports.data ?? [],
    violations: violations.data ?? [],
    verification_requests: verification.data ?? [],
    recent_posts: recentPosts.data ?? [],
    transactions: transactions.data ?? [],
  })
})

const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(1).max(80).optional(),
  username: z.string().trim().regex(/^[a-zA-Z0-9_.]{3,30}$/, 'Usernames use 3-30 letters, numbers, dots or underscores.').optional(),
  biography: z.string().max(160).optional(),
  website: z.string().trim().max(200).refine((value) => value === '' || /^https?:\/\//i.test(value), 'Website must start with http:// or https://').optional(),
  email: z.string().trim().toLowerCase().email().max(254).optional(),
})

usersRouter.patch('/:id', allow('users:write'), async (req, res) => {
  const id = uuid(req.params.id, 'user id')
  const parsed = profileUpdateSchema.safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', parsed.error.issues[0]?.message ?? 'Check the fields.', Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])))
  const input = parsed.data
  const current = check(await admin.from('profiles').select('id, username').eq('id', id).maybeSingle()).data
  if (!current) throw new ApiError(404, 'not_found', 'User not found.')
  const actor = adminOf(req)
  if (input.email) {
    const target = await admin.from('admin_users').select('user_id').eq('user_id', id).maybeSingle()
    if (target.data && actor.role !== 'super_admin') throw new ApiError(403, 'forbidden', 'Only a Super Admin can change another administrator’s email.')
    const { error } = await admin.auth.admin.updateUserById(id, { email: input.email, email_confirm: true })
    if (error) throw new ApiError(409, 'email_not_updated', error.code === 'email_exists' ? 'Another account already uses that email.' : 'The email could not be updated.')
  }
  const patch: Record<string, unknown> = {}
  for (const field of ['full_name', 'username', 'biography', 'website'] as const) if (input[field] !== undefined) patch[field] = input[field]
  if (Object.keys(patch).length) {
    patch.updated_at = new Date().toISOString()
    const { error } = await admin.from('profiles').update(patch).eq('id', id)
    if (error) throw new ApiError(error.code === '23505' ? 409 : 503, error.code === '23505' ? 'username_taken' : 'database_error', error.code === '23505' ? 'That username is already taken.' : 'The profile could not be updated.')
  }
  await logAdmin(req, 'edit_user', id, { fields: Object.keys(input) })
  res.json({ ok: true })
})

usersRouter.delete('/:id', allow('users:delete'), async (req, res) => {
  const id = uuid(req.params.id, 'user id')
  if (id === adminOf(req).id) throw new ApiError(400, 'bad_request', 'You cannot delete your own administrator account here.')
  const profile = check(await admin.from('profiles').select('id, username').eq('id', id).maybeSingle()).data
  if (!profile) throw new ApiError(404, 'not_found', 'User not found.')
  const confirm = typeof req.body?.confirm === 'string' ? req.body.confirm.trim() : ''
  if (confirm.toLowerCase() !== profile.username.toLowerCase() && confirm !== id) throw new ApiError(400, 'confirm_required', 'Type the account username to confirm deletion.')
  await assertCanTarget(adminOf(req), id)
  await logAdmin(req, 'delete_user', id, { username: profile.username })
  const { error } = await admin.auth.admin.deleteUser(id)
  if (error) throw new ApiError(503, 'delete_failed', 'The account could not be deleted. Try again.')
  res.json({ ok: true })
})

const moderateSchema = z.object({
  action: z.enum(['suspend', 'ban', 'shadowban', 'restore', 'unshadowban']),
  days: z.number().int().min(1).max(3650).optional(),
  reason: z.string().trim().max(500).optional(),
})

usersRouter.post('/:id/moderate', allow('users:write'), async (req, res) => {
  const id = uuid(req.params.id, 'user id')
  const parsed = moderateSchema.safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Choose a valid moderation action.')
  const { action } = parsed.data
  const reason = parsed.data.reason ?? ''
  const actor = adminOf(req)
  if (id === actor.id) throw new ApiError(400, 'bad_request', 'You cannot moderate your own administrator account.')
  const profile = check(await admin.from('profiles').select('id, username, account_status, suspended_until, shadow_banned').eq('id', id).maybeSingle()).data
  if (!profile) throw new ApiError(404, 'not_found', 'User not found.')
  await assertCanTarget(actor, id)

  if (action === 'suspend') {
    const days = parsed.data.days ?? 7
    const until = new Date(Date.now() + days * 86_400_000).toISOString()
    const ban = await admin.auth.admin.updateUserById(id, { ban_duration: `${days * 24}h` })
    if (ban.error) throw new ApiError(503, 'database_error', 'The suspension could not be applied.')
    check(await admin.from('profiles').update({ account_status: 'suspended', suspended_until: until, moderation_note: reason || `Suspended for ${days} day(s)` }).eq('id', id))
    await notifyUser(id, { title: 'Your account has been suspended', body: `Your account is suspended until ${new Date(until).toLocaleString()}.${reason ? ` Reason: ${reason}` : ''}`, priority: 'critical' })
  } else if (action === 'ban') {
    const ban = await admin.auth.admin.updateUserById(id, { ban_duration: '876000h' })
    if (ban.error) throw new ApiError(503, 'database_error', 'The ban could not be applied.')
    check(await admin.from('profiles').update({ account_status: 'banned_forever', suspended_until: null, moderation_note: reason || 'Permanently banned' }).eq('id', id))
    await notifyUser(id, { title: 'Your account has been permanently banned', body: reason ? `Reason: ${reason}` : 'Your account has been permanently banned for breaking the KikiChat rules.', priority: 'critical' })
  } else if (action === 'shadowban') {
    check(await admin.from('profiles').update({ shadow_banned: true, shadow_banned_at: new Date().toISOString(), shadow_ban_reason: reason || null }).eq('id', id))
    check(await admin.from('posts').update({ moderation_status: 'review', shadow_hidden: true }).eq('user_id', id).eq('moderation_status', 'approved'))
    check(await admin.from('stories').update({ moderation_status: 'review', shadow_hidden: true }).eq('user_id', id).eq('moderation_status', 'approved'))
  } else if (action === 'unshadowban') {
    check(await admin.from('profiles').update({ shadow_banned: false, shadow_banned_at: null, shadow_ban_reason: null }).eq('id', id))
    check(await admin.from('posts').update({ moderation_status: 'approved', shadow_hidden: false }).eq('user_id', id).eq('shadow_hidden', true))
    check(await admin.from('stories').update({ moderation_status: 'approved', shadow_hidden: false }).eq('user_id', id).eq('shadow_hidden', true))
  } else if (action === 'restore') {
    const unban = await admin.auth.admin.updateUserById(id, { ban_duration: 'none' })
    if (unban.error) throw new ApiError(503, 'database_error', 'The account could not be restored.')
    check(await admin.from('profiles').update({ account_status: 'active', suspended_until: null, moderation_note: reason || 'Restored by administrator' }).eq('id', id))
    await notifyUser(id, { title: 'Your account has been restored', body: 'Your KikiChat account is active again.', priority: 'high' })
  }

  await logAdmin(req, `user_${action}`, id, { username: profile.username, days: parsed.data.days, reason })
  res.json({ ok: true })
})

/** Chronological moderation history: administrator actions, recorded violations and appeals. */
usersRouter.get('/:id/history', allow('users:read'), async (req, res) => {
  const id = uuid(req.params.id, 'user id')
  const [actions, violations, appeals] = await Promise.all([
    admin.from('admin_audit_log').select('id, admin_id, action, details, created_at').eq('target', id).order('created_at', { ascending: false }).limit(100),
    admin.from('user_violations').select('id, category, severity, strike_number, summary, review_status, created_at').eq('user_id', id).order('created_at', { ascending: false }).limit(50),
    admin.from('account_appeals').select('id, reference, status, message, admin_response, created_at, reviewed_at').eq('user_id', id).order('created_at', { ascending: false }).limit(20),
  ])
  const adminIds = [...new Set((actions.data ?? []).map((row) => row.admin_id).filter(Boolean) as string[])]
  const admins = adminIds.length ? (await admin.from('profiles').select('id, username').in('id', adminIds)).data ?? [] : []
  const adminName = new Map(admins.map((row) => [row.id, row.username as string]))
  const events = [
    ...(actions.data ?? []).map((row) => ({
      id: `a-${row.id}`, kind: 'action', at: row.created_at, title: String(row.action).replace(/_/g, ' '),
      detail: typeof (row.details as { reason?: string })?.reason === 'string' ? (row.details as { reason: string }).reason : '',
      by: row.admin_id ? adminName.get(row.admin_id) ?? 'administrator' : 'system',
    })),
    ...(violations.data ?? []).map((row) => ({
      id: `v-${row.id}`, kind: 'violation', at: row.created_at, title: `${row.severity} violation · ${row.category}`,
      detail: row.summary ?? '', by: row.review_status ? `review: ${row.review_status}` : 'automatic',
    })),
    ...(appeals.data ?? []).map((row) => ({
      id: `p-${row.id}`, kind: 'appeal', at: row.created_at, title: `appeal ${row.reference} · ${row.status.replace('_', ' ')}`,
      detail: row.admin_response ? `${row.message}\nResponse: ${row.admin_response}` : row.message, by: 'member',
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
  res.json({ events })
})

usersRouter.post('/:id/badges', allow('verification:review'), async (req, res) => {
  const id = uuid(req.params.id, 'user id')
  const parsed = z.object({ kind: z.enum(['verified', 'premium']), action: z.enum(['grant', 'revoke']) }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Choose a badge and an action.')
  const profile = check(await admin.from('profiles').select('id, username').eq('id', id).maybeSingle()).data
  if (!profile) throw new ApiError(404, 'not_found', 'User not found.')
  if (parsed.data.action === 'grant') check(await admin.from('verified_badges').upsert({ user_id: id, kind: parsed.data.kind }, { onConflict: 'user_id,kind' }))
  else check(await admin.from('verified_badges').delete().eq('user_id', id).eq('kind', parsed.data.kind))
  await logAdmin(req, `badge_${parsed.data.action}`, id, { kind: parsed.data.kind, username: profile.username })
  res.json({ ok: true })
})

export { allAuthUsers, adminIdSet }
