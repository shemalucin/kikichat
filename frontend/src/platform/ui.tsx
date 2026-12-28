import { useEffect, useRef, useState } from 'react'
import { Heart, Image as ImageIcon, Link2, Play } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { PostAudioBadge } from './PostAudioBadge'
import { avatarOf, mediaOf, nameOf, notifyChange, onChange, type Post, type Profile } from './data'
import { href } from './route'

export function FollowButton({ me, userId, label = 'Follow', className = '' }: { me: string; userId: string; label?: string; className?: string }) {
  const toast = useToast()
  const [following, setFollowing] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    const load = () => supabase.from('follows').select('follower_id').eq('follower_id', me).eq('following_id', userId).maybeSingle()
      .then(({ data }) => { if (live) setFollowing(Boolean(data)) })
    load()
    const stop = onChange(load)
    return () => { live = false; stop() }
  }, [me, userId])

  if (userId === me) return null
  const toggle = async () => {
    setBusy(true)
    const { error, data } = following
      ? await supabase.from('follows').delete().eq('follower_id', me).eq('following_id', userId)
      : await supabase.from('follows').insert({ follower_id: me, following_id: userId }).select('follower_id').maybeSingle()
    setBusy(false)
    if (error || (!following && !data)) return toast('error', error?.message === 'daily_follow_limit' || error?.code === 'P0001' || !data ? 'You are not allowed to follow more than 10 users per day.' : 'Could not update follow.')
    setFollowing(!following)
    notifyChange()
  }
  return (
    <button className={`follow-button ${className} ${following ? 'following' : ''}`} disabled={busy || following === null} onClick={toggle}>
      {following ? 'Following' : label}
    </button>
  )
}

export function PersonRow({ me, person }: { me: string; person: Profile }) {
  return (
    <div className="person-row">
      <a href={href('u', person.username)}>
        <img src={avatarOf(person)} alt="" />
        <span><strong>{nameOf(person)}</strong><small>@{person.username}</small></span>
      </a>
      <FollowButton me={me} userId={person.id} />
    </div>
  )
}

/** A still preview of a post. It fills its box and crops instead of stretching. */
export function Thumb({ post }: { post: Post }) {
  const media = mediaOf(post)
  const video = media.kind === 'video' || media.kind === 'embed'
  const videoRef = useRef<HTMLVideoElement>(null)
  const [isHovered, setIsHovered] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)

  const handleMouseEnter = () => {
    setIsHovered(true)
    if (videoRef.current && media.kind === 'video') {
      videoRef.current.currentTime = 0
    }
  }

  const handleMouseLeave = () => {
    setIsHovered(false)
    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.currentTime = 0
      setIsPlaying(false)
    }
  }

  const likes = post.likes?.length || 0
  const comments = post.comments?.length || 0

  return (
    <span
      className={`thumb ${isHovered ? 'thumb-hovered' : ''}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {media.kind === 'image' ? <img src={media.src} alt="" loading="lazy" />
        : video && media.poster ? (
          <>
            <img src={media.poster} alt="" loading="lazy" className={isPlaying ? 'hidden' : ''} />
            {media.kind === 'video' && (
              <video
                ref={videoRef}
                src={media.src}
                muted
                playsInline
                loop
                preload="none"
                className={`thumb-video ${isPlaying ? 'visible' : 'hidden'}`}
              />
            )}
          </>
        )
        // Videos uploaded before thumbnails existed show their first frame.
        : media.kind === 'video' ? <video src={`${media.src}#t=0.1`} muted playsInline preload="metadata" />
        : post.media_type === 'text' ? <span className="thumb-blank thumb-text">{post.caption.slice(0, 80)}</span>
        : <span className="thumb-blank">{media.kind === 'link' ? <Link2 /> : video ? <Play /> : <ImageIcon />}</span>}
      {video && !isPlaying && <Play className="thumb-play" fill="currentColor" aria-label="Video" />}
      {isHovered && (media.kind === 'video' || media.kind === 'embed') && (
        <div className="thumb-overlay">
          <div className="thumb-stats">
            <span><Heart size={14} />{likes.toLocaleString()}</span>
            <span>{comments} comments</span>
          </div>
        </div>
      )}
    </span>
  )
}

export function PostGrid({ posts }: { posts: Post[] }) {
  return (
    <div className="post-grid">
      {posts.map((post) => (
        <div className="post-grid-item" key={post.id}>
          <div className="post-grid-thumb">
            <a href={href('p', post.id)} aria-label={post.caption || `Post by ${nameOf(post.profiles)}`}><Thumb post={post} /></a>
            <PostAudioBadge post={post} />
          </div>
          <a className="grid-caption" href={href('p', post.id)}>{post.caption || `@${post.profiles?.username}`}</a>
        </div>
      ))}
    </div>
  )
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return <div className="empty-state"><h3>{title}</h3>{text && <p>{text}</p>}</div>
}
