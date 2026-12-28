import { useEffect, useRef, useState, type VideoHTMLAttributes } from 'react'
import { getPrefs } from './prefs'

const activeRatios = new Map<HTMLVideoElement, number>()
const minVisibleRatio = 0.35
let observer: IntersectionObserver | null = null
let activeVideo: HTMLVideoElement | null = null
let observedCount = 0
let suspended = false

/** Stops background videos while a post is open on top of the page. */
export function suspendAutoplay(value: boolean) {
  suspended = value
  if (value) activeVideo?.pause()
  else if (activeVideo && !document.hidden) play(activeVideo)
}

function play(video: HTMLVideoElement) {
  if (!getPrefs().autoplay) return
  video.muted = true
  video.playsInline = true
  void video.play().catch((error: unknown) => {
    if (error instanceof DOMException && ['AbortError', 'NotAllowedError'].includes(error.name)) return
    console.warn('Autoplay could not start for this video.', error)
  })
}

function selectVisibleVideo() {
  const next = [...activeRatios.entries()]
    .filter(([, ratio]) => ratio >= minVisibleRatio)
    .sort((a, b) => b[1] - a[1])[0]?.[0] ?? null

  if (next === activeVideo) return
  activeVideo?.pause()
  activeVideo = next
  if (activeVideo && !document.hidden && !suspended) play(activeVideo)
}

function handleVisibilityChange() {
  if (document.hidden) activeVideo?.pause()
  else if (activeVideo && !suspended) play(activeVideo)
}

function observeVideo(video: HTMLVideoElement) {
  if (!('IntersectionObserver' in window)) return () => {}

  if (!observer) {
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const element = entry.target as HTMLVideoElement
        if (entry.isIntersecting && entry.intersectionRatio >= minVisibleRatio) {
          activeRatios.set(element, entry.intersectionRatio)
        } else {
          activeRatios.delete(element)
        }
      }
      selectVisibleVideo()
    }, { threshold: [0, minVisibleRatio] })
  }

  if (observedCount === 0) document.addEventListener('visibilitychange', handleVisibilityChange)
  observedCount += 1
  activeRatios.set(video, 0)
  observer.observe(video)

  return () => {
    observer?.unobserve(video)
    activeRatios.delete(video)
    observedCount -= 1
    if (activeVideo === video) {
      activeVideo.pause()
      activeVideo = null
      selectVisibleVideo()
    }
    if (observedCount === 0) document.removeEventListener('visibilitychange', handleVisibilityChange)
  }
}

type Props = Omit<VideoHTMLAttributes<HTMLVideoElement>, 'src' | 'autoPlay' | 'muted'> & {
  src: string
}

export function AutoplayVideo({ src, className, controls = true, preload = 'none', ...props }: Props) {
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
    const stopObserving = observeVideo(video)
    // Start buffering shortly before the video scrolls into view.
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      near.disconnect()
      const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData
      if (!saver && video.readyState === 0) { video.preload = 'auto'; video.load() }
    }, { rootMargin: '500px 0px' })
    near.observe(video)
    return () => {
      near.disconnect()
      video.removeEventListener('error', handleError)
      stopObserving()
    }
  }, [src])

  if (error) {
    return (
      <div className="video-error" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#ff6b6b', fontSize: '14px', textAlign: 'center', padding: '20px' }}>
        Video unavailable
      </div>
    )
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
    />
  )
}
