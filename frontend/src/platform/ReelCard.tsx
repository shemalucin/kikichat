import { useEffect, useRef, useState } from 'react'
import { Heart, MessageCircle, Play } from 'lucide-react'
import { avatarOf, mediaOf, nameOf, type Post } from './data'
import { openPost } from './route'
import { VerifiedName } from './VerifiedBadge'

interface ReelCardProps {
  post: Post
  me: string
}

export function ReelCard({ post }: ReelCardProps) {
  const media = mediaOf(post)
  const videoRef = useRef<HTMLVideoElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [isPlaying, setIsPlaying] = useState(false)

  const likes = post.likes?.length || 0
  const comments = post.comments?.length || 0

  // A Reel plays only when clicked. Scrolling it off screen stops it.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) videoRef.current?.pause() }, { threshold: 0.5 })
    if (cardRef.current) observer.observe(cardRef.current)
    return () => observer.disconnect()
  }, [])

  const toggle = () => {
    const video = videoRef.current
    if (!video) return openPost(post.id)
    if (!video.paused) return video.pause()
    document.querySelectorAll<HTMLVideoElement>('.reel-video').forEach((other) => other.pause())
    video.muted = false
    void video.play().catch(() => setIsPlaying(false))
  }

  const formatNumber = (num: number) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`
    return num.toString()
  }

  return (
    <div
      ref={cardRef}
      className="reel-card"
      role="button"
      tabIndex={0}
      onClick={toggle}
      onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); toggle() } }}
      aria-label={`${isPlaying ? 'Pause' : 'Play'} Reel by ${nameOf(post.profiles)}`}
    >
      <div className="reel-thumbnail">
        {media.kind === 'video' ? (
          <>
            {media.poster && <img src={media.poster} alt="" className={`reel-poster ${isPlaying ? 'hidden' : ''}`} />}
            <video
              ref={videoRef}
              src={media.src}
              playsInline
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              loop
              preload={media.poster ? 'none' : 'metadata'}
              className={`reel-video ${isPlaying || !media.poster ? 'visible' : 'hidden'}`}
            />
          </>
        ) : (
          <img src={media.kind === 'image' ? media.src : ('poster' in media ? media.poster : '') || ''} alt="" className="reel-poster" />
        )}
        {!isPlaying && media.kind === 'video' && (
          <div className="reel-play-indicator">
            <Play size={32} fill="white" />
          </div>
        )}
      </div>

      {/* Bottom overlay with creator info and stats */}
      <div className="reel-overlay">
        <div className="reel-creator">
          <img src={avatarOf(post.profiles)} alt="" className="reel-avatar" />
          <div className="reel-creator-info">
            <span className="reel-username"><VerifiedName userId={post.user_id}>@{post.profiles?.username}</VerifiedName></span>
            <span className="reel-fullname">{nameOf(post.profiles)}</span>
          </div>
        </div>

        <div className="reel-stats">
          <span>
            <Heart size={14} />
            {formatNumber(likes)}
          </span>
          <span>
            <MessageCircle size={14} />
            {formatNumber(comments)}
          </span>
        </div>
      </div>

    </div>
  )
}
