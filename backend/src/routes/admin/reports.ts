import { Router } from 'express'
import { z } from 'zod'
import { ApiError } from '../../lib/errors.js'
import { admin } from '../../lib/supabase.js'
import { adminOf, allow, check, logAdmin, notifyUser, paging, uuid } from './common.js'
import { writeModerationLog } from './content.js'

export const reportsRouter = Router()

const DURATION = { suspend: '720h', ban: '876000h', restore: 'none' } as const

async function applyUserAction(actorId: string, userId: string, action: string) {
  if (action === 'verify') {
    check(await admin.from('verified_badges').upsert({ user_id: userId, kind: 'verified' }, { onConflict: 'user_id,kind' }))
  } else if (action in DURATION) {
    const isAdmin = Boolean((await admin.from('admin_users').select('user_id').eq('user_id', userId).maybeSingle()).data)
    if (isAdmin) throw new ApiError(400, 'bad_request', 'Administrator accounts cannot be moderated here.')
    const ban = await admin.auth.admin.updateUserById(userId, { ban_duration: DURATION[action as keyof typeof DURATION] })
    if (ban.error) throw new ApiError(503, 'database_error', 'The account status could not be changed.')
    const accountStatus = action === 'ban' ? 'banned_forever' : action === 'suspend' ? 'suspended' : 'active'
    check(await admin.from('profiles').update({
      account_status: accountStatus,
      suspended_until: action === 'suspend' ? new Date(Date.now() + 30 * 86_400_000).toISOString() : null,
    }).eq('id', userId))
    if (action !== 'restore') {
      await notifyUser(userId, { title: action === 'ban' ? 'Your account has been banned' : 'Your account has been suspended', body: 'An administrator took action on your account. Contact support if you believe this is a mistake.', priority: 'critical' })
    }
  } else {
    throw new ApiError(400, 'bad_request', 'Unknown action.')
  }
  await admin.from('admin_audit_log').insert({ admin_id: actorId, action, target: userId, details: {} })
}

reportsRouter.get('/reports', allow('reports:read'), async (req, res) => {
  const { page, limit, from, to } = paging(req)
  const status = typeof req.query.status === 'string' ? req.query.status : 'all'
  const targetType = typeof req.query.target_type === 'string' ? req.query.target_type : 'all'
  let query = admin.from('content_reports').select('*', { count: 'exact' })
  if (['pending', 'reviewed', 'actioned', 'dismissed'].includes(status)) query = query.eq('status', status)
  if (['post', 'comment', 'story', 'user'].includes(targetType)) query = query.eq('target_type', targetType)
  const result = check(await query.order('created_at', { ascending: false }).range(from, to))
  const reports = (result.data ?? []) as any[]

  const idsByType = { post: new Set<string>(), comment: new Set<string>(), story: new Set<string>(), user: new Set<string>() }
  for (const report of reports) (idsByType[report.target_type as keyof typeof idsByType])?.add(report.target_id)
  const reporterIds = [...new Set(reports.map((report) => report.reporter_id as string))]
  const fetchIds = (set: Set<string>) => [...set]

  const [posts, comments, stories, users, reporters] = await Promise.all([
    idsByType.post.size ? admin.from('posts').select('id, caption, media_type, media_url, thumbnail_url, moderation_status, user_id, created_at').in('id', fetchIds(idsByType.post)) : Promise.resolve({ data: [] }),
    idsByType.comment.size ? admin.from('comments').select('id, body, post_id, user_id, moderation_status, created_at').in('id', fetchIds(idsByType.comment)) : Promise.resolve({ data: [] }),
    idsByType.story.size ? admin.from('stories').select('id, caption, media_type, media_url, moderation_status, user_id, expires_at, created_at').in('id', fetchIds(idsByType.story)) : Promise.resolve({ data: [] }),
    idsByType.user.size ? admin.from('profiles').select('id, username, full_name, avatar_url, account_status, shadow_banned').in('id', fetchIds(idsByType.user)) : Promise.resolve({ data: [] }),
    reporterIds.length ? admin.from('profiles').select('id, username, full_name, avatar_url').in('id', reporterIds) : Promise.resolve({ data: [] }),
  ])
  const index = (rows: any[] | null | undefined) => new Map((rows ?? []).map((row) => [row.id, row]))
  const targets: Record<string, Map<string, any>> = { post: index(posts.data), comment: index(comments.data), story: index(stories.data), user: index(users.data) }
  const reporterMap = index(reporters.data)

  res.json({
    reports: reports.map((report) => ({
      ...report,
      reporter: reporterMap.get(report.reporter_id) ?? null,
      target: targets[report.target_type as keyof typeof targets]?.get(report.target_id) ?? null,
    })),
    total: result.count ?? reports.length, page, limit,
  })
})

