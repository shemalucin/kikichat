import { useEffect, useRef, useState } from 'react'
import { Music2, Pause, Play } from 'lucide-react'
import type { Post } from './data'
import { notifyPostAudioPlay, notifyPostAudioStop } from './postAudioAutoplay'
import './post-audio.css'
import { useAudioUrl } from './useAudioUrl'

function time(seconds: number) {
  const value = Math.max(0, Math.floor(seconds))
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`
}

export function PostAudio({ post }: { post: Post }) {
  const url = useAudioUrl(post)
  if (!post.audio_track_id || !url) return null
  return <PostAudioPlayer post={{ ...post, audio_stream_url: url }} />
}

function PostAudioPlayer({ post }: { post: Post }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(post.audio_clip_start_time ?? 0)
  const [error, setError] = useState(false)
  const start = post.audio_clip_start_time ?? 0
  const duration = post.audio_clip_duration ?? 15
  const end = start + duration

  useEffect(() => {
    const audio = audioRef.current
    const onOtherAudio = (event: Event) => {
      const active = (event as CustomEvent<HTMLAudioElement>).detail
      if (active !== audioRef.current) {
        audioRef.current?.pause()
        setPlaying(false)
      }
    }
    window.addEventListener('kikichat:audio-play', onOtherAudio)
    return () => {
      window.removeEventListener('kikichat:audio-play', onOtherAudio)
      audio?.pause()
      if (audio) notifyPostAudioStop(audio)
    }
  }, [])

  const toggle = async () => {
    const audio = audioRef.current
    if (!audio) return
    setError(false)
    if (playing) {
      audio.pause()
      setPlaying(false)
      notifyPostAudioStop(audio)
      return
    }
    if (audio.currentTime < start || audio.currentTime >= end) audio.currentTime = start
    notifyPostAudioPlay(audio)
    try {
      await audio.play()
      setPlaying(!audio.paused)
    } catch {
      setError(true)
    }
  }

  return (
    <div className="post-audio-player">
      {post.audio_artwork_url ? <img src={post.audio_artwork_url} alt="" /> : <span className="post-audio-placeholder"><Music2 size={17} /></span>}
      <button type="button" className="post-audio-toggle" aria-label={`${playing ? 'Pause' : 'Play'} ${post.audio_title || 'audio'}`} onClick={toggle}>
        {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
      </button>
      <div className="post-audio-copy">
        <strong>{post.audio_title}</strong>
        <span>{post.audio_artist}</span>
        <div className="post-audio-progress"><i style={{ width: `${Math.max(0, Math.min(100, (current - start) / duration * 100))}%` }} /></div>
      </div>
      <small>{time(current)} / {time(end)}</small>
      <audio ref={audioRef} src={post.audio_stream_url ?? undefined} preload="none"
        onLoadedMetadata={event => { event.currentTarget.currentTime = start }}
        onTimeUpdate={event => {
          const value = event.currentTarget.currentTime
          if (value >= end) {
            event.currentTarget.pause()
            setCurrent(end)
            setPlaying(false)
            notifyPostAudioStop(event.currentTarget)
          } else setCurrent(value)
        }}
        onEnded={() => setPlaying(false)}
        onError={() => { if (playing) { setPlaying(false); setError(true); if (audioRef.current) notifyPostAudioStop(audioRef.current) } }} />
      {error && <span className="post-audio-error" role="alert">Audio unavailable</span>}
    </div>
  )
}
