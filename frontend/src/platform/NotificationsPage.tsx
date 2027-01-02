import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Heart, Link2, Play, X } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { markActivityIdsRead, markAllActivityRead, onActivity, rememberActivity } from './activity'
import { avatarOf, imagesOf, mediaOf, onChange, type Post, type Profile } from './data'
import { suspendPostAudioAutoplay } from './postAudioAutoplay'
import { href } from './route'
import type { Group, Story } from './stories/Stories'
import { StoryViewer } from './stories/StoryViewer'
import { FollowButton } from './ui'
import { VerifiedName } from './VerifiedBadge'
import './activity.css'

type Actor = Pick<Profile, 'id' | 'username' | 'full_name' | 'avatar_url'>
type Item = {
  key: string
  type: 'like' | 'comment' | 'comment_like' | 'reply' | 'mention' | 'follow' | 'moderation_warning' | 'moderation_suspension' | 'moderation_restored' | 'follow_limit' | 'story' | 'reel' | 'media_live' | 'message' | 'system'
  post_id: string | null
  comment_id: string | null
  reply_id: string | null
  ids: string[]
  actors: Actor[]
  actor_count: number
  preview: string | null
  post: Post | null
  created_at: string
  unread: boolean
  category?: string
  title?: string | null
  target_url?: string | null
  priority?: string
}

const PAGE = 40
/** How long a new row keeps its tint once it has been on screen. */
const TINT_MS = 2500
const cache = new Map<string, Item[]>()

const ACTION: Record<Item['type'], string> = {
  like: 'liked your post',
  comment: 'commented',
  comment_like: 'liked your comment',
  reply: 'mentioned you in a comment',
  mention: 'mentioned you in a comment',
  follow: 'started following you',
  moderation_warning: 'Community safety warning', moderation_suspension: 'Account suspended', moderation_restored: 'Account restored', follow_limit: 'Daily follow limit reached', story: 'shared a story', reel: 'shared a reel', media_live: 'Your video is live', message: 'sent you a message', system: 'System update',
}

function shortAge(date: string) {
  const s = Math.max(0, (Date.now() - new Date(date).getTime()) / 1000)
  if (s < 60) return 'now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 604800) return `${Math.floor(s / 86400)}d`
  return `${Math.floor(s / 604800)}w`
}

function sectionsOf(items: Item[], fresh: Set<string>) {
  const day = (back: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - back); return d.getTime() }
  const [today, yesterday, week] = [day(0), day(1), day(6)]
  const sections = ['New', 'Today', 'Yesterday', 'This Week', 'Earlier'].map((title) => ({ title, items: [] as Item[] }))
  for (const item of items) {
    const at = new Date(item.created_at).getTime()
    const i = item.ids.some((id) => fresh.has(id)) ? 0 : at >= today ? 1 : at >= yesterday ? 2 : at >= week ? 3 : 4
    sections[i].items.push(item)
  }
  return sections.filter((section) => section.items.length)
}

/** Where a tap on the row goes. Comment notices also name the comment to show. */
function targetOf(item: Item) {
  if (item.target_url) return item.target_url
  if (item.type === 'message') return item.actors[0] ? href('chat', item.actors[0].id) : href('notifications')
  if (item.type === 'follow' || !item.post_id) return item.actors[0] ? href('u', item.actors[0].username) : href('notifications')
  const focus = item.type === 'like' ? null : item.reply_id ?? item.comment_id
  return href('p', focus ? `${item.post_id}~${focus}` : item.post_id)
}

function PostThumb({ post }: { post: Post }) {
  const media = mediaOf(post)
  const video = media.kind === 'video' || media.kind === 'embed'
  return (
    <span className="nt-thumb">
      {media.kind === 'image' ? <img src={imagesOf(post)[0] ?? media.src} alt="" loading="lazy" />
        : (media.kind === 'video' || media.kind === 'embed') && media.poster ? <img src={media.poster} alt="" loading="lazy" />
        : media.kind === 'video' ? <video src={`${media.src}#t=0.1`} muted playsInline preload="metadata" />
        : post.media_type === 'text' ? <span>{post.caption}</span>
        : video ? <Play size={18} /> : <Link2 size={18} />}
      {video && <Play className="nt-play" size={12} fill="currentColor" aria-label="Video" />}
    </span>
  )
}

