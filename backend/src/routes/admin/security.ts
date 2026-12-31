import { Router } from 'express'
import { z } from 'zod'
import { ApiError } from '../../lib/errors.js'
import { admin } from '../../lib/supabase.js'
import { clearBlockedIpsCache } from '../../middleware/blockedIps.js'
import { adminOf, allow, check, logAdmin, paging, uuid } from './common.js'

export const securityRouter = Router()

const ipSchema = z.string().trim().min(3).max(64).regex(/^[0-9a-fA-F:.]+$/, 'Enter a valid IP address.')

securityRouter.get('/security', allow('security:read'), async (_req, res) => {
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString()
  const [attempts, blocked, keywords, failedAdmin24h, failedApp24h, recentFailures] = await Promise.all([
    admin.from('login_attempts').select('id, scope, email, ip, success, reason, created_at').order('created_at', { ascending: false }).limit(100),
    admin.from('blocked_ips').select('ip, reason, created_at, expires_at').order('created_at', { ascending: false }).limit(200),
    admin.from('banned_keywords').select('id, word, severity, created_at').order('created_at', { ascending: false }).limit(200),
    admin.from('login_attempts').select('*', { count: 'exact', head: true }).eq('scope', 'admin').eq('success', false).gte('created_at', dayAgo),
    admin.from('login_attempts').select('*', { count: 'exact', head: true }).eq('scope', 'app').eq('success', false).gte('created_at', dayAgo),
    admin.from('login_attempts').select('ip, email, created_at').eq('success', false).gte('created_at', dayAgo).order('created_at', { ascending: false }).limit(1000),
  ])
  const byIp = new Map<string, { ip: string; failures: number; last_at: string; emails: Set<string> }>()
  for (const row of recentFailures.data ?? []) {
    const entry = byIp.get(row.ip) ?? { ip: row.ip, failures: 0, last_at: row.created_at, emails: new Set<string>() }
    entry.failures += 1
    if (row.email) entry.emails.add(row.email)
    if (row.created_at > entry.last_at) entry.last_at = row.created_at
    byIp.set(row.ip, entry)
  }
  const suspicious = [...byIp.values()].map((entry) => ({ ip: entry.ip, failures: entry.failures, last_at: entry.last_at, emails: [...entry.emails].slice(0, 5) }))
    .sort((a, b) => b.failures - a.failures).slice(0, 10)

  res.json({
    login_attempts: attempts.data ?? [],
    blocked_ips: blocked.data ?? [],
    banned_keywords: keywords.data ?? [],
    stats: {
      failed_admin_logins_24h: failedAdmin24h.count ?? 0,
      failed_app_logins_24h: failedApp24h.count ?? 0,
      blocked_ips: (blocked.data ?? []).length,
      banned_keywords: (keywords.data ?? []).length,
      suspicious_ips: suspicious,
    },
  })
})

