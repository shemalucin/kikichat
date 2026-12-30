import { useEffect, useRef } from 'react'

/** Thin orange bar at the top of the page that tracks reading progress. */
export function ScrollProgress() {
  const bar = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const root = document.documentElement
      const max = root.scrollHeight - window.innerHeight
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
      bar.current?.style.setProperty('transform', `scaleX(${ratio.toFixed(4)})`)
    }
    const request = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', request, { passive: true })
    window.addEventListener('resize', request)
    return () => {
      window.removeEventListener('scroll', request)
      window.removeEventListener('resize', request)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <div className="about-progress" aria-hidden="true">
      <span ref={bar} />
    </div>
  )
}
