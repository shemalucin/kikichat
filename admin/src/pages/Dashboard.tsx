import { useEffect, useState } from 'react'
import { Activity, AlertTriangle, BadgeCheck, CalendarClock, Clapperboard, Eye, Flag, Images, LifeBuoy, MessageCircle, RefreshCw, ShieldAlert, ShieldCheck, Sparkles, UserCheck, UserPlus, Users, Video } from 'lucide-react'
import { api } from '../api'
import { BarChart, formatDateTime, Loading, Notice, number, PageHeader, StatCard, timeAgo, useLoad, useMutation } from '../ui'

type Series = { day: string; count: number }[]
type DashboardData = {
  stats: Record<string, number>
  growth: { days: string[]; signups: Series; posts: Series; stories: Series; comments: Series }
  recent: {
    users: { id: string; username: string; full_name: string; avatar_url: string | null; created_at: string; account_status: string }[]
    posts: { id: string; caption: string; media_type: string; thumbnail_url: string | null; media_url: string | null; moderation_status: string; created_at: string; profiles?: { username: string; full_name: string; avatar_url: string | null } | null }[]
    reports: { id: string; target_type: string; reason: string; status: string; created_at: string }[]
  }
  checked_at: string
}

const SERIES_TABS = [['signups', 'New users'], ['posts', 'Posts'], ['stories', 'Stories'], ['comments', 'Comments']] as const

