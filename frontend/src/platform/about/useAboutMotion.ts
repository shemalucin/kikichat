import { useEffect, useState, type CSSProperties } from 'react'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/** Inline style that staggers a [data-reveal] element by `ms` milliseconds. */
export const revealDelay = (ms: number) => ({ '--reveal-delay': `${ms}ms` }) as CSSProperties

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia(REDUCED_MOTION_QUERY).matches)

  useEffect(() => {
    const media = window.matchMedia(REDUCED_MOTION_QUERY)
    const onChange = () => setReduced(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  return reduced
}

/** Adds `.is-in` to every [data-reveal] element while it is on screen, so motion replays in both directions. */
export function useRevealObserver(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.about-page [data-reveal]'))
    if (typeof IntersectionObserver === 'undefined') {
      nodes.forEach((node) => node.classList.add('is-in'))
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          // Show at 8% visible, reset only once fully off screen (prevents edge flicker).
          if (entry.intersectionRatio >= 0.08) entry.target.classList.add('is-in')
          else if (!entry.isIntersecting) entry.target.classList.remove('is-in')
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: [0, 0.08] },
    )
    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [enabled])
}

/** Nudges [data-parallax] media as it crosses the viewport. The attribute value is the max travel in px. */
export function useAboutParallax(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.about-page [data-parallax]'))
    if (!nodes.length) return

    let frame = 0
    const update = () => {
      frame = 0
      const viewport = window.innerHeight
      const strengthScale = Math.min(1, window.innerWidth / 1100)
      for (const node of nodes) {
        const rect = node.getBoundingClientRect()
        if (rect.bottom < -200 || rect.top > viewport + 200) continue
        const strength = (Number(node.dataset.parallax) || 0) * strengthScale
        const relative = (rect.top + rect.height / 2 - viewport / 2) / viewport
        node.style.setProperty('--about-shift', `${(-relative * strength).toFixed(2)}px`)
      }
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
  }, [enabled])
}

/** Sets a page-specific title and description while the About page is open. */
export function useAboutDocumentMeta() {
  useEffect(() => {
    const previousTitle = document.title
    document.title = 'About KikiChat — Connect. Share. Belong.'

    const existing = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    const previousDescription = existing?.content
    const meta = existing ?? document.createElement('meta')
    if (!existing) {
      meta.name = 'description'
      document.head.appendChild(meta)
    }
    meta.content =
      'KikiChat brings conversations, creativity and community into one welcoming space. Meet the story, mission, people and vision behind the platform.'

    return () => {
      document.title = previousTitle
      if (existing) existing.content = previousDescription ?? ''
      else meta.remove()
    }
  }, [])
}
