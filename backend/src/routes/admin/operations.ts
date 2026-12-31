import { Router } from 'express'
import { z } from 'zod'
import { ApiError } from '../../lib/errors.js'
import { admin } from '../../lib/supabase.js'
import { sendRecoveryEmail } from '../../services/email.service.js'
import { adminOf, allow, check, escapeLike, logAdmin, notifyUser, paging, uuid } from './common.js'

export const operationsRouter = Router()

const emailsById = async () => {
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
  return new Map((data?.users ?? []).map((user) => [user.id, user.email ?? null]))
}

/* ---------- Support tickets ---------- */

const TICKET_STATUSES = ['open', 'in_progress', 'waiting_user', 'resolved', 'closed'] as const
const UNRESOLVED = ['open', 'in_progress', 'waiting_user']
const TICKET_CATEGORIES = ['account', 'security', 'posts', 'chat', 'groups', 'reels', 'notifications', 'privacy', 'payments', 'technical', 'other']

/** Queue overview for the Help Center: tickets by status, unresolved tickets by category, recovery and appeals waiting. */
operationsRouter.get('/support/stats', allow('support:read'), async (_req, res) => {
  const [tickets, recovery, appeals] = await Promise.all([
    admin.from('help_support_tickets').select('status, category, priority'),
    admin.from('recovery_requests').select('status'),
    admin.from('account_appeals').select('status'),
  ])
  check(tickets)
  const byStatus = Object.fromEntries(TICKET_STATUSES.map((status) => [status, 0])) as Record<string, number>
  const unresolvedByCategory: Record<string, number> = {}
  let urgent = 0
  for (const row of tickets.data ?? []) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1
    if (UNRESOLVED.includes(row.status)) {
      unresolvedByCategory[row.category] = (unresolvedByCategory[row.category] ?? 0) + 1
      if (row.priority === 'urgent' || row.priority === 'high') urgent += 1
    }
  }
  res.json({
    tickets: { ...byStatus, unresolved: UNRESOLVED.reduce((sum, status) => sum + (byStatus[status] ?? 0), 0), urgent, total: tickets.data?.length ?? 0 },
    unresolved_by_category: unresolvedByCategory,
    recovery_waiting: (recovery.data ?? []).filter((row) => ['submitted', 'in_review', 'more_info'].includes(row.status)).length,
    appeals_waiting: (appeals.data ?? []).filter((row) => ['pending', 'more_info'].includes(row.status)).length,
  })
})

operationsRouter.get('/support/tickets', allow('support:read'), async (req, res) => {
  const { page, limit, from, to } = paging(req)
  const status = typeof req.query.status === 'string' ? req.query.status : 'all'
  const priority = typeof req.query.priority === 'string' ? req.query.priority : 'all'
  const category = typeof req.query.category === 'string' ? req.query.category : 'all'
  const raw = typeof req.query.query === 'string' ? req.query.query.trim() : ''
  let query = admin.from('help_support_tickets').select(
    'id, user_id, subject, category, priority, status, description, created_at, updated_at, last_reply_at, assigned_admin, resolved_at',
    { count: 'exact' },
  )
  if ((TICKET_STATUSES as readonly string[]).includes(status)) query = query.eq('status', status)
  else if (status === 'unresolved') query = query.in('status', UNRESOLVED)
  else if (status === 'done') query = query.in('status', ['resolved', 'closed'])
  if (['low', 'normal', 'high', 'urgent'].includes(priority)) query = query.eq('priority', priority)
  if (TICKET_CATEGORIES.includes(category)) query = query.eq('category', category)
  if (raw) {
    const like = escapeLike(raw)
    query = query.or(`subject.ilike.%${like}%,description.ilike.%${like}%`)
  }
  const result = check(await query.order('updated_at', { ascending: false }).range(from, to))
  const tickets = result.data ?? []
  const [profiles, emails] = await Promise.all([
    tickets.length ? admin.from('profiles').select('id, username, full_name, avatar_url').in('id', tickets.map((ticket) => ticket.user_id)) : Promise.resolve({ data: [] }),
    emailsById(),
  ])
  const profileMap = new Map(((profiles.data ?? []) as any[]).map((profile) => [profile.id, profile]))
  res.json({
    tickets: tickets.map((ticket) => ({ ...ticket, user: profileMap.get(ticket.user_id) ?? null, user_email: emails.get(ticket.user_id) ?? null })),
    total: result.count ?? tickets.length, page, limit,
  })
})

