import { useCallback, useEffect, useState } from 'react'
import { Heart, MessageCircle, UserPlus, AtSign, Activity } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { avatarOf, nameOf, timeAgo } from './data'
import { href } from './route'
import { VerifiedName } from './VerifiedBadge'

type NotificationCategory = {
  type: string
  icon: any
  label: string
  count: number
  color: string
}

export function NotificationHoverPreview({ me }: { me: string }) {
  const [categories, setCategories] = useState<NotificationCategory[]>([])
  const [recent, setRecent] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const loadNotificationData = useCallback(async () => {
    setLoading(true)
    
    // Get all unread notifications
    const { data: notifications } = await supabase
      .from('notifications')
      .select('type, actor:profiles!notifications_actor_id_fkey(*), created_at')
      .eq('recipient_id', me)
      .eq('read', false)
      .order('created_at', { ascending: false })
      .limit(20)

    if (notifications) {
      // Count by category
      const counts: Record<string, number> = {
        follow: 0,
        like: 0,
        comment: 0,
        reply: 0,
        mention: 0,
        post: 0,
        reel: 0,
      }

      notifications.forEach((n: any) => {
        const type = n.type as keyof typeof counts
        if (counts[type] !== undefined) {
          counts[type]++
        }
      })

      const categoryData: NotificationCategory[] = [
        { type: 'follow', icon: UserPlus, label: 'New Followers', count: counts.follow, color: '#A3A3A3' },
        { type: 'comment', icon: MessageCircle, label: 'Comments', count: counts.comment + counts.reply, color: '#FFFFFF' },
        { type: 'like', icon: Heart, label: 'Likes', count: counts.like, color: '#FFFFFF' },
        { type: 'mention', icon: AtSign, label: 'Mentions', count: counts.mention, color: '#FFFFFF' },
        { type: 'other', icon: Activity, label: 'Other', count: counts.post + counts.reel, color: '#A3A3A3' },
      ]

      setCategories(categoryData.filter((c) => c.count > 0))
      setRecent(notifications.slice(0, 5))
    }

    setLoading(false)
  }, [me])

  useEffect(() => {
    loadNotificationData()
    const channel = supabase.channel('notification-preview')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${me}` }, loadNotificationData)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [loadNotificationData, me])

  const totalUnread = categories.reduce((sum, cat) => sum + cat.count, 0)

  return (
    <div className="hover-preview notification-preview">
      <div className="preview-header">
        <h3>Notifications</h3>
        <a href={href('notifications')} className="view-all">View all</a>
      </div>

      {loading ? (
        <p className="muted">Loading...</p>
      ) : totalUnread === 0 ? (
        <p className="empty-preview">No new notifications</p>
      ) : (
        <>
          <div className="preview-categories">
            {categories.map((cat) => {
              const Icon = cat.icon
              return (
                <a
                  key={cat.type}
                  href={href('notifications')}
                  className="preview-category"
                  style={{ '--cat-color': cat.color } as any}
                >
                  <Icon size={18} />
                  <span>{cat.label}</span>
                  <strong>{cat.count}</strong>
                </a>
              )
            })}
          </div>

          <div className="preview-recent">
            <h4>Recent</h4>
            {recent.map((item: any) => {
              const actor = item.actor
              return (
                <a key={item.id} href={href('notifications')} className="preview-item">
                  <img src={avatarOf(actor)} alt="" />
                  <div className="preview-item-content">
                    <strong><VerifiedName userId={actor?.id}>{nameOf(actor)}</VerifiedName></strong>
                    <small>{timeAgo(item.created_at)}</small>
                  </div>
                </a>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
