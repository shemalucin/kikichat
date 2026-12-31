import { Router } from 'express'
import { z } from 'zod'
import { ApiError } from '../../lib/errors.js'
import { admin } from '../../lib/supabase.js'
import { sendAppealEmail } from '../../services/email.service.js'
import { adminOf, allow, check, logAdmin, notifyUser, paging, uuid } from './common.js'

export const appealsAdminRouter = Router()

appealsAdminRouter.get('/appeals', allow('users:read'), async (req, res) => {
  const { page, limit, from, to } = paging(req)
  const status = typeof req.query.status === 'string' ? req.query.status : 'open'
  let query = admin.from('account_appeals').select(
    'id, reference, user_id, email, account_status, message, status, admin_response, reviewed_by, reviewed_at, created_at, updated_at',
    { count: 'exact' },
  )
  if (status === 'open') query = query.in('status', ['pending', 'more_info'])
  else if (['pending', 'more_info', 'approved', 'rejected'].includes(status)) query = query.eq('status', status)
  const result = check(await query.order('created_at', { ascending: false }).range(from, to))
  const appeals = result.data ?? []
  const ids = [...new Set(appeals.map((row) => row.user_id as string))]
  const profiles = ids.length
    ? check(await admin.from('profiles').select('id, username, full_name, avatar_url, account_status, suspended_until, shadow_banned, moderation_note').in('id', ids)).data ?? []
    : []
  const byId = new Map(profiles.map((profile) => [profile.id, profile]))
  res.json({ appeals: appeals.map((row) => ({ ...row, profile: byId.get(row.user_id) ?? null })), total: result.count ?? appeals.length, page, limit })
})

appealsAdminRouter.patch('/appeals/:id', allow('users:write'), async (req, res) => {
  const id = uuid(req.params.id, 'appeal id')
  const parsed = z.object({
    status: z.enum(['more_info', 'approved', 'rejected']),
    response: z.string().trim().max(2000).default(''),
    restore: z.boolean().default(true),
  }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Choose a decision for this appeal.')
  const appeal = check(await admin.from('account_appeals').select('*').eq('id', id).maybeSingle()).data
  if (!appeal) throw new ApiError(404, 'not_found', 'Appeal not found.')
  if (['approved', 'rejected'].includes(appeal.status)) throw new ApiError(409, 'conflict', 'This appeal has already been decided.')
  const actor = adminOf(req)
  const { status, response, restore } = parsed.data

  let restored = false
  if (status === 'approved' && restore) {
    const target = await admin.from('admin_users').select('role').eq('user_id', appeal.user_id).maybeSingle()
    if (target.data && actor.role !== 'super_admin') throw new ApiError(403, 'forbidden', 'Only a Super Admin can restore another administrator.')
    const unban = await admin.auth.admin.updateUserById(appeal.user_id, { ban_duration: 'none' })
    if (unban.error) throw new ApiError(503, 'database_error', 'The account could not be restored.')
    check(await admin.from('profiles').update({
      account_status: 'active', suspended_until: null, moderation_note: `Restored on appeal ${appeal.reference}`,
      shadow_banned: false, shadow_banned_at: null, shadow_ban_reason: null, restored_at: new Date().toISOString(),
    }).eq('id', appeal.user_id))
    check(await admin.from('posts').update({ moderation_status: 'approved', shadow_hidden: false }).eq('user_id', appeal.user_id).eq('shadow_hidden', true))
    check(await admin.from('stories').update({ moderation_status: 'approved', shadow_hidden: false }).eq('user_id', appeal.user_id).eq('shadow_hidden', true))
    restored = true
  }

  check(await admin.from('account_appeals').update({
    status, admin_response: response, reviewed_by: actor.id, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq('id', id))

  if (restored) await notifyUser(appeal.user_id, { title: 'Your appeal was approved', body: `Your account is active again.${response ? ` ${response}` : ''}`, priority: 'high' })
  const emailed = await sendAppealEmail(appeal.email, appeal.reference, status, response)
  await logAdmin(req, `appeal_${status}`, appeal.user_id, { appeal_id: id, reference: appeal.reference, restored })
  res.json({ ok: true, restored, emailed })
})