reportsRouter.patch('/reports/:id', allow('reports:write'), async (req, res) => {
  const id = uuid(req.params.id, 'report id')
  const parsed = z.object({ status: z.enum(['reviewed', 'actioned', 'dismissed']), action: z.enum(['remove', 'suspend_user', 'ban_user', 'none']).optional() }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Choose a valid report decision.')
  const report = check(await admin.from('content_reports').select('*').eq('id', id).eq('status', 'pending').maybeSingle()).data
  if (!report) throw new ApiError(409, 'conflict', 'This report has already been reviewed.')
  const actor = adminOf(req)

  if (parsed.data.status === 'actioned') {
    if (report.target_type === 'post') {
      check(await admin.from('posts').update({ moderation_status: parsed.data.action === 'none' ? 'review' : 'removed' }).eq('id', report.target_id))
      await writeModerationLog({ event_type: 'report_action', source_table: 'posts', source_id: report.target_id, decision: 'removed', details: { report_id: id, by: actor.id } })
      await notifyUser(report.target_id ? (await admin.from('posts').select('user_id').eq('id', report.target_id).maybeSingle()).data?.user_id : null, { title: 'Your content was removed', body: 'A reported post was removed after review for breaking the KikiChat rules.', priority: 'high' })
    } else if (report.target_type === 'comment') {
      if (parsed.data.action === 'none') check(await admin.from('comments').update({ moderation_status: 'removed' }).eq('id', report.target_id))
      else check(await admin.from('comments').delete().eq('id', report.target_id))
      await writeModerationLog({ event_type: 'report_action', source_table: 'comments', source_id: report.target_id, decision: 'removed', details: { report_id: id, by: actor.id } })
    } else if (report.target_type === 'story') {
      const story = check(await admin.from('stories').select('id, media_url, user_id').eq('id', report.target_id).maybeSingle()).data
      check(await admin.from('stories').delete().eq('id', report.target_id))
      if (story?.media_url && !/^https?:\/\//i.test(story.media_url)) {
        const removed = await admin.storage.from('stories-media').remove([story.media_url])
        if (removed.error) console.error('Reported story media cleanup failed:', removed.error.message)
      }
      await writeModerationLog({ user_id: story?.user_id, event_type: 'report_action', source_table: 'stories', source_id: report.target_id, decision: 'deleted', details: { report_id: id, by: actor.id } })
    } else if (report.target_type === 'user') {
      const action = parsed.data.action === 'ban_user' ? 'ban' : 'suspend'
      await applyUserAction(actor.id, report.target_id, action)
    }
  }

  const updated = check(await admin.from('content_reports')
    .update({ status: parsed.data.status, reviewed_by: actor.id, reviewed_at: new Date().toISOString() })
    .eq('id', id).eq('status', 'pending').select('id').maybeSingle())
  if (!updated.data) throw new ApiError(409, 'conflict', 'This report has already been reviewed.')
  await logAdmin(req, `review_report_${parsed.data.status}`, id, { target_type: report.target_type, action: parsed.data.action })
  res.json({ ok: true })
})

reportsRouter.get('/requests', allow('moderation:read'), async (_req, res) => {
  const { data, error } = await admin.from('ai_action_requests').select('*').eq('status', 'pending').order('priority').order('created_at')
  if (error) throw new ApiError(503, 'database_error', 'AI requests could not be loaded.')
  res.json(data ?? [])
})

reportsRouter.post('/requests/:id/:decision', allow('moderation:write'), async (req, res) => {
  const id = uuid(req.params.id, 'request id')
  const decision = req.params.decision
  const status = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : null
  if (!status) throw new ApiError(400, 'bad_request', 'Unknown decision.')
  const actor = adminOf(req)
  // Claim the request first so two clicks cannot run it twice.
  const claimed = check(await admin.from('ai_action_requests')
    .update({ status, decided_by: actor.id, decided_at: new Date().toISOString() })
    .eq('id', id).eq('status', 'pending').select().maybeSingle())
  const request = claimed.data as { id: string; action: string; target_user_id: string } | null
  if (!request) throw new ApiError(409, 'conflict', 'This request was already decided.')
  try {
    if (status === 'approved') await applyUserAction(actor.id, request.target_user_id, request.action)
    else await logAdmin(req, 'reject_request', request.id)
  } catch (error) {
    await admin.from('ai_action_requests').update({ status: 'pending', decided_by: null, decided_at: null }).eq('id', request.id)
    throw error
  }
  res.json({ ok: true })
})
