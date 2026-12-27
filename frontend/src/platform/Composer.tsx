import { EmojiField } from '../emoji/EmojiField'
import { useState } from 'react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { notifyChange } from './data'

export function Composer({ me }: { me: string }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const publish = async () => {
    const caption = text.trim()
    if (!caption || busy) return
    setBusy(true)
    const { error } = await supabase.from('posts').insert({ user_id: me, caption, media_type: 'text' })
    setBusy(false)
    // The draft stays in the box if publishing fails.
    if (error) return toast('error', error.code === '23514' ? 'Text posts need the latest database migration.' : 'Could not publish your post.')
    setText('')
    toast('success', 'Posted.')
    notifyChange()
  }

  return (
    <div className="composer-text">
      <EmojiField><textarea className="field" aria-label="Write a post" placeholder="What's on your mind?" rows={text.includes('\n') || text.length > 60 ? 4 : 1} maxLength={2000}
        value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) publish() }} /></EmojiField>
      {text && <small className="muted">{text.length}/2000</small>}
      <button type="button" className="primary-button" disabled={!text.trim() || busy} onClick={publish}>{busy ? 'Posting…' : 'Post'}</button>
    </div>
  )
}
