import { Router } from 'express'
import { z } from 'zod'
import { ApiError } from '../../lib/errors.js'
import { admin } from '../../lib/supabase.js'
import { adminOf, allow, check, logAdmin, notifyUser, paging, uuid } from './common.js'

export const verificationRouter = Router()

verificationRouter.get('/', allow('verification:read'), async (req, res) => {
  const { page, limit, from, to } = paging(req)
  const status = typeof req.query.status === 'string' ? req.query.status : 'all'
  let query = admin.from('verification_requests').select(
    'id, user_id, kind, reason, category, known_as, links, status, review_note, reviewed_by, reviewed_at, created_at, profiles!verification_requests_user_id_fkey(id, username, full_name, avatar_url)',
    { count: 'exact' },
  )
  if (['pending', 'approved', 'rejected'].includes(status)) query = query.eq('status', status)
  const result = check(await query.order('created_at', { ascending: false }).range(from, to))
  const userIds = [...new Set((result.data ?? []).map((row) => row.user_id as string))]
  const badgesResult = userIds.length ? await admin.from('verified_badges').select('user_id, kind').in('user_id', userIds) : { data: [] as { user_id: string; kind: string }[] }
  const reviewersResult = (result.data ?? []).some((row) => row.reviewed_by) ? await admin.auth.admin.listUsers({ page: 1, perPage: 1000 }) : null
  const emailById = new Map((reviewersResult?.data?.users ?? []).map((user) => [user.id, user.email]))
  const badgeMap = new Map<string, string[]>()
  for (const row of badgesResult.data ?? []) {
    const list = badgeMap.get(row.user_id) ?? []
    list.push(row.kind)
    badgeMap.set(row.user_id, list)
  }
  const requests = (result.data ?? []).map((row) => ({
    ...row,
    badges: badgeMap.get(row.user_id) ?? [],
    reviewer_email: row.reviewed_by ? emailById.get(row.reviewed_by) ?? null : null,
  }))
  res.json({ requests, total: result.count ?? requests.length, page, limit })
})

/** One application with the applicant's full account record, for an informed review. */
verificationRouter.get('/:id', allow('verification:read'), async (req, res) => {
  const id = uuid(req.params.id, 'request id')
  const request = check(await admin.from('verification_requests').select('*').eq('id', id).maybeSingle()).data
  if (!request) throw new ApiError(404, 'not_found', 'Verification request not found.')
  const userId = request.user_id as string
  const head = (table: string, column: string) => admin.from(table).select('*', { count: 'exact', head: true }).eq(column, userId)
  const [profile, authUser, badges, history, violations, posts, followers, following, reports] = await Promise.all([
    admin.from('profiles').select('id, username, full_name, avatar_url, biography, website, created_at, last_seen_at, account_status, suspended_until, warning_count, shadow_banned').eq('id', userId).maybeSingle(),
    admin.auth.admin.getUserById(userId),
    admin.from('verified_badges').select('kind, created_at').eq('user_id', userId),
    admin.from('verification_requests').select('id, kind, status, review_note, created_at, reviewed_at').eq('user_id', userId).neq('id', id).order('created_at', { ascending: false }).limit(10),
    admin.from('user_violations').select('id, category, severity, summary, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(10),
    head('posts', 'user_id'),
    admin.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', userId),
    admin.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', userId),
    admin.from('content_reports').select('*', { count: 'exact', head: true }).eq('target_id', userId),
  ])
  const user = authUser.data.user
  res.json({
    request,
    profile: profile.data ?? null,
    account: {
      email: user?.email ?? null,
      email_confirmed: Boolean(user?.email_confirmed_at),
      last_sign_in_at: user?.last_sign_in_at ?? null,
      joined_at: user?.created_at ?? profile.data?.created_at ?? null,
    },
    badges: badges.data ?? [],
    previous_requests: history.data ?? [],
    violations: violations.data ?? [],
    counts: { posts: posts.count ?? 0, followers: followers.count ?? 0, following: following.count ?? 0, reports: reports.count ?? 0 },
  })
})

verificationRouter.patch('/:id', allow('verification:review'), async (req, res) => {
  const id = uuid(req.params.id, 'request id')
  const parsed = z.object({ status: z.enum(['approved', 'rejected']), note: z.string().trim().max(500).optional() }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Choose approve or reject.')
  const request = check(await admin.from('verification_requests').select('*').eq('id', id).maybeSingle()).data
  if (!request) throw new ApiError(404, 'not_found', 'Verification request not found.')
  if (request.status !== 'pending') throw new ApiError(409, 'conflict', 'This request has already been reviewed.')

  const now = new Date().toISOString()
  const updated = check(await admin.from('verification_requests')
    .update({ status: parsed.data.status, review_note: parsed.data.note ?? '', reviewed_by: adminOf(req).id, reviewed_at: now })
    .eq('id', id).eq('status', 'pending').select('id').maybeSingle())
  if (!updated.data) throw new ApiError(409, 'conflict', 'This request has already been reviewed.')

  if (parsed.data.status === 'approved') {
    check(await admin.from('verified_badges').upsert({ user_id: request.user_id, kind: request.kind }, { onConflict: 'user_id,kind' }))
  }
  const badgeName = request.kind === 'premium' ? 'KikiChat Premium' : 'verified'
  await notifyUser(request.user_id, {
    title: parsed.data.status === 'approved' ? `You are now ${badgeName}` : 'Verification request update',
    body: parsed.data.status === 'approved'
      ? 'Your verification review was successful. The badge now appears on your profile and content.'
      : `Your verification request was not approved.${parsed.data.note ? ` Note: ${parsed.data.note}` : ''}`,
    target_url: '#/settings',
  })
  await logAdmin(req, 'review_verification', id, { user_id: request.user_id, kind: request.kind, status: parsed.data.status })
  res.json({ ok: true })
})

verificationRouter.post('/badges', allow('verification:review'), async (req, res) => {
  const parsed = z.object({
    user_id: z.string().uuid('Invalid user id.'),
    kind: z.enum(['verified', 'premium']),
    action: z.enum(['grant', 'revoke']),
  }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Choose a user, badge and action.')
  const { user_id, kind, action } = parsed.data
  const profile = check(await admin.from('profiles').select('id, username').eq('id', user_id).maybeSingle()).data
  if (!profile) throw new ApiError(404, 'not_found', 'User not found.')
  if (action === 'grant') check(await admin.from('verified_badges').upsert({ user_id, kind }, { onConflict: 'user_id,kind' }))
  else check(await admin.from('verified_badges').delete().eq('user_id', user_id).eq('kind', kind))
  const badgeName = kind === 'premium' ? 'KikiChat Premium' : 'verified'
  await notifyUser(user_id, action === 'grant'
    ? { title: `You are now ${badgeName}`, body: 'An administrator added this badge to your account. It now appears on your profile and content.', target_url: '#/settings' }
    : { title: 'Badge removed', body: `The ${badgeName} badge was removed from your account. Contact the Help Center if you have questions.`, target_url: '#/help' })
  await logAdmin(req, `badge_${action}`, user_id, { kind, username: profile.username })
  res.json({ ok: true })
})
