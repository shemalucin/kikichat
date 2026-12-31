import { Router } from 'express'
import { z } from 'zod'
import { ApiError } from '../../lib/errors.js'
import { admin } from '../../lib/supabase.js'
import { allow, check, escapeLike, logAdmin, notifyUser, paging, uuid } from './common.js'

export const contentRouter = Router()

const STATUSES = ['pending', 'approved', 'removed', 'review'] as const
type ContentType = 'post' | 'comment' | 'story'
const TABLES: Record<ContentType, 'posts' | 'comments' | 'stories'> = { post: 'posts', comment: 'comments', story: 'stories' }
const parseType = (value: unknown): ContentType => (value === 'comment' || value === 'story' ? value : 'post')

export async function writeModerationLog(entry: { user_id?: string | null; event_type: string; source_table: string; source_id: string; decision: string; details?: Record<string, unknown> }) {
  await admin.from('moderation_logs').insert({
    user_id: entry.user_id ?? null, event_type: entry.event_type, source_table: entry.source_table,
    source_id: entry.source_id, decision: entry.decision, details: entry.details ?? {},
  }).then(({ error }) => { if (error) console.error('Moderation log failed:', error.message) }, () => {})
}

contentRouter.get('/content', allow('moderation:read'), async (req, res) => {
  const type = parseType(req.query.type)
  const status = typeof req.query.status === 'string' ? req.query.status : 'all'
  const search = typeof req.query.query === 'string' ? escapeLike(req.query.query.trim()) : ''
  const { page, limit, from, to } = paging(req)
  let items: Record<string, unknown>[] = []
  let total = 0

  if (type === 'post') {
    let query = admin.from('posts').select(
      'id, user_id, caption, media_type, media_url, thumbnail_url, external_url, moderation_status, shadow_hidden, is_pinned, pinned_until, created_at, profiles!posts_user_id_fkey(id, username, full_name, avatar_url), likes(count), comments(count)',
      { count: 'exact' },
    )
    if ((STATUSES as readonly string[]).includes(status)) query = query.eq('moderation_status', status)
    if (search) query = query.ilike('caption', `%${search}%`)
    const result = check(await query.order('created_at', { ascending: false }).range(from, to))
    total = result.count ?? 0
    items = (result.data ?? []).map((row: any) => ({
      id: row.id, type: 'post', author_id: row.user_id, text: row.caption, media_type: row.media_type,
      media_url: row.media_url, thumbnail_url: row.thumbnail_url, external_url: row.external_url,
      moderation_status: row.moderation_status, flags: { shadow_hidden: row.shadow_hidden, is_pinned: row.is_pinned, pinned_until: row.pinned_until },
      created_at: row.created_at, author: row.profiles,
      metrics: { likes: Number(row.likes?.[0]?.count ?? 0), comments: Number(row.comments?.[0]?.count ?? 0) },
    }))
  } else if (type === 'comment') {
    let query = admin.from('comments').select(
      'id, post_id, user_id, body, moderation_status, created_at, profiles!comments_user_id_fkey(id, username, full_name, avatar_url)',
      { count: 'exact' },
    )
    if ((STATUSES as readonly string[]).includes(status)) query = query.eq('moderation_status', status)
    if (search) query = query.ilike('body', `%${search}%`)
    const result = check(await query.order('created_at', { ascending: false }).range(from, to))
    total = result.count ?? 0
    items = (result.data ?? []).map((row: any) => ({
      id: row.id, type: 'comment', author_id: row.user_id, text: row.body, post_id: row.post_id,
      moderation_status: row.moderation_status, flags: {}, created_at: row.created_at, author: row.profiles,
    }))
  } else {
    let query = admin.from('stories').select(
      'id, user_id, caption, media_type, media_url, moderation_status, shadow_hidden, expires_at, created_at, profiles!stories_user_id_fkey(id, username, full_name, avatar_url)',
      { count: 'exact' },
    )
    if ((STATUSES as readonly string[]).includes(status)) query = query.eq('moderation_status', status)
    if (search) query = query.ilike('caption', `%${search}%`)
    const result = check(await query.order('created_at', { ascending: false }).range(from, to))
    total = result.count ?? 0
    items = (result.data ?? []).map((row: any) => ({
      id: row.id, type: 'story', author_id: row.user_id, text: row.caption, media_type: row.media_type,
      media_url: row.media_url, moderation_status: row.moderation_status,
      flags: { shadow_hidden: row.shadow_hidden, expired: row.expires_at ? row.expires_at <= new Date().toISOString() : false },
      created_at: row.created_at, expires_at: row.expires_at, author: row.profiles,
    }))
  }

  res.json({ items, total, page, limit, type, status })
})

contentRouter.patch('/content/:type/:id/moderation', allow('moderation:write'), async (req, res) => {
  const type = parseType(req.params.type)
  const id = uuid(req.params.id, 'content id')
  const status = z.enum(STATUSES).safeParse(req.body?.status)
  if (!status.success) throw new ApiError(400, 'bad_request', 'Choose a valid moderation status.')
  const table = TABLES[type]
  const row = check(await admin.from(table).select('id, user_id').eq('id', id).maybeSingle()).data
  if (!row) throw new ApiError(404, 'not_found', 'That content no longer exists.')
  check(await admin.from(table).update({ moderation_status: status.data }).eq('id', id))
  await writeModerationLog({ user_id: row.user_id, event_type: 'admin_moderation', source_table: table, source_id: id, decision: status.data, details: { by: (req as any).admin?.id } })
  await logAdmin(req, `moderate_${type}_${status.data}`, id)
  if (status.data === 'removed') {
    await notifyUser(row.user_id, { title: 'Your content was removed', body: 'A moderator removed one of your items for breaking the KikiChat community rules.', priority: 'high', target_url: '#/notifications' })
  }
  res.json({ ok: true, moderation_status: status.data })
})

