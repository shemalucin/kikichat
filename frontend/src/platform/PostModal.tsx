import { useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { suspendAutoplay } from './AutoplayVideo'
import { Comments } from './Comments'
import { mediaOf, POST_FIELDS, recordView, type Post } from './data'
import { PostActions, PostHeader, PostMedia } from './PostCard'
import { suspendPostAudioAutoplay } from './postAudioAutoplay'
import { PostAudio } from './PostAudio'
import { closePost } from './route'
import { Empty } from './ui'

export function PostModal({ id, me, focus }: { id: string; me: string; focus?: string }) {
  const [post, setPost] = useState<Post | null>()

  const load = useCallback(async () => {
    const { data } = await supabase.from('posts').select(POST_FIELDS).eq('id', id).maybeSingle()
    setPost(data as unknown as Post | null)
  }, [id])

  useEffect(() => {
    load()
    const channel = supabase.channel(`post-views-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'posts', filter: `id=eq.${id}` }, load)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [id, load])

  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') closePost() }
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    suspendAutoplay(true)
    suspendPostAudioAutoplay(true)
    window.addEventListener('keydown', key)
    return () => {
      document.body.style.overflow = overflow
      suspendAutoplay(false)
      suspendPostAudioAutoplay(false)
      window.removeEventListener('keydown', key)
    }
  }, [])

  // Opening a post counts as a view for all media types
  useEffect(() => { if (post) recordView(id, 'post') }, [post, id])

  const kind = post ? mediaOf(post).kind : 'none'

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Post" onMouseDown={(event) => { if (event.target === event.currentTarget) closePost() }}>
      <button className="modal-close" aria-label="Close" onClick={closePost}><X size={22} /></button>
      {!post ? (
        <div className="modal-card single">{post === null ? <Empty title="Post not found" text="It may have been deleted." /> : <p className="muted">Loading post…</p>}</div>
      ) : (
        <div className={"modal-card wallpaper-surface wp-" + (post.wallpaper_id || "black") + " " + (kind === "none" ? "single" : "") + (focus ? " to-comment" : "")} key={post.id}>
          {kind !== 'none' && <div className="modal-media"><PostMedia post={post} inModal me={me} /></div>}
          <div className="modal-side">
            <PostHeader post={post} me={me} onDeleted={closePost} />
            {post.caption && <p className="post-caption">{post.caption}</p>}
            <PostAudio post={post} />
            <PostActions post={post} me={me} onComment={() => document.querySelector<HTMLInputElement>('.modal .comment-compose input')?.focus()} />
            <Comments post={post} me={me} focus={focus} />
          </div>
        </div>
      )}
    </div>
  )
}