export function DashboardPage() {
  const { data, loading, error, reload } = useLoad(() => api<DashboardData>('/api/admin/panel/dashboard'), [])
  const [series, setSeries] = useState<typeof SERIES_TABS[number][0]>('signups')
  const { busy, run } = useMutation()

  // Keep the overview live while the panel is open.
  useEffect(() => {
    const timer = window.setInterval(() => { void reload() }, 30_000)
    return () => window.clearInterval(timer)
  }, [reload])

  const stats = data?.stats ?? {}
  const growth = data?.growth
  const points = growth ? growth[series] : []

  return (
    <div className="page">
      <PageHeader title="Dashboard" subtitle="A live view of the KikiChat platform: people, content, moderation queues and growth.">
        <button type="button" className="btn" onClick={() => void run('refresh', reload)} disabled={busy === 'refresh'}>
          <RefreshCw size={15} aria-hidden="true" /> {busy === 'refresh' ? 'Refreshing…' : 'Refresh'}
        </button>
      </PageHeader>
      {error && <Notice tone="bad">{error}</Notice>}
      {loading && !data ? <Loading label="Loading platform overview…" /> : data && (
        <>
          <section aria-label="People">
            <h2 className="section-title">People</h2>
            <div className="stat-grid" style={{ marginTop: 10 }}>
              <StatCard label="Registered users" value={number(stats.total_users)} icon={<Users size={14} />} hint={`${number(stats.admins)} administrators`} />
              <StatCard label="New today" value={number(stats.new_users_today)} icon={<UserPlus size={14} />} hint="Accounts created since midnight UTC" />
              <StatCard label="Online now" value={number(stats.online_users)} icon={<Activity size={14} />} hint="Seen in the last 5 minutes" tone="good" />
              <StatCard label="Active (7 days)" value={number(stats.active_users_7d)} icon={<UserCheck size={14} />} hint="Signed-in activity this week" />
            </div>
          </section>

          <section aria-label="Content">
            <h2 className="section-title">Content</h2>
            <div className="stat-grid" style={{ marginTop: 10 }}>
              <StatCard label="Posts" value={number(stats.total_posts)} icon={<Images size={14} />} hint={`${number(stats.pinned_posts)} pinned`} />
              <StatCard label="Videos" value={number(stats.total_videos)} icon={<Video size={14} />} hint="Video posts on the platform" />
              <StatCard label="Stories" value={number(stats.total_stories)} icon={<Clapperboard size={14} />} hint={`${number(stats.active_stories)} active right now`} />
              <StatCard label="Comments" value={number(stats.total_comments)} icon={<MessageCircle size={14} />} hint={`${number(stats.messages_24h)} chat messages in 24h`} />
            </div>
          </section>

          <section aria-label="Queues and safety">
            <h2 className="section-title">Queues &amp; safety</h2>
            <div className="stat-grid" style={{ marginTop: 10 }}>
              <StatCard label="Pending reports" value={number(stats.pending_reports)} icon={<Flag size={14} />} tone={stats.pending_reports ? 'warn' : 'default'} hint="Waiting for a decision" />
              <StatCard label="Pending verification" value={number(stats.pending_verifications)} icon={<BadgeCheck size={14} />} tone={stats.pending_verifications ? 'accent' : 'default'} hint={`${number(stats.verified_badges)} verified · ${number(stats.premium_badges)} premium`} />
              <StatCard label="Support tickets" value={number(stats.pending_tickets)} icon={<LifeBuoy size={14} />} tone={stats.pending_tickets ? 'warn' : 'default'} hint="Open or in progress" />
              <StatCard label="Moderation backlog" value={number(stats.pending_moderation)} icon={<ShieldAlert size={14} />} tone={stats.pending_moderation ? 'bad' : 'default'} hint={`${number(stats.pending_ai_requests)} AI requests awaiting approval`} />
            </div>
          </section>

          <section aria-label="Account actions">
            <h2 className="section-title">Account actions</h2>
            <div className="stat-grid" style={{ marginTop: 10 }}>
              <StatCard label="Suspended" value={number(stats.suspended_users)} icon={<AlertTriangle size={14} />} hint="Temporary restrictions" />
              <StatCard label="Banned" value={number(stats.banned_users)} icon={<ShieldCheck size={14} />} hint="Permanent bans" />
              <StatCard label="Shadowbanned" value={number(stats.shadow_banned_users)} icon={<Eye size={14} />} hint="Content held quietly for review" />
              <StatCard label="Pinned posts" value={number(stats.pinned_posts)} icon={<Sparkles size={14} />} hint="Featured in Trending" />
            </div>
          </section>

          <div className="split">
            <section className="card">
              <div className="card-head">
                <div><h2>Platform growth</h2><p>Daily activity over the last {growth?.days.length ?? 14} days</p></div>
                <div className="tabs" role="tablist" aria-label="Growth metric">
                  {SERIES_TABS.map(([key, label]) => (
                    <button key={key} type="button" role="tab" aria-selected={series === key} className={`tab ${series === key ? 'active' : ''}`} onClick={() => setSeries(key)}>{label}</button>
                  ))}
                </div>
              </div>
              <div className="card-body">
                {points.length ? <BarChart points={points} label={SERIES_TABS.find(([key]) => key === series)?.[1] ?? 'Activity'} /> : <p className="muted">No growth data yet.</p>}
              </div>
            </section>

            <section className="card">
              <div className="card-head"><div><h2>Latest signups</h2><p>Newest KikiChat accounts</p></div></div>
              <div className="card-body stack">
                {data.recent.users.length ? data.recent.users.map((user) => (
                  <div className="row" key={user.id}>
                    {user.avatar_url ? <img className="avatar" src={user.avatar_url} alt="" /> : <span className="avatar avatar-fallback">{(user.full_name || user.username || '?').slice(0, 1).toUpperCase()}</span>}
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: 13 }}>{user.full_name || user.username}</strong>
                      <div className="sub muted small">@{user.username} · {timeAgo(user.created_at)}</div>
                    </div>
                    <span className="pill" style={{ marginLeft: 'auto' }}>{user.account_status.replace('_', ' ')}</span>
                  </div>
                )) : <p className="muted">No accounts yet.</p>}
              </div>
            </section>
          </div>

          <div className="split">
            <section className="card">
              <div className="card-head"><div><h2>Latest posts</h2><p>Newest content across the platform</p></div></div>
              <div className="card-body flush table-wrap">
                {data.recent.posts.length ? (
                  <table>
                    <thead><tr><th>Post</th><th>Author</th><th>Status</th><th>When</th></tr></thead>
                    <tbody>
                      {data.recent.posts.map((post) => (
                        <tr key={post.id}>
                          <td><div className="cell-main">
                            {post.thumbnail_url || post.media_url ? <img className="thumb" src={post.thumbnail_url ?? post.media_url ?? ''} alt="" /> : <span className="thumb" />}
                            <span className="truncate">{post.caption || `Untitled ${post.media_type}`}</span>
                          </div></td>
                          <td className="nowrap">@{post.profiles?.username ?? 'unknown'}</td>
                          <td><span className={`badge ${post.moderation_status === 'approved' ? 'badge-good' : post.moderation_status === 'removed' ? 'badge-bad' : 'badge-warn'}`}>{post.moderation_status}</span></td>
                          <td className="nowrap muted">{timeAgo(post.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : <p className="state">No posts yet.</p>}
              </div>
            </section>

            <section className="card">
              <div className="card-head"><div><h2>Recent reports</h2><p>Newest flags raised by the community</p></div></div>
              <div className="card-body stack">
                {data.recent.reports.length ? data.recent.reports.map((report) => (
                  <div className="spread" key={report.id}>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="badge badge-neutral">{report.target_type}</span>
                      <strong style={{ fontSize: 13, textTransform: 'capitalize' }}>{report.reason}</strong>
                    </div>
                    <span className="muted small">{report.status} · {timeAgo(report.created_at)}</span>
                  </div>
                )) : <p className="muted">No reports have been submitted.</p>}
              </div>
            </section>
          </div>

          <p className="muted small row"><CalendarClock size={13} aria-hidden="true" /> Last updated {formatDateTime(data.checked_at)} · counts come straight from Supabase.</p>
        </>
      )}
    </div>
  )
}
