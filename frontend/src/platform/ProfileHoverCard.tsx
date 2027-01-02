import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Image as ImageIcon, Play, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { avatarOf, mediaOf, nameOf, notifyChange, type Profile } from './data'
import { go, href } from './route'
import { VerifiedName } from './VerifiedBadge'

type PreviewPost = {
  id: string
  caption: string
  media_url: string | null
  media_type: 'image' | 'video' | 'link' | 'text'
  thumbnail_url: string | null
  external_url: string | null
  media_urls: string[] | null
}

type PreviewStats = { posts: number; followers: number; following: number }

export function ProfileHoverCard({ me, profile, children }: { me: string; profile: Profile; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [posts, setPosts] = useState<PreviewPost[]>([])
  const [stats, setStats] = useState<PreviewStats>({ posts: 0, followers: 0, following: 0 })
  const [following, setFollowing] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [messageAllowed, setMessageAllowed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [position, setPosition] = useState({ left: 12, top: 12 })
  const timer = useRef<ReturnType<typeof window.setTimeout> | null>(null)
  const closeTimer = useRef<ReturnType<typeof window.setTimeout> | null>(null)
  const loadingRef = useRef(false)
  const loadedFor = useRef('')

  const clearTimers = () => {
    if (timer.current) window.clearTimeout(timer.current)
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    timer.current = null
    closeTimer.current = null
  }

  const load = useCallback(async (force = false) => {
    if (profile.id === me || loadingRef.current || (!force && loadedFor.current === profile.id)) return
    loadingRef.current = true
    setLoading(true)
    setLoadError(false)
    const [postResult, followers, followingCount, relationship] = await Promise.all([
      supabase.from('posts')
        .select('id,caption,media_url,media_type,thumbnail_url,external_url,media_urls', { count: 'exact' })
        .eq('user_id', profile.id).eq('moderation_status', 'approved')
        .order('created_at', { ascending: false }).limit(3),
      supabase.from('follows').select('follower_id', { count: 'exact', head: true }).eq('following_id', profile.id),
      supabase.from('follows').select('following_id', { count: 'exact', head: true }).eq('follower_id', profile.id),
      supabase.from('follows').select('follower_id,following_id')
        .or(`and(follower_id.eq.${me},following_id.eq.${profile.id}),and(follower_id.eq.${profile.id},following_id.eq.${me})`),
    ])

    const failed = postResult.error || followers.error || followingCount.error || relationship.error
    if (failed) {
      setLoadError(true)
      setLoading(false)
      loadingRef.current = false
      return
    }

    const rows = relationship.data ?? []
    const isFollowing = rows.some(row => row.follower_id === me && row.following_id === profile.id)
    const followsMe = rows.some(row => row.follower_id === profile.id && row.following_id === me)
    const canMessage = await supabase.rpc('can_message', { a: me, b: profile.id })

    setPosts((postResult.data ?? []) as PreviewPost[])
    setStats({
      posts: postResult.count ?? 0,
      followers: followers.count ?? 0,
      following: followingCount.count ?? 0,
    })
    setFollowing(isFollowing)
    setMessageAllowed(canMessage.error ? isFollowing && followsMe : canMessage.data === true)
    loadedFor.current = profile.id
    setLoading(false)
    loadingRef.current = false
  }, [me, profile.id])

  useEffect(() => {
    loadedFor.current = ''
    loadingRef.current = false
    setPosts([])
    setStats({ posts: 0, followers: 0, following: 0 })
    setFollowing(null)
    setMessageAllowed(false)
    setLoadError(false)
  }, [profile.id])

  useEffect(() => () => clearTimers(), [])
  if (profile.id === me) return <>{children}</>

  const placeCard = (anchor: HTMLElement | null) => {
    const rect = anchor?.getBoundingClientRect()
    if (!rect) return
    const width = 320
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))
    const top = Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - 330))
    setPosition({ left, top })
  }

  const enter = (event?: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>) => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    const anchor = event?.currentTarget?.closest('.profile-hover-anchor') as HTMLElement | null
    if (anchor) placeCard(anchor)
    if (open) return
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setOpen(true)
      void load()
    }, 320)
  }

  const leave = () => {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = null
    closeTimer.current = window.setTimeout(() => setOpen(false), 220)
  }

  const toggleFollow = async () => {
    if (following === null || busy) return
    const wasFollowing = following
    setFollowing(!wasFollowing)
    setStats(current => ({ ...current, followers: Math.max(0, current.followers + (wasFollowing ? -1 : 1)) }))
    setBusy(true)
    const result = wasFollowing
      ? await supabase.from('follows').delete().eq('follower_id', me).eq('following_id', profile.id)
      : await supabase.from('follows').insert({ follower_id: me, following_id: profile.id }).select('follower_id').maybeSingle()

    if (result.error || (!wasFollowing && !result.data)) {
      setFollowing(wasFollowing)
      setStats(current => ({ ...current, followers: Math.max(0, current.followers + (wasFollowing ? 1 : -1)) }))
      setBusy(false)
      return
    }

    setBusy(false)
    notifyChange()
    if (!wasFollowing) {
      const [allowed, mutual] = await Promise.all([
        supabase.rpc('can_message', { a: me, b: profile.id }),
        supabase.from('follows').select('follower_id,following_id')
          .or(`and(follower_id.eq.${me},following_id.eq.${profile.id}),and(follower_id.eq.${profile.id},following_id.eq.${me})`),
      ])
      const isMutual = Boolean(mutual.data?.some(row => row.follower_id === profile.id && row.following_id === me))
      setMessageAllowed(allowed.error ? isMutual : allowed.data === true)
    } else {
      setMessageAllowed(false)
    }
  }

  return (
    <span className="profile-hover-anchor" onMouseEnter={enter} onMouseLeave={leave} onFocus={enter} onBlur={leave}>
      {children}
      {open && createPortal(
        <div className="profile-hover-card" style={{ left: position.left, top: position.top }} role="dialog" aria-label={`${profile.username} profile preview`} onMouseEnter={enter} onMouseLeave={leave}>
          <a className="profile-hover-head" href={href('u', profile.username)} onClick={() => setOpen(false)}>
            <img src={avatarOf(profile)} alt="" />
            <span><strong><VerifiedName userId={profile.id}>@{profile.username}</VerifiedName></strong><small>{nameOf(profile)}</small></span>
          </a>
          <div className="profile-hover-stats">
            <div><strong>{stats.posts.toLocaleString()}</strong><small>Posts</small></div>
            <div><strong>{stats.followers.toLocaleString()}</strong><small>Followers</small></div>
            <div><strong>{stats.following.toLocaleString()}</strong><small>Following</small></div>
          </div>
          <div className="profile-hover-recent" aria-label="Three recent posts">
            {posts.map(post => {
              const media = mediaOf(post as never)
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
          {loading ? <p className="profile-hover-status">Loading profile…</p>
            : loadError ? <button type="button" className="profile-hover-retry" onClick={() => void load(true)}><RefreshCw size={13}/> Try again</button>
            : null}
          {following
            ? messageAllowed
              ? <button type="button" className="profile-hover-action message" onClick={() => { go('chat', profile.id); setOpen(false) }}>Message</button>
              : <button type="button" className="profile-hover-action following" disabled={busy} onClick={() => void toggleFollow()}>Following</button>
            : <button type="button" className="profile-hover-action" disabled={busy || following === null || loading || loadError} onClick={() => void toggleFollow()}>{busy ? 'Please wait…' : 'Follow'}</button>}
        </div>, document.body)}
    </span>
  )
}
