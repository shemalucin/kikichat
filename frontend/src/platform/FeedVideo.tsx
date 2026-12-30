import { Heart, Loader2, Play, RotateCw, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

type Props = {
  src: string
  poster?: string | null
  alt: string
  /** Double-tap / double-click like. */
  onLike: () => void
  /** Reports the video's natural aspect ratio once known. */
  onRatio?: (ratio: number) => void
  /** Called once the clip has been watched for three seconds (view counting). */
  onWatched?: () => void
}

/**
 * In-feed video player: muted autoplay while the card is on screen, pause when it leaves,
 * tap to play or pause, mute toggle, looping, buffering and error states.
 */
export function FeedVideo({ src, poster, alt, onLike, onRatio, onWatched }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(true)
  const [buffering, setBuffering] = useState(false)
  const [failed, setFailed] = useState(false)
  const [burst, setBurst] = useState(0)
  const mutedRef = useRef(true)
  const inView = useRef(false)
  const userPaused = useRef(false)
  const watched = useRef(false)
  const lastTap = useRef(0)

  useEffect(() => {
    mutedRef.current = muted
    if (videoRef.current) videoRef.current.muted = muted
  }, [muted])

  const play = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = mutedRef.current
    const attempt = video.play()
    if (attempt) attempt.catch(() => { /* Autoplay may need a tap; the play button stays visible. */ })
  }, [])

  // Play while mostly on screen, pause the moment the card leaves the viewport.
  useEffect(() => {
    const wrap = wrapRef.current
    const video = videoRef.current
    if (!wrap || !video) return
    if (typeof IntersectionObserver === 'undefined') {
      inView.current = true
      play()
      return
    }
    const observer = new IntersectionObserver(([entry]) => {
      // Buffer as soon as a clip appears, so a tap starts it at once.
      if (entry.isIntersecting) video.preload = 'auto'
      inView.current = entry.isIntersecting && entry.intersectionRatio >= 0.6
      if (inView.current) { if (!userPaused.current) play() }
      else video.pause()
    }, { threshold: [0, 0.6] })
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [play])

  // Stop a clip that is playing when the page or another video takes over.
  useEffect(() => {
    const video = videoRef.current
    return () => { video?.pause() }
  }, [])

  // Catch a load failure that happened before React attached its listener.
  useEffect(() => {
    if (videoRef.current?.error) setFailed(true)
  }, [src])

  const togglePlayback = () => {
    const video = videoRef.current
    if (!video || failed) return
    if (video.paused) { userPaused.current = false; play() }
    else { userPaused.current = true; video.pause() }
  }

  const like = () => {
    onLike()
    setBurst((count) => count + 1)
  }

  const retry = () => {
    const video = videoRef.current
    if (!video) return
    setFailed(false)
    setBuffering(true)
    userPaused.current = false
    video.load()
    play()
  }

  return (
    <div ref={wrapRef} className="vp-video" role="group" aria-label={alt}>
      {!failed && (
        <video
          ref={videoRef}
          src={src}
          poster={poster ?? undefined}
          muted
          playsInline
          loop
          preload="metadata"
          aria-label={alt}
          onClick={togglePlayback}
          onDoubleClick={(event) => { event.preventDefault(); like() }}
          onTouchEnd={() => {
            const now = Date.now()
            if (now - lastTap.current < 300) like()
            lastTap.current = now
          }}
          onLoadedMetadata={(event) => {
            const video = event.currentTarget
            if (video.videoWidth && video.videoHeight) onRatio?.(video.videoWidth / video.videoHeight)
          }}
          onPlay={(event) => {
            // One feed video at a time: pause any other visible clip.
            document.querySelectorAll<HTMLVideoElement>('.vp-card video, .carousel-shell video').forEach((other) => {
              if (other !== event.currentTarget) other.pause()
            })
            setPlaying(true)
            setBuffering(false)
            setFailed(false)
          }}
          onPause={() => setPlaying(false)}
          onWaiting={() => setBuffering(true)}
          onCanPlay={() => setBuffering(false)}
          onPlaying={() => { setBuffering(false); setFailed(false) }}
          onTimeUpdate={(event) => {
            if (watched.current) return
            const video = event.currentTarget
            const duration = Number.isFinite(video.duration) ? video.duration : 0
            if (video.currentTime >= Math.min(3, duration * 0.9)) {
              watched.current = true
              onWatched?.()
            }
          }}
          onError={() => { setFailed(true); setBuffering(false); setPlaying(false) }}
        />
      )}

      {failed && (
        <div className="vp-error" role="alert">
          <strong>This video couldn’t be played</strong>
          <span>Check your connection and try again.</span>
          <button type="button" onClick={retry}><RotateCw size={14} aria-hidden="true" /> Retry</button>
        </div>
      )}

      {!failed && buffering && (
        <span className="vp-spinner" role="status" aria-label="Loading video">
          <Loader2 size={30} aria-hidden="true" />
        </span>
      )}

      {!failed && !playing && !buffering && (
        <span className="vp-center-play" aria-hidden="true">
          <span><Play size={28} fill="currentColor" /></span>
        </span>
      )}

      {!failed && (
        <button
          type="button"
          className="vp-mute"
          aria-label={muted ? 'Unmute video' : 'Mute video'}
          aria-pressed={!muted}
          onClick={(event) => { event.stopPropagation(); setMuted((value) => !value) }}
        >
          {muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
        </button>
      )}

      {burst > 0 && <Heart key={burst} className="vp-heart-burst" size={88} fill="currentColor" aria-hidden="true" />}
    </div>
  )
}
