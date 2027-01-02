import { RichText } from '../emoji/RichText'
import { EmojiField } from '../emoji/EmojiField'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Flag, Heart, Send, X } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { submitContentReport } from '../lib/api'
import { avatarOf, notifyChange, timeAgo, type Post, type Profile } from './data'
import { href } from './route'
import { PremiumBadge } from './PremiumBadge'
import { VerifiedName } from './VerifiedBadge'

type Reply = { id: string; comment_id: string; user_id: string; body: string; created_at: string; profiles: Profile }
type Comment = Omit<Reply, 'comment_id'> & { comment_likes: { user_id: string }[] }

export function Comments({ post, me, autoFocus, focus }: { post: Post; me: string; autoFocus?: boolean; focus?: string }) {
  const toast = useToast()
  const [comments, setComments] = useState<Comment[]>([])
  const [replies, setReplies] = useState<Reply[]>([])
  const [body, setBody] = useState('')
  const [replyTo, setReplyTo] = useState<Comment | null>(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const [first, second] = await Promise.all([
      supabase.from('comments').select('*, profiles!comments_user_id_fkey(*), comment_likes(user_id)').eq('post_id', post.id).order('created_at'),
      supabase.from('replies').select('*, profiles!replies_user_id_fkey(*)').eq('post_id', post.id).order('created_at'),
    ])
    if (first.error || second.error) toast('error', 'Could not load comments.')
    setComments((first.data ?? []) as unknown as Comment[])
    setReplies((second.data ?? []) as unknown as Reply[])
    setLoading(false)
  }, [post.id, toast])
  useEffect(() => { load() }, [load])

  // Opened from a notification: bring that comment into view, once.
  useEffect(() => {
    const box = list.current
    const found = focus && !loading ? box?.querySelector(`[data-comment="${CSS.escape(focus)}"]`) : null
    if (box && found) box.scrollTop += found.getBoundingClientRect().top - box.getBoundingClientRect().top - 24
  }, [focus, loading])

  const publish = async (event: FormEvent) => {
    event.preventDefault()
    if (!body.trim() || sending) return
    setSending(true)
    const { error } = replyTo
      ? await supabase.from('replies').insert({ comment_id: replyTo.id, post_id: post.id, user_id: me, body: body.trim() })
      : await supabase.from('comments').insert({ post_id: post.id, user_id: me, body: body.trim() })
    setSending(false)
    if (error) return toast('error', 'Could not post your comment.')
    setBody('')
    setReplyTo(null)
    await load()
    notifyChange()
  }

  const reportComment = async (comment: Comment) => {
    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session?.access_token) throw new Error('Your session has ended. Sign in again.')
      await submitContentReport(data.session.access_token, {
        targetType: 'comment', targetId: comment.id, reason: 'other', details: 'Reported from the comment thread.',
      })
      toast('success', 'Comment report submitted for review.')
    } catch (error) {
      toast('error', error instanceof Error ? error.message : 'Could not report this comment.')
    }
  }

  const toggleLike = async (comment: Comment) => {
    const liked = comment.comment_likes.some((like) => like.user_id === me)
    const { error } = liked
      ? await supabase.from('comment_likes').delete().eq('comment_id', comment.id).eq('user_id', me)
      : await supabase.from('comment_likes').insert({ comment_id: comment.id, user_id: me })
    if (error) toast('error', 'Could not update your like.')
    else await load()
  }

  const line = (item: Reply | Comment) => (
    <>
      <img src={avatarOf(item.profiles)} alt="" />
      <p><a href={href('u', item.profiles?.username)}><VerifiedName userId={item.profiles?.id}>{item.profiles?.username}</VerifiedName></a> <PremiumBadge userId={item.profiles?.id} /> <RichText text={item.body}/></p>
    </>
  )

  return (
    <div className="comments">
      <div className="comment-list" ref={list}>
        {loading ? <p className="muted">Loading comments…</p>
          : comments.length === 0 ? <p className="muted">No comments yet. Start the conversation.</p>
          : comments.map((comment) => {
            const liked = comment.comment_likes.some((like) => like.user_id === me)
            return (
              <div key={comment.id}>
                <div className={`comment-row ${comment.id === focus ? 'focused' : ''}`} data-comment={comment.id}>{line(comment)}</div>
                <div className="comment-meta">
                  <span>{timeAgo(comment.created_at)}</span>
                  <button className={liked ? 'liked' : ''} aria-pressed={liked} onClick={() => toggleLike(comment)}>
                    <Heart size={13} fill={liked ? 'currentColor' : 'none'} /> {comment.comment_likes.length || 'Like'}
                  </button>
                  <button onClick={() => { setReplyTo(comment); input.current?.focus() }}>Reply</button>
                  {comment.user_id !== me && <button aria-label="Report comment" title="Report comment" onClick={() => void reportComment(comment)}><Flag size={13} /></button>}
                </div>
                {replies.filter((reply) => reply.comment_id === comment.id).map((reply) => (
                  <div className={`comment-row reply ${reply.id === focus ? 'focused' : ''}`} key={reply.id} data-comment={reply.id}>{line(reply)}</div>
                ))}
              </div>
            )
          })}
      </div>
      <form className="comment-compose" onSubmit={publish}>
        {replyTo && (
          <small>Replying to @{replyTo.profiles?.username}
            <button type="button" aria-label="Cancel reply" onClick={() => setReplyTo(null)}><X size={13} /></button>
          </small>
        )}
        <div>
          <EmojiField grow><input ref={input} autoFocus={autoFocus} value={body} maxLength={2000} onChange={(event) => setBody(event.target.value)} placeholder="Add a comment…" aria-label="Add a comment" /></EmojiField>
          <button aria-label="Send comment" disabled={!body.trim() || sending}><Send size={18} /></button>
        </div>
      </form>
    </div>
  )
}
