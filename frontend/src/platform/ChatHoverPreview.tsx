import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { avatarOf, nameOf, timeAgo } from './data'
import { type Conversation } from './chatTypes'
import { href } from './route'
import { VerifiedName } from './VerifiedBadge'

export function ChatHoverPreview({ me }: { me: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)

  const loadChatData = useCallback(async () => {
    setLoading(true)
    
    // Get conversations with last messages
    const { data: convs } = await supabase
      .from('conversations')
      .select(`
        *,
        user1:profiles!conversations_user1_id_fkey(*),
        user2:profiles!conversations_user2_id_fkey(*),
        last_message:messages!conversations_last_message_id_fkey(*)
      `)
      .or(`user1_id.eq.${me},user2_id.eq.${me}`)
      .order('updated_at', { ascending: false })
      .limit(5)

    if (convs) {
      setConversations(convs as unknown as Conversation[])
    }

    // Count unread messages (messages where read_at is null and sender is not me)
    const { count } = await supabase
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .in('conversation_id', (convs || []).map((c: any) => c.id))
      .eq('read_at', null)
      .neq('sender_id', me)

    setUnreadCount(count || 0)
    setLoading(false)
  }, [me])

  useEffect(() => {
    loadChatData()
    const channel = supabase.channel('chat-preview')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, loadChatData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, loadChatData)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [loadChatData])

  return (
    <div className="hover-preview chat-preview">
      <div className="preview-header">
        <h3>Messages</h3>
        <a href={href('chat')} className="view-all">View all</a>
      </div>

      {loading ? (
        <p className="muted">Loading...</p>
      ) : conversations.length === 0 ? (
        <p className="empty-preview">No conversations yet</p>
      ) : (
        <>
          {unreadCount > 0 && (
            <div className="preview-badge">
              <strong>{unreadCount}</strong> unread message{unreadCount !== 1 ? 's' : ''}
            </div>
          )}

          <div className="preview-conversations">
            {conversations.map((conv) => {
              const user = conv.user1_id === me ? conv.user2 : conv.user1
              const lastMsg = conv.last_message
              return (
                <a key={conv.id} href={href('chat')} className="preview-item">
                  <div className="preview-item-avatar">
                    <img src={avatarOf(user)} alt="" />
                  </div>
                  <div className="preview-item-content">
                    <strong><VerifiedName userId={user?.id}>{nameOf(user)}</VerifiedName></strong>
                    <small>
                      {lastMsg
                        ? lastMsg.content.length > 30
                          ? lastMsg.content.slice(0, 30) + '...'
                          : lastMsg.content
                        : 'No messages yet'}
                    </small>
                  </div>
                  {lastMsg && <small className="preview-time">{timeAgo(lastMsg.created_at)}</small>}
                </a>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
