import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Image as ImageIcon, Play } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { avatarOf, mediaOf, nameOf, notifyChange, POST_FIELDS, type Post, type Profile } from './data'
import { href } from './route'

type PreviewStats = { posts: number; followers: number; following: number }

export function ProfileHoverCard({ me, profile, children }: { me: string; profile: Profile; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [posts, setPosts] = useState<Post[]>([])
  const [stats, setStats] = useState<PreviewStats>({ posts: 0, followers: 0, following: 0 })
  const [following, setFollowing] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [messageAllowed, setMessageAllowed] = useState(false)
  const [position, setPosition] = useState({ left: 0, top: 0 })
  const timer = useRef<ReturnType<typeof window.setTimeout> | null>(null)
  const closeTimer = useRef<ReturnType<typeof window.setTimeout> | null>(null)
  const loaded = useRef(false)

  const clearTimers = () => {
    if (timer.current) window.clearTimeout(timer.current)
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
  }
  const load = useCallback(async () => {
    if (loaded.current || profile.id === me) return
    loaded.current = true
    const [postResult, followers, followingCount, relationship] = await Promise.all([
      supabase.from('posts').select(POST_FIELDS, { count: 'exact' }).eq('user_id', profile.id).order('created_at', { ascending: false }).limit(3),
      supabase.from('follows').select('follower_id', { count: 'exact', head: true }).eq('following_id', profile.id),
      supabase.from('follows').select('following_id', { count: 'exact', head: true }).eq('follower_id', profile.id),
      supabase.from('follows').select('follower_id,following_id').or(`and(follower_id.eq.${me},following_id.eq.${profile.id}),and(follower_id.eq.${profile.id},following_id.eq.${me})`),
    ])
    setPosts((postResult.data ?? []) as Post[])
    setStats({ posts: postResult.count ?? 0, followers: followers.count ?? 0, following: followingCount.count ?? 0 })
    const rows = relationship.data ?? []
    const isFollowing = rows.some(row => row.follower_id === me && row.following_id === profile.id)
    setFollowing(isFollowing)
    const canMessage = await supabase.rpc('can_message', { a: me, b: profile.id })
    setMessageAllowed(canMessage.error ? isFollowing && rows.some(row => row.follower_id === profile.id && row.following_id === me) : canMessage.data === true)
  }, [me, profile.id])

  useEffect(() => () => clearTimers(), [])
  if (profile.id === me) return <>{children}</>

  const enter = (event?: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>) => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    const host = event?.currentTarget?.closest('.profile-hover-anchor') as HTMLElement | null
    const rect = host?.getBoundingClientRect()
    if (rect) setPosition({ left: Math.max(12, Math.min(rect.left, window.innerWidth - 332)), top: Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - 360)) })
    if (!open && !loaded.current) timer.current = window.setTimeout(() => { setOpen(true); void load() }, 420)
    else { if (timer.current) window.clearTimeout(timer.current); setOpen(true) }
  }
  const leave = () => {
    if (timer.current) window.clearTimeout(timer.current)
    closeTimer.current = window.setTimeout(() => setOpen(false), 190)
  }

  const toggleFollow = async () => {
    if (following === null || busy) return
    const wasFollowing = following
    setFollowing(!wasFollowing)
    setBusy(true)
    const result = wasFollowing
      ? await supabase.from('follows').delete().eq('follower_id', me).eq('following_id', profile.id)
      : await supabase.from('follows').insert({ follower_id: me, following_id: profile.id }).select('follower_id').maybeSingle()
    setBusy(false)
    if (result.error || (!wasFollowing && !result.data)) { setFollowing(wasFollowing); return }
    notifyChange()
    if (!wasFollowing) {
      const allowed = await supabase.rpc('can_message', { a: me, b: profile.id })
      setMessageAllowed(allowed.data === true)
    } else setMessageAllowed(false)
  }

  return (
    <span className="profile-hover-anchor" onMouseEnter={enter} onMouseLeave={leave} onFocus={enter} onBlur={leave}>
      {children}
      {open && createPortal(
        <div className="profile-hover-card" style={{ left: position.left, top: position.top }} role="dialog" aria-label={`${profile.username} profile preview`} onMouseEnter={enter} onMouseLeave={leave}>
          <a className="profile-hover-head" href={href('u', profile.username)} onClick={() => setOpen(false)}>
            <img src={avatarOf(profile)} alt="" />
            <span><strong>@{profile.username}</strong><small>{nameOf(profile)}</small></span>
          </a>
          <div className="profile-hover-stats">
            <div><strong>{stats.posts.toLocaleString()}</strong><small>Posts</small></div>
            <div><strong>{stats.followers.toLocaleString()}</strong><small>Followers</small></div>
            <div><strong>{stats.following.toLocaleString()}</strong><small>Following</small></div>
          </div>
          <div className="profile-hover-recent">
            {posts.map(post => {
              const media = mediaOf(post)
              return <a key={post.id} href={href('p', post.id)} aria-label={post.caption || 'Open recent post'} onClick={() => setOpen(false)}>
                {media.kind === 'image' ? <img src={media.src} alt="" loading="lazy"/>
                   : media.kind === 'video' && media.poster ? <><img src={media.poster} alt="" loading="lazy"/><Play size={13}/></>
                  : media.kind === 'video' ? <span className="profile-hover-empty"><Play size={18}/></span>
                  : media.kind === 'embed' && media.poster ? <><img src={media.poster} alt="" loading="lazy"/><Play size={13}/></>
                  : <span className="profile-hover-empty"><ImageIcon size={18}/></span>}
              </a>
            })}
            {Array.from({ length: Math.max(0, 3 - posts.length) }, (_, index) => <span className="profile-hover-empty" key={`empty-${index}`}><ImageIcon size={18}/></span>)}
          </div>
          {following
            ? messageAllowed
              ? <button type="button" className="profile-hover-action message" onClick={() => { window.location.hash = `#/chat/${encodeURIComponent(profile.id)}`; setOpen(false) }}>Message</button>
              : <button type="button" className="profile-hover-action following" disabled={busy} onClick={() => void toggleFollow()}>Following</button>
            : <button type="button" className="profile-hover-action" disabled={busy || following === null} onClick={() => void toggleFollow()}>{busy ? 'Please wait…' : 'Follow'}</button>}
        </div>, document.body)}
    </span>
  )
}