operationsRouter.get('/support/tickets/:id', allow('support:read'), async (req, res) => {
  const id = uuid(req.params.id, 'ticket id')
  const ticket = check(await admin.from('help_support_tickets').select('*').eq('id', id).maybeSingle()).data
  if (!ticket) throw new ApiError(404, 'not_found', 'Ticket not found.')
  const [messages, profile, emails, otherTickets] = await Promise.all([
    admin.from('help_support_messages').select('id, sender_id, sender_role, body, created_at').eq('ticket_id', id).order('created_at'),
    admin.from('profiles').select('id, username, full_name, avatar_url, account_status, suspended_until, shadow_banned, moderation_note, created_at').eq('id', ticket.user_id).maybeSingle(),
    emailsById(),
    admin.from('help_support_tickets').select('id, subject, status, created_at').eq('user_id', ticket.user_id).neq('id', id).order('created_at', { ascending: false }).limit(5),
  ])
  res.json({
    ticket: { ...ticket, user: profile.data ?? null, user_email: emails.get(ticket.user_id) ?? null },
    messages: messages.data ?? [],
    other_tickets: otherTickets.data ?? [],
  })
})

const ticketPatch = (status: string | undefined) => {
  const patch: Record<string, unknown> = {}
  if (!status) return patch
  patch.status = status
  patch.resolved_at = status === 'resolved' || status === 'closed' ? new Date().toISOString() : null
  return patch
}

operationsRouter.patch('/support/tickets/:id', allow('support:write'), async (req, res) => {
  const id = uuid(req.params.id, 'ticket id')
  const parsed = z.object({
    status: z.enum(TICKET_STATUSES).optional(),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
    internal_note: z.string().trim().max(4000).optional(),
  }).safeParse(req.body ?? {})
  if (!parsed.success || (!parsed.data.status && !parsed.data.priority && parsed.data.internal_note === undefined)) throw new ApiError(400, 'bad_request', 'Choose a valid ticket status, priority or note.')
  const current = check(await admin.from('help_support_tickets').select('id, user_id, subject, status').eq('id', id).maybeSingle()).data
  if (!current) throw new ApiError(404, 'not_found', 'Ticket not found.')
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), assigned_admin: adminOf(req).id, ...ticketPatch(parsed.data.status) }
  if (parsed.data.priority) patch.priority = parsed.data.priority
  if (parsed.data.internal_note !== undefined) patch.internal_note = parsed.data.internal_note
  const result = check(await admin.from('help_support_tickets').update(patch).eq('id', id).select('id, status, priority, internal_note, resolved_at, updated_at').maybeSingle())
  if (parsed.data.status === 'resolved' && current.status !== 'resolved') {
    await notifyUser(current.user_id, { title: 'Your support request was resolved', body: `“${current.subject}” is marked as resolved. Reply in the Help Center if you still need help.`, target_url: '#/help' })
  }
  await logAdmin(req, 'update_ticket', id, { status: parsed.data.status, priority: parsed.data.priority, note_changed: parsed.data.internal_note !== undefined })
  res.json({ ticket: result.data })
})

operationsRouter.post('/support/tickets/:id/reply', allow('support:write'), async (req, res) => {
  const id = uuid(req.params.id, 'ticket id')
  const parsed = z.object({
    body: z.string().trim().min(1).max(6000),
    status: z.enum(['waiting_user', 'in_progress', 'resolved', 'closed']).default('waiting_user'),
  }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Write a reply before sending.')
  const ticket = check(await admin.from('help_support_tickets').select('id, user_id, subject, status').eq('id', id).maybeSingle()).data
  if (!ticket) throw new ApiError(404, 'not_found', 'Ticket not found.')
  const actor = adminOf(req)
  const now = new Date().toISOString()
  const message = check(await admin.from('help_support_messages').insert({ ticket_id: id, sender_id: actor.id, sender_role: 'admin', body: parsed.data.body }).select('id, sender_role, body, created_at').single())
  check(await admin.from('help_support_tickets').update({ ...ticketPatch(parsed.data.status), updated_at: now, last_reply_at: now, assigned_admin: actor.id }).eq('id', id))
  const resolved = parsed.data.status === 'resolved' || parsed.data.status === 'closed'
  await notifyUser(ticket.user_id, {
    title: resolved ? 'Support replied and resolved your request' : 'Support replied to your request',
    body: `An administrator replied to “${ticket.subject}”.`, priority: 'high', target_url: '#/help',
  })
  await logAdmin(req, 'reply_ticket', id, { status: parsed.data.status })
  res.status(201).json({ message: message.data })
})

/* ---------- Account recovery reports ---------- */

operationsRouter.get('/support/recovery', allow('support:read'), async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'all'
  let query = admin.from('recovery_requests').select('id, reference, email, phone, username, details, email_matches, matched_user_id, status, admin_note, reviewed_by, created_at, updated_at')
  if (['submitted', 'in_review', 'more_info', 'approved', 'rejected'].includes(status)) query = query.eq('status', status)
  const result = check(await query.order('created_at', { ascending: false }).limit(200))
  res.json({ reports: result.data ?? [] })
})

