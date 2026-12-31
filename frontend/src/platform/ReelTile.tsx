import { MessageCircle, Play, Video } from 'lucide-react'
import { mediaOf, type Post } from './data'
import './spotlight.css'

const short = (n: number) => Intl.NumberFormat('en', { notation: 'compact' }).format(n)

export function ReelTile({ post, open }: { post: Post; open: (id: string) => void }) {
  const media = mediaOf(post)
  const comments = post.comments.length + post.replies.length
  return (
    <button className="sp-card sp-grid-tile" onClick={() => open(post.id)} aria-label={`Watch video: ${short(post.likes.length)} likes and ${short(comments)} comments`}>
      {media.kind === 'video'
        ? <video src={`${media.src}#t=0.1`} poster={media.poster ?? undefined} preload="metadata" muted playsInline />
        : media.kind === 'embed' && media.poster
          ? <img className="sp-poster" src={media.poster} alt="" loading="lazy" />
          : <span className="sp-grid-fallback"><Play size={24} fill="currentColor" /></span>}
      <span className="sp-grid-type" aria-label="Video"><Video size={16} strokeWidth={2.3} /></span>
      <span className="sp-grid-hover-stats" aria-hidden="true">
        <span><Play size={17} fill="currentColor" /> <b>{short(post.views ?? 0)}</b></span>
        <span><MessageCircle size={17} fill="currentColor" /> <b>{short(comments)}</b></span>
      </span>
    </button>
  )
}
