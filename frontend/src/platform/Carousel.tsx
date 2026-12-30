import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

// So a post opened from the feed starts on the photo the reader was looking at.
const lastSlide = new Map<string, number>()
const imageFrameRatio = (width: number, height: number) => width > 0 && height > 0 ? Math.max(4 / 5, Math.min(1.91, width / height)) : 4 / 5

const smooth = () =>
  document.documentElement.dataset.motion !== 'false' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function Carousel({ id, images, alt, onOpen, keyboard }: {
  id: string
  images: string[]
  alt: string
  onOpen?: () => void
  /** Listen for the arrow keys on the whole page (for the open post). */
  keyboard?: boolean
}) {
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(() => Math.min(lastSlide.get(id) ?? 0, images.length - 1))
  const [frameRatio, setFrameRatio] = useState(4 / 5)
  /** Where an arrow press is heading, so quick repeat presses each move one further. */
  const target = useRef<number | null>(null)

  useLayoutEffect(() => {
    const element = track.current
    if (element) element.scrollLeft = (lastSlide.get(id) ?? 0) * element.clientWidth
  }, [id])

  const show = (next: number) => {
    const element = track.current
    if (!element) return
    const clamped = Math.max(0, Math.min(images.length - 1, next))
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
    <div className="media-frame carousel image-carousel" style={{ aspectRatio: frameRatio }} role="group" aria-roledescription="carousel" aria-label={`${images.length} photos`}
      onKeyDown={keyboard ? undefined : onArrowKey}>
      {/* A swipe or a manual scroll cancels any arrow press still in progress. */}
      <div className="carousel-track" ref={track} tabIndex={0} onScroll={onScroll}
        onPointerDown={() => { target.current = null }} onWheel={() => { target.current = null }}>
        {images.map((src, i) => (
          <div className="carousel-slide" key={src}>
            <img src={src} alt={`${alt || 'Photo'} (${i + 1} of ${images.length})`} loading="lazy" draggable={false} onLoad={(event) => { if (i === 0) setFrameRatio(imageFrameRatio(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)) }} onClick={onOpen} />
          </div>
        ))}
      </div>
      <span className="carousel-count" aria-live="polite">{index + 1}/{images.length}</span>
      {index > 0 && (
        <button type="button" className="carousel-arrow prev" aria-label="Previous photo" onClick={() => step(-1)}><ChevronLeft size={20} /></button>
      )}
      {index < images.length - 1 && (
        <button type="button" className="carousel-arrow next" aria-label="Next photo" onClick={() => step(1)}><ChevronRight size={20} /></button>
      )}
      <div className="carousel-dots" aria-hidden="true">
        {images.map((src, i) => <i key={src} className={i === index ? 'active' : ''} />)}
      </div>
    </div>
  )
}