export function NotificationsPage({ me, active }: { me: string; active: boolean }) {
  const toast = useToast()
  const [items, setItems] = useState<Item[] | null>(() => cache.get(me) ?? null)
  const [limit, setLimit] = useState(PAGE)
  const [filter, setFilter] = useState<'all'|'unread'|'system'|'mentions'>('all')
  const [failed, setFailed] = useState(false)
  /** "fresh" stays for the whole visit so rows never jump; "lit" fades once seen. */
  const [fresh, setFresh] = useState<Set<string>>(() => new Set())
  const [lit, setLit] = useState<Set<string>>(() => new Set())
  const [stories, setStories] = useState<Map<string, Group>>(() => new Map())
  const [viewing, setViewing] = useState<Group | null>(null)
  const [, setMinute] = useState(0)
  const seen = useRef(new Set<string>())
  const timers = useRef<number[]>([])
  const request = useRef(0)

  const load = useCallback(async () => {
    const mine = ++request.current
    const [{ data, error }, { data: systemRows }] = await Promise.all([
      supabase.rpc('activity_feed', { p_limit: limit }),
      supabase.from('notifications').select('id,type,category,title,body,target_url,priority,read,created_at,metadata').eq('recipient_id',me).eq('category','system').order('created_at',{ascending:false}).limit(100)
    ])
    if (mine !== request.current) return
    setFailed(Boolean(error))
    if (error) return
    const social = (data as Item[]).filter((item) => item.actors?.length)
    const system: Item[] = (systemRows || []).map((n:any) => ({key:n.id,type:n.type,post_id:n.metadata?.post_id||null,comment_id:null,reply_id:null,ids:[n.id],actors:[],actor_count:0,preview:n.body,post:null,created_at:n.created_at,unread:!n.read,category:n.category,title:n.title,target_url:n.target_url,priority:n.priority}))
    const next = [...social,...system].sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime())
    cache.set(me, next)
    rememberActivity(next.flatMap((item) => item.ids))
    setItems(next)
  }, [me, limit])

  useEffect(() => {
    void load()
    const stopLive = onActivity(() => void load())
    const stopLocal = onChange(() => void load())
    return () => { stopLive(); stopLocal() }
  }, [load])

  // Opening the page (or coming back to it) reads everything on it.
  const [visible, setVisible] = useState(() => !document.hidden)
  useEffect(() => {
    const change = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  useEffect(() => {
    if (!items || !active || !visible) return
    const arrived = items.filter((item) => item.unread).flatMap((item) => item.ids).filter((id) => !seen.current.has(id))
    if (!arrived.length) return
    arrived.forEach((id) => seen.current.add(id))
    setFresh((old) => new Set([...old, ...arrived]))
    setLit((old) => new Set([...old, ...arrived]))
    timers.current.push(window.setTimeout(() => setLit((old) => new Set([...old].filter((id) => !arrived.includes(id)))), TINT_MS))
    // Keep notices unread until the user opens one or selects Mark all as read.
  }, [items, active, visible, me, toast])
  useEffect(() => () => timers.current.forEach(window.clearTimeout), [])
  useEffect(() => {
    const timer = window.setInterval(() => setMinute((n) => n + 1), 60000)
    return () => window.clearInterval(timer)
  }, [])

  // Story rings. The database only returns stories this person is allowed to watch.
  const actorKey = [...new Set((items ?? []).flatMap((item) => item.actors[0]?.id ? [item.actors[0].id] : []))].sort().join()
  const loadStories = useCallback(async () => {
    if (!actorKey) return
    const { data, error } = await supabase.from('stories').select('*, author:profiles!stories_user_id_fkey(*)')
      .in('user_id', actorKey.split(',')).gt('expires_at', new Date().toISOString()).order('created_at')
    if (error) return
    const list = data as unknown as Story[]
    const views = list.length
      ? await supabase.from('story_views').select('story_id').eq('viewer_id', me).in('story_id', list.map((s) => s.id))
      : null
    const watched = new Set(views?.data?.map((v) => v.story_id))
    const next = new Map<string, Group>()
    for (const story of list) {
      const group = next.get(story.user_id) ?? { author: story.author, stories: [], seen: true }
      group.stories.push(story)
      if (!watched.has(story.id)) group.seen = false
      next.set(story.user_id, group)
    }
    setStories(next)
  }, [actorKey, me])
  useEffect(() => { void loadStories() }, [loadStories])
  useEffect(() => {
    if (!viewing) return
    suspendPostAudioAutoplay(true)
    return () => suspendPostAudioAutoplay(false)
  }, [viewing])

  const remove = async (item: Item) => {
    const next = (items ?? []).filter((other) => other.key !== item.key)
    cache.set(me, next)
    setItems(next)
    const { error } = await supabase.from('notifications').delete().in('id', item.ids)
    if (error) { toast('error', 'Could not delete the notification.'); void load() }
  }

  const markRead = async (item: Item) => {
    if (!item.unread) return
    const ok = await markActivityIdsRead(me, item.ids)
    if (!ok) { toast('error', 'Could not mark as read.'); return }
    setItems((old) => {
      if (!old) return old
      const next = old.map((row) => row.key === item.key ? { ...row, unread: false } : row)
      cache.set(me, next)
      return next
    })
  }
  const markAllRead = async () => {
    const ok = await markAllActivityRead(me)
    if (!ok) { toast('error', 'Could not mark notifications as read.'); return }
    setItems((old) => {
      if (!old) return old
      const next = old.map((row) => ({ ...row, unread: false }))
      cache.set(me, next)
      return next
    })
  }
  const filtered = (items ?? []).filter(item => filter==='all' ? true : filter==='unread' ? item.unread : filter==='system' ? item.category==='system' : item.type==='mention')
  const sections = useMemo(() => sectionsOf(filtered, fresh), [filtered, fresh])

  const row = (item: Item) => {
    const [first, second] = item.actors
    if (item.category === 'system' || !first) return (
      <li key={item.key} className={'nt-row nt-system ' + (item.priority || '') + (item.unread ? ' unread' : '')}>
        <a className="nt-cover" href={targetOf(item)} onClick={() => void markRead(item)} aria-label={item.title || ACTION[item.type]} />
        <span className="nt-system-icon"><Heart size={20}/></span><p><strong>{item.title || ACTION[item.type]}</strong><br/>{item.preview}<time>{shortAge(item.created_at)}</time></p>
      </li>
    )
    const story = first.id === me ? undefined : stories.get(first.id)
    const others = item.actor_count - 2
    const name = (actor: Actor) => <a className="nt-name" href={href('u', actor.username)}><VerifiedName userId={actor.id}>{actor.username}</VerifiedName></a>
    const avatar = <img src={avatarOf(first)} alt="" loading="lazy" />
    return (
      <li key={item.key} className={`nt-row ${item.unread ? 'unread' : ''} ${item.ids.some((id) => lit.has(id)) ? 'lit' : ''}`}>
        {/* Covers the whole row; names and buttons sit above it. */}
        <a className="nt-cover" href={targetOf(item)} onClick={() => void markRead(item)} aria-label={`${first.username} ${ACTION[item.type]}`} />
        {story
          ? <button className={`nt-avatar ring ${story.seen ? 'seen' : ''}`} aria-label={`View ${first.username}’s story`} onClick={() => setViewing(story)}>{avatar}</button>
          : <a className="nt-avatar" href={href('u', first.username)} aria-label={`${first.username}’s profile`}>{avatar}</a>}
        <p>
          {name(first)}
          {second && item.actor_count === 2 && <> and {name(second)}</>}
          {second && item.actor_count > 2 && <>, {name(second)} and <b>{others} {others === 1 ? 'other' : 'others'}</b></>}
          {' '}{ACTION[item.type]}
          {item.preview ? <>: <em>{item.preview}</em></> : '.'}
          {' '}<time dateTime={item.created_at} title={new Date(item.created_at).toLocaleString()}>{shortAge(item.created_at)}</time>
        </p>
        {item.type === 'follow'
          ? <FollowButton me={me} userId={first.id} label="Follow Back" className="nt-follow" />
          : item.post && <PostThumb post={item.post} />}
        <button className="nt-remove" aria-label="Delete notification" onClick={() => void remove(item)}><X size={14} /></button>
      </li>
    )
  }

  return (
    <div className="nt">
      <div className="nt-heading"><h1>Notifications</h1><button onClick={() => void markAllRead()} disabled={!(items||[]).some(i=>i.unread)}>Mark all as read</button></div>
      <div className="nt-filters">{([["all","All"],["unread","Unread"],["system","Warnings / System"],["mentions","Mentions"]] as const).map(([key,label])=><button key={key} className={filter===key?"active":""} onClick={()=>setFilter(key)}>{label}</button>)}</div>
      {failed && <p className="nt-note">Could not load notifications. <button onClick={() => void load()}>Try again</button></p>}
      {!items && !failed && <p className="nt-note" role="status">Loading…</p>}
      {items?.length === 0 && (
        <div className="nt-empty">
          <Heart size={40} />
          <p>Likes, comments and new followers will show up here.</p>
        </div>
      )}
      {filtered.length===0 && (items?.length ?? 0)>0 && <p className="nt-note">No notifications in this filter.</p>}
      {sections.map((section) => (
        <section key={section.title} aria-label={section.title}>
          <h2>{section.title}</h2>
          <ul>{section.items.map(row)}</ul>
        </section>
      ))}
      {items && items.length >= limit && limit < 200 && <button className="nt-more" onClick={() => setLimit(limit + PAGE)}>Show older notifications</button>}
      {viewing && <StoryViewer me={me} groups={[viewing]} start={0} onClose={() => { setViewing(null); void loadStories() }} />}
    </div>
  )
}
