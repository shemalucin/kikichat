import { RichText } from '../../emoji/RichText'
import { EmojiField } from '../../emoji/EmojiField'
import { useEffect, useRef, useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { avatarOf, timeAgo, type Profile } from '../data'
import { VerifiedName } from '../VerifiedBadge'

export type Comment = { id: string; user_id: string; body: string; created_at: string; author: Profile }
type Props = { me: string; mine: boolean; comments: Comment[] | null; failed: boolean; reload: () => Promise<void>; post: (body: string) => Promise<boolean>; close: () => void }

export function StoryComments({ me, mine, comments, failed, reload, post, close }: Props) {
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [doomed, setDoomed] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const count = comments?.length ?? 0

  useEffect(() => {
    void reload()
    const timer = window.setInterval(() => void reload(), 8000)
    return () => window.clearInterval(timer)
  }, [reload])
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [count])

  const submit = async () => {
    const body = draft.trim()
    if (!body || busy) return
    setBusy(true)
    if (await post(body)) setDraft('')
    setBusy(false)
  }
  const remove = async (id: string) => {
    if (doomed !== id) return setDoomed(id)
    await supabase.from('story_comments').delete().eq('id', id)
    await reload()
  }

  return (
    <div className="ks-cm" role="dialog" aria-label="Comments">
      <header><b>Comments · {count}</b><button aria-label="Close comments" onClick={close}><X size={20} /></button></header>
      <div className="ks-cm-list">
        {failed && <p>Comments could not load. <button onClick={() => void reload()}>Try again</button></p>}
        {!failed && !comments && <p>Loading comments…</p>}
        {!failed && comments && !count && <p>No comments yet. Start the conversation.</p>}
        {comments?.map((c) => <article key={c.id}>
          <img src={avatarOf(c.author)} alt="" />
          <div>
            <b><VerifiedName userId={c.author.id}>@{c.author.username}</VerifiedName></b> <small>{timeAgo(c.created_at)}</small>
            <p><RichText text={c.body}/></p>
            <button onClick={() => { setDraft(`@${c.author.username} `); input.current?.focus() }}>Reply</button>
          </div>
          {(mine || c.user_id === me) && <button aria-label="Delete comment" onClick={() => void remove(c.id)}>{doomed === c.id ? 'Delete?' : <Trash2 size={15} />}</button>}
        </article>)}
        <div ref={end} />
      </div>
      <div className="ks-cm-emoji">{['❤️', '🔥', '😂', '😍', '👏', '😮'].map((x) => <button key={x} onClick={() => setDraft((d) => (d + x).slice(0, 500))}>{x}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <EmojiField grow><input ref={input} aria-label="Add a comment" placeholder="Add a comment…" maxLength={500} value={draft} onChange={(e) => setDraft(e.target.value)} /></EmojiField>
        <button disabled={busy || !draft.trim()}>{busy ? 'Posting…' : 'Post'}</button>
      </form>
    </div>
  )
}