contentRouter.delete('/content/:type/:id', allow('moderation:write'), async (req, res) => {
  const type = parseType(req.params.type)
  const id = uuid(req.params.id, 'content id')
  const table = TABLES[type]
  const row = check(await admin.from(table).select('id, user_id, media_url').eq('id', id).maybeSingle()).data
  if (!row) throw new ApiError(404, 'not_found', 'That content no longer exists.')
  check(await admin.from(table).delete().eq('id', id))
  if (type === 'story' && row.media_url && !/^https?:\/\//i.test(row.media_url)) {
    const removed = await admin.storage.from('stories-media').remove([row.media_url])
    if (removed.error) console.error('Story media cleanup failed:', removed.error.message)
  }
  await writeModerationLog({ user_id: row.user_id, event_type: 'admin_delete', source_table: table, source_id: id, decision: 'deleted' })
  await logAdmin(req, `delete_${type}`, id)
  res.json({ ok: true })
})

contentRouter.get('/trending', allow('trending:read'), async (_req, res) => {
  const ranked = await admin.rpc('trending_posts', { p_limit: 50, p_videos_only: false })
  if (ranked.error) throw new ApiError(503, 'database_error', 'Trending needs the latest database migration. Apply it and retry.')
  const rows = (ranked.data ?? []) as { post_id: string; views: number; likes: number; comments: number; score: number }[]
  const ids = rows.map((row) => row.post_id)
  const select = 'id, caption, media_type, media_url, thumbnail_url, moderation_status, is_pinned, pinned_until, created_at, user_id, profiles!posts_user_id_fkey(id, username, full_name, avatar_url)'
  const [postsResult, pinnedResult, captionResult] = await Promise.all([
    ids.length ? admin.from('posts').select(select).in('id', ids) : Promise.resolve({ data: [] }),
    admin.from('posts').select(select).eq('is_pinned', true).order('created_at', { ascending: false }).limit(50),
    admin.from('posts').select('caption, created_at').order('created_at', { ascending: false }).limit(1000),
  ])
  const byId = new Map(((postsResult.data ?? []) as any[]).map((post) => [post.id, post]))
  const trending = rows.flatMap((row) => {
    const post = byId.get(row.post_id)
    return post ? [{ ...post, views: Number(row.views), likes: Number(row.likes), comments: Number(row.comments), score: Number(row.score) }] : []
  })
  const tags = new Map<string, number>()
  for (const row of (captionResult.data ?? []) as { caption: string | null }[]) {
    for (const match of (row.caption ?? '').matchAll(/#[\p{L}\p{N}_]{2,40}/gu)) {
      const tag = match[0].toLowerCase()
      tags.set(tag, (tags.get(tag) ?? 0) + 1)
    }
  }
  const hashtags = [...tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([tag, count]) => ({ tag, count }))
  res.json({ trending, pinned: pinnedResult.data ?? [], hashtags })
})

contentRouter.post('/trending/:id/pin', allow('trending:write'), async (req, res) => {
  const id = uuid(req.params.id, 'post id')
  const parsed = z.object({ days: z.number().int().min(1).max(365).optional(), until: z.string().datetime({ offset: true }).nullable().optional() }).safeParse(req.body ?? {})
  if (!parsed.success) throw new ApiError(400, 'bad_request', 'Enter a valid pin duration.')
  let pinnedUntil: string | null = null
  if (parsed.data.days) pinnedUntil = new Date(Date.now() + parsed.data.days * 86_400_000).toISOString()
  else if (parsed.data.until) {
    if (new Date(parsed.data.until).getTime() <= Date.now()) throw new ApiError(400, 'bad_request', 'Choose a pin end time in the future.')
    pinnedUntil = parsed.data.until
  }
  const post = check(await admin.from('posts').select('id, moderation_status').eq('id', id).maybeSingle()).data
  if (!post) throw new ApiError(404, 'not_found', 'Post not found.')
  if (post.moderation_status === 'removed') throw new ApiError(409, 'conflict', 'Restore this post before pinning it.')
  check(await admin.from('posts').update({ is_pinned: true, pinned_until: pinnedUntil }).eq('id', id))
  await logAdmin(req, 'pin_post', id, { pinned_until: pinnedUntil })
  res.json({ ok: true })
})

contentRouter.post('/trending/:id/unpin', allow('trending:write'), async (req, res) => {
  const id = uuid(req.params.id, 'post id')
  const post = check(await admin.from('posts').select('id').eq('id', id).maybeSingle()).data
  if (!post) throw new ApiError(404, 'not_found', 'Post not found.')
  check(await admin.from('posts').update({ is_pinned: false, pinned_until: null }).eq('id', id))
  await logAdmin(req, 'unpin_post', id)
  res.json({ ok: true })
})
