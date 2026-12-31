import { Music2, Play } from 'lucide-react'
import { mediaOf, type Post } from './data'
import { href, openPost } from './route'
import './song-grid.css'

/** The post's own still (photo, or video poster) — never the song cover. */
function stillOf(post: Post): string | null {
  const media = mediaOf(post)
  if (media.kind === 'image') return media.src
  if (media.kind === 'video') return media.poster
  return null
}

/**
 * Songs section of a profile. Each card shows the song cover and, when the post has one,
 * the post's own image or video still too. The floating song badge used on the Posts grid
 * is intentionally left out here because the cover is already part of the card.
 */
export function SongGrid({ posts }: { posts: Post[] }) {
  return (
    <div className="song-grid">
      {posts.map((post) => {
        const still = stillOf(post)
        const artwork = post.audio_artwork_url
        const cover = still ?? artwork
        const title = post.audio_title || 'Untitled song'
        const label = `${title} by ${post.audio_artist || 'Unknown artist'}`
        return (
          <article className="song-card" key={post.id}>
            <button type="button" className="song-card-cover" aria-label={`Open ${label}`} onClick={() => openPost(post.id)}>
              {cover
                ? <img className="song-card-image" src={cover} alt="" loading="lazy" />
                : <span className="song-card-image song-card-placeholder"><Music2 size={26} aria-hidden="true" /></span>}
              {still && artwork && <img className="song-card-artwork" src={artwork} alt="" loading="lazy" />}
              <span className="song-card-play" aria-hidden="true"><Play size={18} fill="currentColor" /></span>
            </button>
            <div className="song-card-copy">
              <a href={href('p', post.id)}><strong>{title}</strong></a>
              <small>{post.audio_artist || 'Unknown artist'}</small>
            </div>
          </article>
        )
      })}
    </div>
  )
}
