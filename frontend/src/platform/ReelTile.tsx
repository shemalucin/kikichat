import { useState } from 'react'
import { Heart, Play } from 'lucide-react'
import { avatarOf, mediaOf, type Post } from './data'
import './spotlight.css'

const short = (n: number) => Intl.NumberFormat('en', { notation: 'compact' }).format(n)

export function ReelTile({ post, open }: { post: Post; open: (id: string) => void }) {
  const media = mediaOf(post)
  const [length, setLength] = useState(0)
  return (
    <button className="sp-card" onClick={() => open(post.id)} aria-label={`Watch Reel by ${post.profiles.username}`}>
      {media.kind === 'video' ? <video src={`${media.src}#t=0.1`} poster={media.poster ?? undefined} preload="metadata" muted playsInline onLoadedMetadata={(e) => setLength(e.currentTarget.duration)} />
        : media.kind === 'embed' && media.poster && <img className="sp-poster" src={media.poster} alt="" loading="lazy" />}
      <span className="sp-play"><Play fill="currentColor" /></span>
      <span className="sp-user"><img src={avatarOf(post.profiles)} alt="" />@{post.profiles.username}</span>
      <span className="sp-foot">
        <span><Heart size={15} />{short(post.likes.length)}</span>
        {length > 0 && Number.isFinite(length) && <time>{Math.floor(length / 60)}:{String(Math.floor(length % 60)).padStart(2, '0')}</time>}
      </span>
    </button>
  )
}