operationsRouter.get('/support/recovery/:id/documents', allow('support:read'), async (req, res) => {
  const id = uuid(req.params.id, 'report id')
  const report = check(await admin.from('recovery_requests').select('id_path, selfie_path').eq('id', id).maybeSingle()).data
  if (!report?.id_path || !report.selfie_path) throw new ApiError(404, 'not_found', 'Documents are no longer stored.')
  const signed = await admin.storage.from('recovery-documents').createSignedUrls([report.id_path, report.selfie_path], 60)
  if (signed.error) throw new ApiError(503, 'storage_error', 'Documents could not be opened.')
  await logAdmin(req, 'view_recovery_documents', id)
  res.json({ idUrl: signed.data[0].signedUrl, selfieUrl: signed.data[1].signedUrl })
})

operationsRouter.patch('/support/recovery/:id', allow('support:write'), async (req, res) => {
  const id = uuid(req.params.id, 'report id')
  const parsed = z.object({ status: z.enum(['in_review', 'more_info', 'approved', 'rejected']), note: z.string().trim().max(1000).optional() }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Choose a valid recovery status.')
  const actor = adminOf(req)
  const result = check(await admin.from('recovery_requests')
    .update({ status: parsed.data.status, admin_note: parsed.data.note ?? '', reviewed_by: actor.id, updated_at: new Date().toISOString() })
    .eq('id', id).select('reference, email, matched_user_id, id_path, selfie_path').maybeSingle())
  const data = result.data
  if (!data) throw new ApiError(404, 'not_found', 'Recovery report not found.')
  if ((parsed.data.status === 'approved' || parsed.data.status === 'rejected') && data.id_path) {
    const removed = await admin.storage.from('recovery-documents').remove([data.id_path, data.selfie_path])
    if (!removed.error) await admin.from('recovery_requests').update({ id_path: null, selfie_path: null }).eq('id', id)
  }
  let notified = false
  if (data.matched_user_id) {
    notified = await notifyUser(data.matched_user_id, { title: 'Account recovery report updated', body: `Report ${data.reference} is now: ${parsed.data.status.replace('_', ' ')}.`, priority: 'high', target_url: '#/help' })
  }
  let emailed = false
  try { emailed = await sendRecoveryEmail(data.email, data.reference, parsed.data.status, parsed.data.note ?? '') } catch (error) { console.error('Recovery email failed:', error instanceof Error ? error.message : 'unknown') }
  await logAdmin(req, 'update_recovery', id, { status: parsed.data.status })
  res.json({ notified, emailed })
})

/* ---------- Announcements and broadcasts ---------- */

operationsRouter.get('/announcements', allow('announcements:read'), async (_req, res) => {
  const result = await admin.from('system_announcements').select('*').order('created_at', { ascending: false }).limit(100)
  if (result.error) throw new ApiError(503, 'database_error', 'Announcements could not be loaded.')
  res.json(result.data ?? [])
})

const announcementSchema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(1).max(4000),
  severity: z.enum(['info', 'success', 'warning', 'critical']),
  is_published: z.boolean().optional(),
  ends_at: z.string().datetime({ offset: true }).nullable().optional(),
})

