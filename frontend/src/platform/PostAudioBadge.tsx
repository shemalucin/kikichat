import { useEffect, useRef, useState } from 'react'
import { Music2, Volume2, VolumeX } from 'lucide-react'
import type { Post } from './data'
import { notifyPostAudioPlay, observePostAudio } from './postAudioAutoplay'
import './post-audio.css'
import { useAudioUrl } from './useAudioUrl'

export function PostAudioBadge({ post }: { post: Post }) {
  const url = useAudioUrl(post)
  if (!post.audio_track_id || !url) return null
  return <PostAudioBadgePlayer post={{ ...post, audio_stream_url: url }} />
}

function PostAudioBadgePlayer({ post }: { post: Post }) {
  const targetRef = useRef<HTMLDivElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const [muted, setMuted] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(false)
  const start = post.audio_clip_start_time ?? 0
  const end = start + (post.audio_clip_duration ?? 15)

  useEffect(() => {
    const target = targetRef.current
    const audio = audioRef.current
    if (!target || !audio) return
    return observePostAudio({ target, audio, ratio: 0, setPlaying, setError, start, end })
  }, [end, start])

  useEffect(() => () => audioRef.current?.pause(), [])

  const toggleMute = async () => {
    const audio = audioRef.current
    if (!audio) return
    const nextMuted = !audio.muted
    audio.muted = nextMuted
    setMuted(nextMuted)
    setError(false)
    if (nextMuted || !audio.paused) return
    if (audio.currentTime < start || audio.currentTime >= end) audio.currentTime = start
    notifyPostAudioPlay(audio)
    try {
      await audio.play()
      setPlaying(!audio.paused)
    } catch (caught) {
      setPlaying(false)
      if (!(caught instanceof DOMException && caught.name === 'AbortError')) setError(true)
    }
  }

  return (
    <div className="post-audio-badge-layer" ref={targetRef}>
      <div className="post-audio-badge" title={error ? 'Audio unavailable' : `${post.audio_title} · ${post.audio_artist}`}>
        {post.audio_artwork_url === '' ? null : post.audio_artwork_url
          ? <img className="post-audio-badge-artwork" src={post.audio_artwork_url} alt="" />
          : <span className="post-audio-badge-artwork post-audio-placeholder"><Music2 size={14} /></span>}
        <span className="post-audio-badge-copy">
          <strong>{post.audio_title}</strong>
          <small>{error ? 'Audio unavailable' : post.audio_artist}</small>
        </span>
        {playing && <span className="post-audio-badge-eq" aria-hidden="true"><i /><i /><i /></span>}
        <button type="button" className="post-audio-badge-mute" aria-label={muted ? 'Unmute song' : 'Mute song'} aria-pressed={!muted} onClick={toggleMute}>
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
      </div>
      <audio ref={audioRef} src={post.audio_stream_url ?? undefined} muted={muted} preload="none"
        onLoadedMetadata={event => { event.currentTarget.currentTime = start }}
        onTimeUpdate={event => {
          const audio = event.currentTarget
          if (audio.currentTime >= end) audio.currentTime = start
        }}
        onEnded={() => setPlaying(false)}
        onError={() => { setPlaying(false); setError(true) }} />
    </div>
  )
}
