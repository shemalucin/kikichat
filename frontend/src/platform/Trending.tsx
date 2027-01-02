import { useEffect, useState } from 'react'
import { Flame } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchTrending, nameOf, onChange, type TrendingPost } from './data'
import { href } from './route'
import { Thumb } from './ui'
import { VerifiedName } from './VerifiedBadge'

/** Re-ranks when anything changes (Realtime), when this tab regains focus, and once a minute. */
export function useTrending(limit: number, videosOnly: boolean) {
  const [state, setState] = useState<{ posts: TrendingPost[]; loading: boolean; failed: boolean }>({ posts: [], loading: true, failed: false })

  useEffect(() => {
    let live = true
    let request = 0
    let timer = 0
    const load = async () => {
      const current = ++request
      try {
        const posts = await fetchTrending(limit, videosOnly)
        if (live && current === request) setState({ posts, loading: false, failed: false })
      } catch {
        if (live && current === request) setState((old) => ({ ...old, loading: false, failed: true }))
      }
    }
    const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(load, 500) }
    load()
    const channel = supabase.channel(`trending-${crypto.randomUUID()}`)
    for (const table of ['posts', 'likes', 'comments', 'replies']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, soon)
    }
    channel.subscribe()
    const interval = window.setInterval(() => { if (!document.hidden) load() }, 60_000)
    window.addEventListener('focus', soon)
    const stop = onChange(soon)
    return () => {
      live = false
      stop()
      window.clearTimeout(timer)
      window.clearInterval(interval)
      window.removeEventListener('focus', soon)
      supabase.removeChannel(channel)
    }
  }, [limit, videosOnly])

  return state
}

export function TrendingPanel() {
  const [videosOnly, setVideosOnly] = useState(false)
  const { posts, loading, failed } = useTrending(6, videosOnly)
  return (
    <section className="rail-card trending">
      <div className="rail-title">
        <strong>Trending Now <Flame size={16} /></strong>
        <div className="segmented">
          <button className={videosOnly ? '' : 'active'} aria-pressed={!videosOnly} onClick={() => setVideosOnly(false)}>All</button>
          <button className={videosOnly ? 'active' : ''} aria-pressed={videosOnly} onClick={() => setVideosOnly(true)}>Videos</button>
        </div>
      </div>
      <div className="trend-list">
        {posts.map((post) => (
          <a className="trend-item" key={post.id} href={href('p', post.id)}>
            <Thumb post={post} />
            <span>
              <strong>{post.caption || `${post.media_type === 'image' ? 'Photo' : post.media_type === 'video' ? 'Video' : 'Link'} from ${nameOf(post.profiles)}`}</strong>
              <small><VerifiedName userId={post.user_id}>@{post.profiles?.username}</VerifiedName></small>
              <small>
                {post.likes.length} {post.likes.length === 1 ? 'like' : 'likes'}, {post.comments.length + post.replies.length} comments
              </small>
            </span>
          </a>
        ))}
      </div>
      {loading ? <p className="muted">Loading…</p>
        : failed ? <p className="muted">Could not load trending posts. Retrying shortly.</p>
        : posts.length === 0 && <p className="muted">{videosOnly ? 'Uploaded videos will appear here.' : 'Popular posts will appear here.'}</p>}
    </section>
  )
}
