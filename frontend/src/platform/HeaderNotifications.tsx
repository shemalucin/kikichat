import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, CheckCheck, Heart, X, ExternalLink } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { avatarOf, type Profile } from './data'
import { go, href } from './route'
import { UnreadBadge } from './UnreadBadge'
import { markActivityIdsRead, markAllActivityRead } from './activity'

type Notice = {
  id: string; type: string; actor_id: string | null; post_id: string | null
  comment_id: string | null; reply_id: string | null; read: boolean; created_at: string
  category: string; title: string | null; body: string | null; target_url: string | null
  metadata: Record<string, unknown>; actor?: Profile | null
}
const actionText: Record<string,string> = {
  like:'liked your post', comment:'commented on your post', comment_like:'liked your comment',
  reply:'replied to your comment', mention:'mentioned you', follow:'started following you',
  message:'sent you a message', story:'shared a story', reel:'shared a reel',
  moderation_warning:'Community safety notice', moderation_suspension:'Account suspended',
  moderation_restored:'Account restored', follow_limit:'Follow limit reached', media_live:'Your media is live',
  system:'KikiChat update'
}
function destination(n: Notice) {
  if (n.target_url?.startsWith('#/')) return n.target_url
  if (n.type === 'message') return href('chat', n.actor_id ?? '')
  if (n.type === 'follow') return n.actor?.username ? href('u', n.actor.username) : href('notifications')
  if (n.post_id) {
    const focus = n.reply_id ?? n.comment_id
    return href('p', focus ? n.post_id + '~' + focus : n.post_id)
  }
  return n.actor?.username ? href('u', n.actor.username) : href('notifications')
}
function ago(value: string) {
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000)
  if (seconds < 60) return 'now'
  if (seconds < 3600) return Math.floor(seconds / 60) + 'm'
  if (seconds < 86400) return Math.floor(seconds / 3600) + 'h'
  if (seconds < 604800) return Math.floor(seconds / 86400) + 'd'
  return Math.floor(seconds / 604800) + 'w'
}

export function HeaderNotifications({ me, count }: { me: string; count: number }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Notice[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    setLoading(true); setFailed(false)
    const { data, error } = await supabase.from('notifications')
      .select('id,type,actor_id,post_id,comment_id,reply_id,read,created_at,category,title,body,target_url,metadata')
      .eq('recipient_id', me).order('created_at', { ascending: false }).limit(12)
    if (error) { setFailed(true); setLoading(false); return }
    const rows = (data ?? []) as Notice[]
    const ids = [...new Set(rows.map((n) => n.actor_id).filter((id): id is string => Boolean(id)))]
    const profiles = ids.length ? await supabase.from('profiles').select('*').in('id', ids) : { data: [] as Profile[] }
    const people = new Map((profiles.data ?? []).map((p) => [p.id, p as Profile]))
    setItems(rows.map((n) => ({ ...n, actor: n.actor_id ? people.get(n.actor_id) ?? null : null })))
    setLoading(false)
  }, [me])

  useEffect(() => {
    if (!open) return
    void load()
    const channel = supabase.channel('header-notices-' + me)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'recipient_id=eq.' + me }, () => { void load() })
      .subscribe()
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    const refresh = () => { if (!document.hidden) void load() }
    const timer = window.setInterval(refresh, 15000)
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', key)
    document.addEventListener('visibilitychange', refresh); window.addEventListener('pageshow', refresh)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('pageshow', refresh); window.clearInterval(timer); void supabase.removeChannel(channel) }
  }, [open, me, load])

  const markRead = async (n: Notice) => {
    if (!n.read) {
      const ok = await markActivityIdsRead(me, [n.id])
      if (!ok) return
      setItems((old) => old?.map((item) => item.id === n.id ? { ...item, read: true } : item) ?? null)
    }
    setOpen(false)
    const url = destination(n)
    window.location.hash = url.startsWith('#') ? url : '#/notifications'
  }
  const markOnly = async (n: Notice) => {
    const ok = await markActivityIdsRead(me, [n.id])
    if (ok) setItems((old) => old?.map((item) => item.id === n.id ? { ...item, read: true } : item) ?? null)
  }
  const markAll = async () => {
    const ok = await markAllActivityRead(me)
    if (ok) setItems((old) => old?.map((n) => ({ ...n, read: true })) ?? null)
  }
  const actorLabel = (n: Notice) => n.actor?.full_name || n.actor?.username || 'KikiChat'
  return (
    <div className="header-notifications" ref={root}>
      <button type="button" className="icon-button header-activity" aria-label={count ? 'Notifications, ' + count + ' unread' : 'Notifications'} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Bell size={21} />
        <UnreadBadge count={count} what="notifications" />
      </button>
      {open && <section className="header-notice-panel" aria-label="Recent notifications">
        <header><div><strong>Notifications</strong><small>{count ? count + ' unread' : 'You’re all caught up'}</small></div><button type="button" aria-label="Close notifications" onClick={() => setOpen(false)}><X size={18}/></button></header>
        {loading && !items ? <p className="header-notice-state">Loading notifications…</p> : failed ? <p className="header-notice-state">Could not load notifications.<button onClick={() => void load()}>Try again</button></p> : !items?.length ? <div className="header-notice-empty"><Bell size={26}/><strong>No notifications yet</strong><span>When something happens, you’ll see it here.</span></div> : <>
          <div className="header-notice-tools"><button onClick={() => void markAll()} disabled={!items.some((n) => !n.read)}><CheckCheck size={14}/> Mark all as read</button></div>
          <div className="header-notice-list">{items.map((n) => <div className={'header-notice-row' + (n.read ? '' : ' unread')} key={n.id}>
            <button className="header-notice-open" onClick={() => void markRead(n)}>
              {n.actor ? <img src={avatarOf(n.actor)} alt=""/> : <span className="header-notice-system"><Heart size={17}/></span>}
              <span className="header-notice-copy"><strong>{actorLabel(n)}</strong> {actionText[n.type] || 'sent you an update'}{n.body ? <small>{n.body}</small> : null}<time>{ago(n.created_at)}</time></span>
              {!n.read && <i aria-label="Unread"/>}
            </button>
            {!n.read && <button className="header-notice-mark" onClick={() => void markOnly(n)}>Mark as read</button>}
          </div>)}</div>
        </>}
        <button className="header-notice-all" onClick={() => { setOpen(false); go('notifications') }}>View all notifications <ExternalLink size={14}/></button>
      </section>}
    </div>
  )
}