operationsRouter.post('/announcements', allow('announcements:write'), async (req, res) => {
  const parsed = announcementSchema.safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Enter a valid announcement title, message and severity.')
  const actor = adminOf(req)
  const result = check(await admin.from('system_announcements').insert({
    title: parsed.data.title, body: parsed.data.body, severity: parsed.data.severity,
    is_published: parsed.data.is_published === true, ends_at: parsed.data.ends_at ?? null, created_by: actor.id,
  }).select().single())
  await logAdmin(req, 'publish_announcement', String(result.data.id))
  res.status(201).json({ announcement: result.data })
})

operationsRouter.patch('/announcements/:id', allow('announcements:write'), async (req, res) => {
  const id = uuid(req.params.id, 'announcement id')
  const parsed = z.object({ is_published: z.boolean().optional(), ends_at: z.string().datetime({ offset: true }).nullable().optional(), severity: z.enum(['info', 'success', 'warning', 'critical']).optional() }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Invalid announcement update.')
  const patch: Record<string, unknown> = {}
  if (parsed.data.is_published !== undefined) patch.is_published = parsed.data.is_published
  if (parsed.data.ends_at !== undefined) patch.ends_at = parsed.data.ends_at
  if (parsed.data.severity !== undefined) patch.severity = parsed.data.severity
  if (!Object.keys(patch).length) throw new ApiError(400, 'bad_request', 'Nothing to update.')
  const result = check(await admin.from('system_announcements').update(patch).eq('id', id).select().maybeSingle())
  if (!result.data) throw new ApiError(404, 'not_found', 'Announcement not found.')
  await logAdmin(req, 'update_announcement', id, patch)
  res.json({ announcement: result.data })
})

operationsRouter.delete('/announcements/:id', allow('announcements:write'), async (req, res) => {
  const id = uuid(req.params.id, 'announcement id')
  const result = check(await admin.from('system_announcements').delete().eq('id', id).select('id').maybeSingle())
  if (!result.data) throw new ApiError(404, 'not_found', 'Announcement not found.')
  await logAdmin(req, 'delete_announcement', id)
  res.json({ ok: true })
})

operationsRouter.post('/broadcast', allow('announcements:write'), async (req, res) => {
  const parsed = z.object({
    title: z.string().trim().min(3).max(120),
    body: z.string().trim().min(1).max(800),
    severity: z.enum(['info', 'success', 'warning', 'critical']).default('info'),
    target: z.enum(['all', 'selected']).default('all'),
    user_ids: z.array(z.uuid()).max(500).optional(),
  }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Enter a title, message and recipients.')
  const { title, body, severity, target } = parsed.data
  let recipients: string[] = parsed.data.user_ids ?? []
  if (target === 'all') {
    const { data, error } = await admin.from('profiles').select('id').limit(5000)
    if (error) throw new ApiError(503, 'database_error', 'Recipients could not be loaded.')
    recipients = (data ?? []).map((row) => row.id as string)
  }
  recipients = [...new Set(recipients)]
  if (!recipients.length) throw new ApiError(400, 'bad_request', 'Choose at least one recipient.')
  const priority = severity === 'critical' || severity === 'warning' ? 'high' : 'normal'
  let sent = 0
  for (let i = 0; i < recipients.length; i += 200) {
    const chunk = recipients.slice(i, i + 200).map((id) => ({
      recipient_id: id, type: 'system', category: 'system', priority, title, body, target_url: '#/notifications',
      metadata: { broadcast: true, severity },
    }))
    const { error } = await admin.from('notifications').insert(chunk)
    if (error) {
      console.error('Broadcast insert failed:', error.message)
      if (sent === 0) throw new ApiError(503, 'database_error', 'The broadcast could not be delivered.')
      break
    }
    sent += chunk.length
  }
  await logAdmin(req, 'send_broadcast', target === 'all' ? 'all users' : `${sent} selected users`, { sent, severity })
  res.status(201).json({ sent, recipients: recipients.length })
})

/* ---------- Platform settings ---------- */

const settingValidators: Record<string, (value: unknown) => { ok: true; value: unknown } | { ok: false; message: string }> = {
  maintenance_mode: (v) => typeof v === 'boolean' ? { ok: true, value: v } : { ok: false, message: 'Value must be true or false.' },
  registration_enabled: (v) => typeof v === 'boolean' ? { ok: true, value: v } : { ok: false, message: 'Value must be true or false.' },
  content_moderation_enabled: (v) => typeof v === 'boolean' ? { ok: true, value: v } : { ok: false, message: 'Value must be true or false.' },
  ai_support_enabled: (v) => typeof v === 'boolean' ? { ok: true, value: v } : { ok: false, message: 'Value must be true or false.' },
  platform_name: (v) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 60 ? { ok: true, value: v.trim() } : { ok: false, message: 'Platform name must be 1-60 characters.' },
  logo_url: (v) => typeof v === 'string' && (v.trim() === '' || /^https?:\/\//i.test(v.trim())) && v.length <= 500 ? { ok: true, value: v.trim() } : { ok: false, message: 'Logo URL must start with http:// or https://.' },
  brand_color: (v) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? { ok: true, value: v.trim().toUpperCase() } : { ok: false, message: 'Brand color must be a hex value such as #FF8000.' },
  maintenance_message: (v) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 300 ? { ok: true, value: v.trim() } : { ok: false, message: 'Maintenance message must be 1-300 characters.' },
  terms_of_service: (v) => typeof v === 'string' && v.length <= 20000 ? { ok: true, value: v } : { ok: false, message: 'Terms text is too long.' },
  privacy_policy: (v) => typeof v === 'string' && v.length <= 20000 ? { ok: true, value: v } : { ok: false, message: 'Privacy policy text is too long.' },
  support_email: (v) => typeof v === 'string' && (v.trim() === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())) ? { ok: true, value: v.trim() } : { ok: false, message: 'Enter a valid support email or leave it empty.' },
}

operationsRouter.get('/settings', allow('settings:read'), async (_req, res) => {
  const { data, error } = await admin.from('platform_settings').select('key, value, description, updated_at').order('key')
  if (error) throw new ApiError(503, 'database_error', 'Settings could not be loaded.')
  res.json(data ?? [])
})

operationsRouter.put('/settings/:key', allow('settings:write'), async (req, res) => {
  const key = String(req.params.key)
  const validator = settingValidators[key]
  if (!validator) throw new ApiError(400, 'bad_request', 'Unknown platform setting.')
  const parsed = validator(req.body?.value)
  if (!parsed.ok) throw new ApiError(400, 'bad_request', parsed.message)
  const result = check(await admin.from('platform_settings')
    .upsert({ key, value: parsed.value as any, updated_by: adminOf(req).id, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    .select('key, value, description, updated_at').single())
  await logAdmin(req, `update_setting_${key}`, String(parsed.value).slice(0, 120))
  res.json(result.data)
})

/* ---------- Audit logs ---------- */

operationsRouter.get('/logs', allow('logs:read'), async (req, res) => {
  const { page, limit, from, to } = paging(req)
  const raw = typeof req.query.query === 'string' ? escapeLike(req.query.query.trim()) : ''
  const action = typeof req.query.action === 'string' ? req.query.action.trim() : ''
  const adminId = typeof req.query.admin_id === 'string' ? req.query.admin_id : ''
  let query = admin.from('admin_audit_log').select('id, admin_id, action, target, details, ip, created_at', { count: 'exact' })
  if (raw) query = query.or(`action.ilike.%${raw}%,target.ilike.%${raw}%`)
  if (action) query = query.ilike('action', `%${escapeLike(action)}%`)
  if (adminId && /^[0-9a-f-]{36}$/i.test(adminId)) query = query.eq('admin_id', adminId)
  if (typeof req.query.from === 'string' && !Number.isNaN(Date.parse(req.query.from))) query = query.gte('created_at', new Date(req.query.from).toISOString())
  if (typeof req.query.to === 'string' && !Number.isNaN(Date.parse(req.query.to))) query = query.lte('created_at', new Date(req.query.to).toISOString())
  const result = check(await query.order('created_at', { ascending: false }).range(from, to))
  const logs = result.data ?? []
  const ids = [...new Set(logs.map((row) => row.admin_id).filter(Boolean))] as string[]
  const [profiles, emails] = await Promise.all([
    ids.length ? admin.from('profiles').select('id, username, full_name').in('id', ids) : Promise.resolve({ data: [] }),
    emailsById(),
  ])
  const profileMap = new Map(((profiles.data ?? []) as any[]).map((profile) => [profile.id, profile]))
  res.json({
    logs: logs.map((row) => ({ ...row, admin: row.admin_id ? { email: emails.get(row.admin_id) ?? null, ...(profileMap.get(row.admin_id) ?? {}) } : null })),
    total: result.count ?? logs.length, page, limit,
  })
})
