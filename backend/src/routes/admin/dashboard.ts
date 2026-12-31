import { Router } from 'express'
import { admin } from '../../lib/supabase.js'
import { allow } from './common.js'

export const dashboardRouter = Router()

type CountQuery = {
  gte: (column: string, value: string) => CountQuery
  gt: (column: string, value: string) => CountQuery
  eq: (column: string, value: string | boolean) => CountQuery
  in: (column: string, values: string[]) => CountQuery
}

async function headCount(table: string, filter?: (query: CountQuery) => CountQuery) {
  let query = admin.from(table).select('*', { count: 'exact', head: true }) as unknown as CountQuery
  if (filter) query = filter(query)
  const { count, error } = await (query as unknown as Promise<{ count: number | null; error: { message: string } | null }>)
  if (error) {
    console.error(`Dashboard count failed (${table}):`, error.message)
    return 0
  }
  return count ?? 0
}

function emptyGrowth(days = 14) {
  const list = Array.from({ length: days }, (_, i) => new Date(Date.now() - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10))
  const series = list.map((day) => ({ day, count: 0 }))
  return { days: list, signups: series, posts: series, stories: series, comments: series }
}

dashboardRouter.get('/', allow('dashboard:read'), async (_req, res) => {
  const now = Date.now()
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const onlineSince = new Date(now - 5 * 60_000).toISOString()
  const weekAgo = new Date(now - 7 * 86_400_000).toISOString()
  const dayAgo = new Date(now - 86_400_000).toISOString()

  const [
    totalUsers, newUsersToday, onlineUsers, activeUsers7d,
    totalPosts, totalVideos, totalComments, totalStories, totalMessages, activeStories,
    pendingReports, pendingTickets, pendingVerifications, pendingRequests, pendingModeration,
    admins, verifiedBadges, premiumBadges, suspended, banned, shadowBanned, pinnedPosts,
  ] = await Promise.all([
    headCount('profiles'),
    headCount('profiles', (q) => q.gte('created_at', today.toISOString())),
    headCount('profiles', (q) => q.gte('last_seen_at', onlineSince)),
    headCount('profiles', (q) => q.gte('last_seen_at', weekAgo)),
    headCount('posts'),
    headCount('posts', (q) => q.eq('media_type', 'video')),
    headCount('comments'),
    headCount('stories'),
    headCount('messages', (q) => q.gte('created_at', dayAgo)),
    headCount('stories', (q) => q.gt('expires_at', new Date().toISOString())),
    headCount('content_reports', (q) => q.eq('status', 'pending')),
    headCount('help_support_tickets', (q) => q.in('status', ['open', 'in_progress'])),
    headCount('verification_requests', (q) => q.eq('status', 'pending')),
    headCount('ai_action_requests', (q) => q.eq('status', 'pending')),
    headCount('moderation_queue', (q) => q.in('status', ['pending', 'failed'])),
    headCount('admin_users'),
    headCount('verified_badges', (q) => q.eq('kind', 'verified')),
    headCount('verified_badges', (q) => q.eq('kind', 'premium')),
    headCount('profiles', (q) => q.in('account_status', ['suspended', 'suspended_review'])),
    headCount('profiles', (q) => q.eq('account_status', 'banned_forever')),
    headCount('profiles', (q) => q.eq('shadow_banned', true)),
    headCount('posts', (q) => q.eq('is_pinned', true)),
  ])

  const growthResult = await admin.rpc('admin_growth_series', { p_days: 14 })
  if (growthResult.error) console.error('Growth series failed:', growthResult.error.message)
  const growth = growthResult.error ? emptyGrowth() : growthResult.data

  const [recentUsers, recentPosts, recentReports] = await Promise.all([
    admin.from('profiles').select('id, username, full_name, avatar_url, created_at, account_status').order('created_at', { ascending: false }).limit(6),
    admin.from('posts').select('id, caption, media_type, media_url, thumbnail_url, moderation_status, created_at, profiles!posts_user_id_fkey(username, full_name, avatar_url)').order('created_at', { ascending: false }).limit(6),
    admin.from('content_reports').select('id, target_type, target_id, reason, status, created_at').order('created_at', { ascending: false }).limit(5),
  ])

  res.json({
    stats: {
      total_users: totalUsers, new_users_today: newUsersToday, online_users: onlineUsers, active_users_7d: activeUsers7d,
      total_posts: totalPosts, total_videos: totalVideos, total_comments: totalComments, total_stories: totalStories,
      active_stories: activeStories, messages_24h: totalMessages,
      pending_reports: pendingReports, pending_tickets: pendingTickets, pending_verifications: pendingVerifications,
      pending_ai_requests: pendingRequests, pending_moderation: pendingModeration,
      admins, verified_badges: verifiedBadges, premium_badges: premiumBadges,
      suspended_users: suspended, banned_users: banned, shadow_banned_users: shadowBanned, pinned_posts: pinnedPosts,
    },
    growth: growth ?? emptyGrowth(),
    recent: {
      users: recentUsers.data ?? [],
      posts: recentPosts.data ?? [],
      reports: recentReports.data ?? [],
    },
    checked_at: new Date().toISOString(),
  })
})
