import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export type GalleryItem = { type: 'image' | 'video'; src: string; poster?: string | null }

// So a post opened from the feed starts on the photo the reader was looking at.
const lastSlide = new Map<string, number>()

const smooth = () =>
  document.documentElement.dataset.motion !== 'false' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Horizontal swipeable gallery for posts with several photos or videos. */
export function Carousel({ id, items, alt, onOpen, keyboard }: {
  id: string
  items: GalleryItem[]
  alt: string
  onOpen?: () => void
  /** Listen for the arrow keys on the whole page (for the open post). */
  keyboard?: boolean
}) {
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(() => Math.min(lastSlide.get(id) ?? 0, items.length - 1))
  /** Where an arrow press is heading, so quick repeat presses each move one further. */
  const target = useRef<number | null>(null)

  useLayoutEffect(() => {
    const element = track.current
    if (element) element.scrollLeft = (lastSlide.get(id) ?? 0) * element.clientWidth
  }, [id])

  // Only the media in view may play.
  useEffect(() => {
    const element = track.current
    if (!element) return
    element.querySelectorAll('video').forEach((video, i) => { if (i !== index) video.pause() })
  }, [index])

  const show = (next: number) => {
    const element = track.current
    if (!element) return
    const clamped = Math.max(0, Math.min(items.length - 1, next))
    target.current = clamped
    element.scrollTo({ left: clamped * element.clientWidth, behavior: smooth() ? 'smooth' : 'auto' })
  }
  const step = (by: number) => show((target.current ?? index) + by)

  const onScroll = () => {
    const element = track.current
    if (!element || !element.clientWidth) return
    const position = element.scrollLeft / element.clientWidth
    const nearest = Math.round(position)
    if (target.current !== null && Math.abs(position - target.current) < 0.02) target.current = null
    setIndex(nearest)
    lastSlide.set(id, nearest)
  }

  const onArrowKey = (event: { key: string; preventDefault: () => void }) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    step(event.key === 'ArrowLeft' ? -1 : 1)
  }

  useEffect(() => {
    if (!keyboard) return
    const listen = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest('input, textarea, select')) return
      onArrowKey(event)
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  })

  return (
    <div className="carousel-shell">
      <div className="media-frame carousel" role="group" aria-roledescription="carousel"
        aria-label={`${items.length} ${items.some((item) => item.type === 'video') ? 'photos and videos' : 'photos'}`}
        onKeyDown={keyboard ? undefined : onArrowKey}>
        {/* A swipe or a manual scroll cancels any arrow press still in progress. */}
        <div className="carousel-track" ref={track} tabIndex={0} onScroll={onScroll}
          onPointerDown={() => { target.current = null }} onWheel={() => { target.current = null }}>
          {items.map((item, i) => (
            <div className="carousel-slide" key={`${item.src}-${i}`}>
              {item.type === 'video' ? (
                <video src={item.src} poster={item.poster ?? undefined} controls muted playsInline loop preload="metadata"
                  aria-label={`${alt || 'Video'} (${i + 1} of ${items.length})`} />
              ) : (
                <img src={item.src} alt={`${alt || 'Photo'} (${i + 1} of ${items.length})`} loading="lazy" draggable={false} onClick={onOpen} />
              )}
            </div>
          ))}
        </div>
        <span className="carousel-count" aria-live="polite">{index + 1}/{items.length}</span>
        {index > 0 && (
          <button type="button" className="carousel-arrow prev" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft size={20} /></button>
        )}
        {index < items.length - 1 && (
          <button type="button" className="carousel-arrow next" aria-label="Next" onClick={() => step(1)}><ChevronRight size={20} /></button>
        )}
      </div>
      <div className="carousel-dots" aria-hidden="true">
        {items.map((item, i) => <i key={`${item.src}-${i}`} className={i === index ? 'active' : ''} />)}
      </div>
    </div>
  )
}
