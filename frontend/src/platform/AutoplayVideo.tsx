import { useEffect, useRef, useState, type VideoHTMLAttributes } from 'react'

/** Feed videos are intentionally click-to-play; scrolling never starts playback. */
export function suspendAutoplay(value: boolean) {
  if (value && typeof document !== 'undefined') {
    document.querySelectorAll<HTMLVideoElement>('.platform video').forEach((video) => video.pause())
  }
}

type Props = Omit<VideoHTMLAttributes<HTMLVideoElement>, 'src' | 'autoPlay' | 'muted'> & {
  src: string
}

export function AutoplayVideo({ src, className, controls = true, preload = 'none', onPlay, onPause, ...props }: Props) {
  const ref = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    const video = ref.current
    if (!video) return
    const handleError = () => {
      console.error('Video failed to load:', src)
      setError(true)
    }
    video.addEventListener('error', handleError)
    return () => {
      video.removeEventListener('error', handleError)
      video.pause()
    }
  }, [src])

  if (error) {
    return <div className="video-error" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#FFFFFF', fontSize: '14px', textAlign: 'center', padding: '20px' }}>Video unavailable</div>
  }

  return (
    <video
      {...props}
      ref={ref}
      src={src}
      className={className}
      controls={controls}
      muted
      playsInline
      preload={preload}
      onPlay={(event) => onPlay?.(event)}
      onPause={(event) => onPause?.(event)}
    />
  )
}
