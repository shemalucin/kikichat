import { useCallback, useEffect, useState } from 'react'
import { Bell } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { avatarOf, nameOf, timeAgo, type Profile } from './data'
import { href } from './route'
import { VerifiedName } from './VerifiedBadge'

type Notice = { id: string; type: string; read: boolean; post_id: string | null; created_at: string; actor: Profile | null }
const TEXT: Record<string, string> = {
  like: 'liked your post', comment: 'commented on your post', reply: 'replied to your comment', follow: 'started following you',
}

export function Notifications({ me, inSidebar = false }: { me: string; inSidebar?: boolean }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [notices, setNotices] = useState<Notice[]>([])

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('notifications')
      .select('id, type, read, post_id, created_at, actor:profiles!notifications_actor_id_fkey(*)')
      .eq('recipient_id', me).order('created_at', { ascending: false }).limit(20)
    if (!error) setNotices(data as unknown as Notice[])
    return !error
  }, [me])

  useEffect(() => {
    load()
    const channel = supabase.channel(`notices-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${me}` }, load)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [load, me])

  const toggle = async () => {
    if (open) {
      setOpen(false)
      setNotices((list) => list.map((item) => ({ ...item, read: true })))
      return
    }
    setOpen(true)
    if (!(await load())) return toast('error', 'Could not load notifications.')
    await supabase.from('notifications').update({ read: true }).eq('recipient_id', me).eq('read', false)
  }

  const hasUnread = notices.some((item) => !item.read)

  if (inSidebar) {
    return (
      <div className="notice-wrap sidebar-notice">
        <button className={open ? 'active' : ''} aria-label="Notifications" aria-expanded={open} onClick={toggle}>
          <Bell size={23} /><span>Notifications</span>
          {hasUnread && <i className="dot" />}
        </button>
        {open && (
          <div className="popover notices">
            {!notices.length ? <p>No notifications yet.</p> : notices.map((item) => (
              <a key={item.id} className={item.read ? '' : 'unread'} onClick={() => setOpen(false)}
                href={item.post_id ? href('p', item.post_id) : href('u', item.actor?.username)}>
                <img src={avatarOf(item.actor)} alt="" />
                <span><strong><VerifiedName userId={item.actor?.id}>{nameOf(item.actor)}</VerifiedName></strong> {TEXT[item.type]}<small>{timeAgo(item.created_at)}</small></span>
              </a>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="notice-wrap">
      <button className="icon-button" aria-label="Notifications" aria-expanded={open} onClick={toggle}>
        <Bell size={21} />{hasUnread && <i className="dot" />}
      </button>
      {open && (
        <div className="popover notices">
          {!notices.length ? <p>No notifications yet.</p> : notices.map((item) => (
            <a key={item.id} className={item.read ? '' : 'unread'} onClick={() => setOpen(false)}
              href={item.post_id ? href('p', item.post_id) : href('u', item.actor?.username)}>
              <img src={avatarOf(item.actor)} alt="" />
              <span><strong><VerifiedName userId={item.actor?.id}>{nameOf(item.actor)}</VerifiedName></strong> {TEXT[item.type]}<small>{timeAgo(item.created_at)}</small></span>
            </a>
          ))}
        </div>
      )}
    </div>
  )
}
