import { useCallback, useEffect, useState } from 'react'
import { Bell, CheckCheck, Trash2 } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { avatarOf, nameOf, timeAgo, type Profile } from './data'
import { href } from './route'
import { FollowButton } from './ui'

type Notice = { id: string; type: string; read: boolean; post_id: string | null; created_at: string; actor: Profile | null }
const TEXT: Record<string, string> = {
  like: 'liked your post', comment: 'commented on your post', reply: 'replied to your comment', follow: 'started following you',
  post: 'published a new post', reel: 'uploaded a new Reel', mention: 'mentioned you',
}
const cache = new Map<string, Notice[]>()

export function NotificationsPage({ me }: { me: string }) {
  const toast = useToast()
  const [notices, setNotices] = useState<Notice[] | null>(() => cache.get(me) ?? null)
  const [filter, setFilter] = useState<'All' | 'Unread'>('All')
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('notifications')
      .select('id,type,read,post_id,created_at,actor:profiles!notifications_actor_id_fkey(id,username,full_name,avatar_url)')
      .eq('recipient_id', me).order('created_at', { ascending: false }).limit(50)
    setFailed(Boolean(error))
    if (error) return
    cache.set(me, data as unknown as Notice[])
    setNotices(data as unknown as Notice[])
  }, [me])

  useEffect(() => {
    load()
    const channel = supabase.channel(`notifications-page-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${me}` }, load)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [load, me])

  /** Updates the screen at once, then reloads if the database refused. */
  const change = async (next: Notice[], request: PromiseLike<{ error: unknown }>) => {
    cache.set(me, next)
    setNotices(next)
    if ((await request).error) { toast('error', 'Could not update notifications.'); load() }
  }
  const all = notices ?? []
  const read = (id: string) => change(all.map((n) => n.id === id ? { ...n, read: true } : n), supabase.from('notifications').update({ read: true }).eq('id', id))
  const readAll = () => change(all.map((n) => ({ ...n, read: true })), supabase.from('notifications').update({ read: true }).eq('recipient_id', me).eq('read', false))
  const remove = (id: string) => change(all.filter((n) => n.id !== id), supabase.from('notifications').delete().eq('id', id))

  const unread = all.filter((n) => !n.read).length
  const shown = filter === 'Unread' ? all.filter((n) => !n.read) : all
  const today = new Date().toDateString()
  const groups = [
    { title: 'Today', items: shown.filter((n) => new Date(n.created_at).toDateString() === today) },
    { title: 'Earlier', items: shown.filter((n) => new Date(n.created_at).toDateString() !== today) },
  ]

  return (
    <div className="page nt">
      <header>
        <h1>Notifications</h1>
        {unread > 0 && <button onClick={readAll}><CheckCheck size={16} /> Mark all as read</button>}
      </header>
      <div className="nt-tabs">{(['All', 'Unread'] as const).map((name) => (
        <button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name}{name === 'Unread' && unread > 0 ? ` (${unread})` : ''}</button>
      ))}</div>
      {failed && <p className="muted">Could not load notifications. <button onClick={load}>Try again</button></p>}
      {!notices && !failed && <p className="muted">Loading…</p>}
      {notices && shown.length === 0 && <div className="nt-empty"><Bell size={32} /><p>You’re all caught up.</p></div>}
      {groups.map(({ title, items }) => items.length > 0 && (
        <section key={title}>
          <h2>{title}</h2>
          {items.map((n) => (
            <article key={n.id} className={n.read ? '' : 'unread'}>
              <img src={avatarOf(n.actor)} alt="" loading="lazy" />
              <a href={n.post_id ? href('p', n.post_id) : n.actor ? href('u', n.actor.username) : href('notifications')} onClick={() => { if (!n.read) read(n.id) }}>
                <strong>{nameOf(n.actor)}</strong> {TEXT[n.type] ?? 'sent you an update'}
                <small>{timeAgo(n.created_at)}</small>
              </a>
              {n.type === 'follow' && n.actor && <FollowButton me={me} userId={n.actor.id} />}
              <button aria-label="Delete notification" onClick={() => remove(n.id)}><Trash2 size={16} /></button>
            </article>
          ))}
        </section>
      ))}
    </div>
  )
}
