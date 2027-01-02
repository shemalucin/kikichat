import { RichText } from '../emoji/RichText'
import { EmojiField } from '../emoji/EmojiField'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Heart, SendHorizontal, Trash2, X } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { avatarOf, notifyChange, timeAgo, type Post, type Profile } from './data'
import { href } from './route'
import { VerifiedName } from './VerifiedBadge'
import './reel-comments.css'

type Item = { id: string; user_id: string; comment_id?: string; body: string; created_at: string; profiles: Profile; comment_likes?: { user_id: string }[] }
type Thread = { comments: Item[]; replies: Item[] }

const cache = new Map<string, Thread>()

type Props = { post: Post; me: string; close: () => void; update: (id: string, change: (p: Post) => Post) => void }

export function ReelComments({ post, me, close, update }: Props) {
  const toast = useToast()
  const [data, setData] = useState<Thread | null>(cache.get(post.id) ?? null)
  const [failed, setFailed] = useState(false)
  const [body, setBody] = useState('')
  const [target, setTarget] = useState<Item | null>(null)
  const [open, setOpen] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = post.id

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.from('comments').select('*, profiles!comments_user_id_fkey(*), comment_likes(user_id)').eq('post_id', id).order('created_at', { ascending: false }),
      supabase.from('replies').select('*, profiles!replies_user_id_fkey(*)').eq('post_id', id).order('created_at'),
    ])
    setFailed(Boolean(a.error || b.error))
    if (a.error || b.error) return
    const next = { comments: a.data as unknown as Item[], replies: b.data as unknown as Item[] }
    cache.set(id, next)
    setData(next)
    update(id, (p) => ({ ...p, comments: next.comments.map((c) => ({ id: c.id })), replies: next.replies.map((r) => ({ id: r.id })) }))
  }, [id, update])

  useEffect(() => {
    void load()
    let wait = 0
    const soon = () => { window.clearTimeout(wait); wait = window.setTimeout(() => void load(), 250) }
    const channel = supabase.channel(`reel-comments-${id}-${crypto.randomUUID()}`)
    for (const table of ['comments', 'replies']) channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `post_id=eq.${id}` }, soon)
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'comment_likes' }, soon).subscribe()
    const timer = window.setInterval(() => void load(), 10000)
    return () => { window.clearTimeout(wait); window.clearInterval(timer); void supabase.removeChannel(channel) }
  }, [id, load])

  const reply = (item: Item) => {
    setTarget(item)
    setBody(item.comment_id ? `@${item.profiles.username} ` : '')
    input.current?.focus()
  }

  const send = async () => {
    const text = body.trim()
    if (!text || sending) return
    setSending(true)
    const parent = target ? target.comment_id ?? target.id : null
    const row = { post_id: id, user_id: me, body: text }
    const { error } = parent ? await supabase.from('replies').insert({ ...row, comment_id: parent }) : await supabase.from('comments').insert(row)
    setSending(false)
    if (error) return toast('error', 'Could not post your comment.')
    setBody(''); setTarget(null)
    if (parent) setOpen((o) => [...o, parent]); else list.current?.scrollTo({ top: 0 })
    await load()
    notifyChange()
  }

  const like = async (c: Item) => {
    const liked = c.comment_likes!.some((l) => l.user_id === me)
    const likes = liked ? c.comment_likes!.filter((l) => l.user_id !== me) : [...c.comment_likes!, { user_id: me }]
    setData((d) => d && { ...d, comments: d.comments.map((x) => x.id === c.id ? { ...x, comment_likes: likes } : x) })
    const { error } = liked ? await supabase.from('comment_likes').delete().match({ comment_id: c.id, user_id: me }) : await supabase.from('comment_likes').insert({ comment_id: c.id, user_id: me })
    if (error) { toast('error', 'Could not update your like.'); void load() }
  }

  const remove = async (item: Item) => {
    if (!window.confirm('Delete this comment?')) return
    const { error } = await supabase.from(item.comment_id ? 'replies' : 'comments').delete().eq('id', item.id)
    if (error) toast('error', 'Could not delete the comment.'); else { await load(); notifyChange() }
  }

  const row = (item: Item) => {
    const liked = item.comment_likes?.some((l) => l.user_id === me)
    return (
      <div className="rc-row" key={item.id}>
        <a href={href('u', item.profiles.username)}><img src={avatarOf(item.profiles)} alt="" /></a>
        <div>
          <a href={href('u', item.profiles.username)}><VerifiedName userId={item.user_id}>@{item.profiles.username}</VerifiedName></a>
          {item.user_id === post.user_id && <em>Creator</em>}
          <p><RichText text={item.body}/></p>
          <small>{timeAgo(item.created_at)}<button onClick={() => reply(item)}>Reply</button>
            {item.user_id === me && <button aria-label="Delete comment" onClick={() => void remove(item)}><Trash2 size={13} /></button>}</small>
        </div>
        {item.comment_likes && <button className="rc-like" aria-label="Like comment" aria-pressed={liked} onClick={() => void like(item)}>
          <Heart size={18} fill={liked ? 'currentColor' : 'none'} />{item.comment_likes.length || ''}</button>}
      </div>
    )
  }

  return (
    <aside className="rc" aria-label="Comments">
      <header><b>{data ? data.comments.length + data.replies.length : post.comments.length + post.replies.length} comments</b><button aria-label="Close comments" onClick={close}><X size={20} /></button></header>
      <div className="rc-list" ref={list}>
        {failed && <p className="rc-note">Could not load comments. <button onClick={() => void load()}>Try again</button></p>}
        {!failed && !data && <p className="rc-note">Loading comments…</p>}
        {data && !data.comments.length && <p className="rc-note">No comments yet. Start the conversation.</p>}
        {data?.comments.map((c) => {
          const replies = data.replies.filter((r) => r.comment_id === c.id)
          const shown = open.includes(c.id)
          return <div key={c.id}>
            {row(c)}
            {replies.length > 0 && <div className="rc-replies">
              <button onClick={() => setOpen(shown ? open.filter((x) => x !== c.id) : [...open, c.id])}>{shown ? 'Hide replies' : `View replies (${replies.length})`}</button>
              {shown && replies.map(row)}
            </div>}
          </div>
        })}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void send() }}>
        {target && <small>Replying to @{target.profiles.username}<button type="button" aria-label="Cancel reply" onClick={() => { setTarget(null); setBody('') }}><X size={13} /></button></small>}
        <div>{['❤️', '🔥', '😂', '😍', '👏', '🙌'].map((x) => <button type="button" key={x} onClick={() => setBody((b) => b + x)}>{x}</button>)}</div>
        <div>
          <EmojiField grow><input ref={input} aria-label="Add a comment" placeholder="Add a comment…" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} /></EmojiField>
          <button className="rc-send" aria-label="Post comment" disabled={!body.trim() || sending}><SendHorizontal size={18} /></button>
        </div>
      </form>
    </aside>
  )
}
