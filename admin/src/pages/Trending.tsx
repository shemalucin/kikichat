import { useState } from 'react'
import { EyeOff, Pin, PinOff } from 'lucide-react'
import { api } from '../api'
import { Badge, Empty, formatDateTime, Loading, Notice, number, PageHeader, timeAgo, useLoad, useMutation } from '../ui'

type TrendingPost = {
  id: string; caption: string | null; media_type: string; media_url: string | null; thumbnail_url: string | null
  moderation_status: string; is_pinned: boolean; pinned_until: string | null; created_at: string
  profiles?: { id: string; username: string; full_name: string; avatar_url: string | null } | null
  views?: number; likes?: number; comments?: number; score?: number
}
type Data = { trending: TrendingPost[]; pinned: TrendingPost[]; hashtags: { tag: string; count: number }[] }

export function TrendingPage() {
  const { data, loading, error, reload } = useLoad(() => api<Data>('/api/admin/panel/trending'), [])
  const mutation = useMutation()
  const [days, setDays] = useState('7')

  const pin = async (post: TrendingPost) => {
    const value = days === 'forever' ? null : Number(days)
    const ok = await mutation.run(`pin-${post.id}`, () => api(`/api/admin/panel/trending/${post.id}/pin`, { method: 'POST', body: value ? { days: value } : {} }), 'Post pinned to the top of Trending.')
    if (ok) await reload()
  }
  const unpin = async (post: TrendingPost) => {
    const ok = await mutation.run(`unpin-${post.id}`, () => api(`/api/admin/panel/trending/${post.id}/unpin`, { method: 'POST' }), 'Post unpinned.')
    if (ok) await reload()
  }
  const remove = async (post: TrendingPost) => {
    if (!window.confirm('Remove this post from Trending by hiding it from public feeds?')) return
    const ok = await mutation.run(`hide-${post.id}`, () => api(`/api/admin/panel/content/post/${post.id}/moderation`, { method: 'PATCH', body: { status: 'removed' } }), 'Post removed from Trending and public feeds.')
    if (ok) await reload()
  }

  const thumb = (post: TrendingPost) => post.thumbnail_url || (post.media_type === 'image' ? post.media_url : null)

  return (
    <div className="page">
      <PageHeader title="Trending & Algorithm" subtitle="See the live Trending ranking, feature or pin important posts, and take inappropriate content out of Trending. Pinned posts receive a strong ranking boost until their pin expires." />
      {error && <Notice tone="bad">{error}</Notice>}
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}
      <div className="row">
        <label className="field" style={{ width: 180 }}><span>Pin duration</span>
          <select className="input" value={days} onChange={(event) => setDays(event.target.value)}>
            <option value="1">1 day</option><option value="3">3 days</option><option value="7">7 days</option><option value="30">30 days</option><option value="forever">Until unpinned</option>
          </select>
        </label>
      </div>

      <section className="card">
        <div className="card-head"><div><h2>Pinned posts</h2><p>Featured at the top of Trending right now.</p></div></div>
        {loading && !data ? <Loading /> : !data?.pinned.length ? <Empty title="No pinned posts" text="Pin a post from the Trending ranking below to feature it." /> : (
          <div className="card-body stack">
            {data.pinned.map((post) => (
              <div className="spread" key={post.id}>
                <div className="cell-main">
                  {thumb(post) ? <img className="thumb" src={thumb(post) ?? ''} alt="" /> : <span className="thumb" />}
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 13 }}>{post.caption || 'Untitled post'}</strong>
                    <div className="sub muted small">@{post.profiles?.username ?? 'unknown'} · pinned until {post.pinned_until ? formatDateTime(post.pinned_until) : 'manually unpinned'} · {post.moderation_status}</div>
                  </div>
                </div>
                <div className="inline-actions">
                  <button type="button" className="btn small" disabled={Boolean(mutation.busy)} onClick={() => void unpin(post)}><PinOff size={13} aria-hidden="true" /> Unpin</button>
                  <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void remove(post)}><EyeOff size={13} aria-hidden="true" /> Remove</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head"><div><h2>Trending ranking</h2><p>The current score of every eligible post: views, likes, comments and recent activity weighted by age, with pins on top.</p></div></div>
        {loading && !data ? <Loading /> : !data?.trending.length ? <Empty title="No trending posts yet" text="Posts with media and engagement will appear here." /> : (
          <div className="card-body flush table-wrap">
            <table>
              <thead><tr><th>#</th><th>Post</th><th>Author</th><th>Score</th><th>Views</th><th>Likes</th><th>Comments</th><th>Created</th><th /></tr></thead>
              <tbody>
                {data.trending.map((post, index) => (
                  <tr key={post.id}>
                    <td className="muted">{index + 1}</td>
                    <td><div className="cell-main">{thumb(post) ? <img className="thumb" src={thumb(post) ?? ''} alt="" /> : <span className="thumb" />}<div style={{ minWidth: 0 }}><span className="clamp-2" style={{ maxWidth: 300 }}>{post.caption || 'Untitled post'}</span><span className="sub">{post.media_type}{post.is_pinned && post.pinned_until && post.pinned_until > new Date().toISOString() ? ' · pinned' : ''}{post.moderation_status !== 'approved' ? ` · ${post.moderation_status}` : ''}</span></div></div></td>
                    <td className="nowrap">@{post.profiles?.username ?? 'unknown'}</td>
                    <td><Badge tone="accent">{number(Math.round(post.score ?? 0))}</Badge></td>
                    <td>{number(post.views)}</td><td>{number(post.likes)}</td><td>{number(post.comments)}</td>
                    <td className="nowrap muted">{timeAgo(post.created_at)}</td>
                    <td className="right nowrap">
                      <span className="inline-actions" style={{ justifyContent: 'flex-end' }}>
                        <button type="button" className="btn small" disabled={Boolean(mutation.busy)} onClick={() => void pin(post)}><Pin size={13} aria-hidden="true" /> Pin</button>
                        <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void remove(post)} aria-label="Remove from trending"><EyeOff size={13} aria-hidden="true" /></button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head"><div><h2>Trending hashtags</h2><p>Most used hashtags in the latest 1,000 posts.</p></div></div>
        <div className="card-body">
          {data?.hashtags.length ? <div className="inline-actions">{data.hashtags.map((tag) => <span className="badge badge-neutral" key={tag.tag}>{tag.tag} <strong style={{ marginLeft: 4 }}>{tag.count}</strong></span>)}</div> : <p className="muted small">No hashtags in recent posts.</p>}
        </div>
      </section>
    </div>
  )
}