securityRouter.post('/security/ips', allow('security:write'), async (req, res) => {
  const parsed = z.object({ ip: ipSchema, reason: z.string().trim().max(300).optional(), expires_hours: z.number().int().min(1).max(8760).optional() }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', parsed.error.issues[0]?.message ?? 'Enter a valid IP address.')
  const { ip, reason, expires_hours } = parsed.data
  const expiresAt = expires_hours ? new Date(Date.now() + expires_hours * 3_600_000).toISOString() : null
  check(await admin.from('blocked_ips').upsert({ ip, reason: reason ?? '', blocked_by: adminOf(req).id, expires_at: expiresAt }, { onConflict: 'ip' }))
  clearBlockedIpsCache()
  await logAdmin(req, 'block_ip', ip, { expires_at: expiresAt, reason })
  res.status(201).json({ ok: true })
})

securityRouter.delete('/security/ips/:ip', allow('security:write'), async (req, res) => {
  const ip = ipSchema.safeParse(req.params.ip)
  if (!ip.success) throw new ApiError(400, 'bad_request', 'Enter a valid IP address.')
  check(await admin.from('blocked_ips').delete().eq('ip', ip.data))
  clearBlockedIpsCache()
  await logAdmin(req, 'unblock_ip', ip.data)
  res.json({ ok: true })
})

securityRouter.post('/security/keywords', allow('security:write'), async (req, res) => {
  const parsed = z.object({ word: z.string().trim().toLowerCase().min(2).max(80), severity: z.enum(['low', 'medium', 'high']).default('medium') }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Enter a keyword between 2 and 80 characters.')
  const result = check(await admin.from('banned_keywords').upsert({ word: parsed.data.word, severity: parsed.data.severity, created_by: adminOf(req).id }, { onConflict: 'word', ignoreDuplicates: true }).select('id, word, severity, created_at').maybeSingle())
  await logAdmin(req, 'add_banned_keyword', parsed.data.word)
  res.status(201).json({ keyword: result.data ?? null })
})

securityRouter.delete('/security/keywords/:id', allow('security:write'), async (req, res) => {
  const id = uuid(req.params.id, 'keyword id')
  const removed = check(await admin.from('banned_keywords').delete().eq('id', id).select('word').maybeSingle())
  if (!removed.data) throw new ApiError(404, 'not_found', 'Keyword not found.')
  await logAdmin(req, 'remove_banned_keyword', removed.data.word)
  res.json({ ok: true })
})

/** Finds banned words in recent content and can hold the matches for review. */
securityRouter.post('/security/scan', allow('security:write'), async (req, res) => {
  const apply = req.body?.apply === true
  const keywordsResult = await admin.from('banned_keywords').select('word, severity')
  const keywords = (keywordsResult.data ?? []) as { word: string; severity: string }[]
  if (!keywords.length) return void res.json({ scanned: 0, matches: [], applied: 0 })

  const [posts, comments, stories] = await Promise.all([
    admin.from('posts').select('id, caption, user_id, moderation_status, created_at, profiles!posts_user_id_fkey(username)').order('created_at', { ascending: false }).limit(300),
    admin.from('comments').select('id, body, user_id, moderation_status, created_at, profiles!comments_user_id_fkey(username)').order('created_at', { ascending: false }).limit(300),
    admin.from('stories').select('id, caption, user_id, moderation_status, created_at, profiles!stories_user_id_fkey(username)').order('created_at', { ascending: false }).limit(200),
  ])
  const find = (text: string | null) => keywords.find((keyword) => keyword.word && (text ?? '').toLowerCase().includes(keyword.word.toLowerCase()))
  const matches: { type: 'post' | 'comment' | 'story'; id: string; user_id: string; text: string; keyword: string; severity: string; moderation_status: string; created_at: string; author?: string }[] = []
  const scan = (type: 'post' | 'comment' | 'story', rows: any[] | null, field: 'caption' | 'body') => {
    for (const row of rows ?? []) {
      const hit = find(row[field])
      if (hit) matches.push({ type, id: row.id, user_id: row.user_id, text: String(row[field] ?? '').slice(0, 200), keyword: hit.word, severity: hit.severity, moderation_status: row.moderation_status, created_at: row.created_at, author: row.profiles?.username })
    }
  }
  scan('post', posts.data as any[], 'caption')
  scan('comment', comments.data as any[], 'body')
  scan('story', stories.data as any[], 'caption')

  let applied = 0
  if (apply) {
    const tables: Record<string, 'posts' | 'comments' | 'stories'> = { post: 'posts', comment: 'comments', story: 'stories' }
    for (const match of matches) {
      if (match.moderation_status === 'removed') continue
      await admin.from(tables[match.type]).update({ moderation_status: 'review' }).eq('id', match.id)
      await admin.from('moderation_logs').insert({ user_id: match.user_id, event_type: 'keyword_scan', source_table: tables[match.type], source_id: match.id, decision: 'review', details: { keyword: match.keyword, severity: match.severity } })
      applied += 1
    }
    await logAdmin(req, 'security_scan', `${applied} items held for review`, { matches: matches.length, applied })
  }
  res.json({ scanned: (posts.data?.length ?? 0) + (comments.data?.length ?? 0) + (stories.data?.length ?? 0), matches, applied })
})

/* ---------- Ads & monetization ---------- */

securityRouter.get('/monetization', allow('monetization:read'), async (_req, res) => {
  const [campaigns, transactions, ledger] = await Promise.all([
    admin.from('ad_campaigns').select('*').order('created_at', { ascending: false }).limit(100),
    admin.from('wallet_transactions').select('*, profiles!wallet_transactions_user_id_fkey(id, username, full_name)').order('created_at', { ascending: false }).limit(100),
    admin.from('wallet_transactions').select('kind, amount_cents, status').limit(5000),
  ])
  const rows = (ledger.data ?? []) as { kind: string; amount_cents: number; status: string }[]
  const completed = rows.filter((row) => row.status === 'completed')
  const revenueCents = completed.filter((row) => row.amount_cents > 0).reduce((sum, row) => sum + row.amount_cents, 0)
  const payoutsCents = Math.abs(completed.filter((row) => row.kind === 'payout' && row.amount_cents < 0).reduce((sum, row) => sum + row.amount_cents, 0))
  const pendingCents = rows.filter((row) => row.status === 'pending').reduce((sum, row) => sum + Math.abs(row.amount_cents), 0)
  const now = Date.now()
  const list = (campaigns.data ?? []) as any[]
  res.json({
    campaigns: list,
    transactions: transactions.data ?? [],
    summary: {
      campaigns_total: list.length,
      campaigns_pending: list.filter((c) => c.status === 'pending').length,
      campaigns_active: list.filter((c) => c.status === 'approved' && (!c.starts_at || Date.parse(c.starts_at) <= now) && (!c.ends_at || Date.parse(c.ends_at) >= now)).length,
      budget_cents: list.reduce((sum, c) => sum + Number(c.budget_cents ?? 0), 0),
      spent_cents: list.reduce((sum, c) => sum + Number(c.spent_cents ?? 0), 0),
      revenue_cents: revenueCents,
      payouts_cents: payoutsCents,
      net_cents: revenueCents - payoutsCents,
      pending_cents: pendingCents,
      transactions: rows.length,
    },
  })
})

const campaignSchema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().max(2000).optional(),
  advertiser_name: z.string().trim().max(120).optional(),
  target_url: z.string().trim().url().refine((value) => /^https?:\/\//i.test(value), 'Use an http(s) link.'),
  image_url: z.string().trim().url().refine((value) => /^https?:\/\//i.test(value), 'Use an http(s) image link.').nullable().optional(),
  placement: z.enum(['feed', 'stories', 'sidebar', 'explore']).default('feed'),
  budget_cents: z.number().int().min(0).max(1_000_000_000).default(0),
  starts_at: z.string().datetime({ offset: true }).nullable().optional(),
  ends_at: z.string().datetime({ offset: true }).nullable().optional(),
})

securityRouter.post('/monetization/campaigns', allow('monetization:write'), async (req, res) => {
  const parsed = campaignSchema.safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', parsed.error.issues[0]?.message ?? 'Check the campaign details.')
  const input = parsed.data
  const result = check(await admin.from('ad_campaigns').insert({
    title: input.title, body: input.body ?? '', advertiser_name: input.advertiser_name ?? '', target_url: input.target_url,
    image_url: input.image_url ?? null, placement: input.placement, budget_cents: input.budget_cents,
    starts_at: input.starts_at ?? null, ends_at: input.ends_at ?? null, status: 'pending', created_by: adminOf(req).id,
  }).select().single())
  await logAdmin(req, 'create_ad_campaign', String(result.data.id), { title: input.title, placement: input.placement })
  res.status(201).json({ campaign: result.data })
})

securityRouter.patch('/monetization/campaigns/:id', allow('monetization:write'), async (req, res) => {
  const id = uuid(req.params.id, 'campaign id')
  const parsed = z.object({ status: z.enum(['approved', 'rejected', 'paused', 'ended']), note: z.string().trim().max(300).optional() }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Choose a valid campaign status.')
  const actor = adminOf(req)
  const patch: Record<string, unknown> = { status: parsed.data.status, updated_at: new Date().toISOString() }
  if (parsed.data.status === 'approved' || parsed.data.status === 'rejected') { patch.reviewed_by = actor.id; patch.reviewed_at = new Date().toISOString() }
  const result = check(await admin.from('ad_campaigns').update(patch).eq('id', id).select().maybeSingle())
  if (!result.data) throw new ApiError(404, 'not_found', 'Campaign not found.')
  await logAdmin(req, `ad_campaign_${parsed.data.status}`, id, { note: parsed.data.note })
  res.json({ campaign: result.data })
})

securityRouter.delete('/monetization/campaigns/:id', allow('monetization:write'), async (req, res) => {
  const id = uuid(req.params.id, 'campaign id')
  const result = check(await admin.from('ad_campaigns').delete().eq('id', id).select('id').maybeSingle())
  if (!result.data) throw new ApiError(404, 'not_found', 'Campaign not found.')
  await logAdmin(req, 'delete_ad_campaign', id)
  res.json({ ok: true })
})

securityRouter.post('/monetization/transactions', allow('monetization:write'), async (req, res) => {
  const parsed = z.object({
    user_id: z.string().uuid().optional(),
    username: z.string().trim().min(3).max(30).optional(),
    kind: z.enum(['subscription', 'coins', 'payout', 'refund', 'adjustment']),
    amount_cents: z.number().int().min(-100_000_000).max(100_000_000).refine((value) => value !== 0, 'Amount cannot be zero.'),
    currency: z.string().trim().length(3).toUpperCase().default('USD'),
    status: z.enum(['completed', 'pending', 'failed']).default('completed'),
    provider_ref: z.string().trim().max(120).optional(),
    note: z.string().trim().max(300).optional(),
  }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', parsed.error.issues[0]?.message ?? 'Check the transaction details.')
  const input = parsed.data
  let userId = input.user_id
  if (!userId) {
    if (!input.username) throw new ApiError(400, 'bad_request', 'Choose a user for this transaction.')
    const profile = check(await admin.from('profiles').select('id').eq('username', input.username).maybeSingle()).data
    if (!profile) throw new ApiError(404, 'not_found', 'No user has that username.')
    userId = profile.id
  } else {
    const exists = await admin.from('profiles').select('id').eq('id', userId).maybeSingle()
    if (!exists.data) throw new ApiError(404, 'not_found', 'User not found.')
  }
  const result = check(await admin.from('wallet_transactions').insert({
    user_id: userId, kind: input.kind, amount_cents: input.amount_cents, currency: input.currency, status: input.status,
    provider_ref: input.provider_ref ?? '', note: input.note ?? '', created_by: adminOf(req).id,
  }).select().single())
  await logAdmin(req, 'record_transaction', String(result.data.id), { user_id: userId, kind: input.kind, amount_cents: input.amount_cents })
  res.status(201).json({ transaction: result.data })
})
