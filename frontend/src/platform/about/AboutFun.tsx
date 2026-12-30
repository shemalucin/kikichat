import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { revealDelay } from './useAboutMotion'

type FunnyClip = {
  src: string
  poster: string
  alt: string
  caption: string
}

const clips: FunnyClip[] = [
  {
    src: '/about/videos/laugh-phone.mp4',
    poster: '/about/videos/laugh-phone.webp',
    alt: 'A man laughing out loud at something on his phone',
    caption: 'Me at 2am: “just five more minutes on KikiChat.”',
  },
  {
    src: '/about/videos/laugh-squad.mp4',
    poster: '/about/videos/laugh-squad.webp',
    alt: 'Friends laughing together on a bus',
    caption: 'Friday-night energy, with the best people.',
  },
  {
    src: '/about/videos/laugh-call.mp4',
    poster: '/about/videos/laugh-call.webp',
    alt: 'A woman laughing during a video call on her phone',
    caption: 'When the group call starts and nobody remembers why.',
  },
  {
    src: '/about/videos/laugh-burst.mp4',
    poster: '/about/videos/laugh-burst.webp',
    alt: 'A woman bursting into infectious laughter',
    caption: 'When the whole group chat replies at the same time.',
  },
]

function ClipCard({ clip, index }: { clip: FunnyClip; index: number }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const cardRef = useRef<HTMLElement>(null)
  const [playing, setPlaying] = useState(false)
  const pausedByUser = useRef(false)

  useEffect(() => {
    const video = videoRef.current
    const card = cardRef.current
    if (!video || !card || typeof IntersectionObserver === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    video.muted = true
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) video.pause()
        else if (entry.intersectionRatio >= 0.45 && !pausedByUser.current) void video.play().catch(() => undefined)
      },
      { threshold: [0, 0.45] },
    )
    observer.observe(card)
    // Start buffering shortly before the card arrives.
    const loader = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      video.preload = 'auto'
      loader.disconnect()
    }, { rootMargin: '300px 0px' })
    loader.observe(card)
    return () => {
      observer.disconnect()
      loader.disconnect()
      video.pause()
    }
  }, [])

  const togglePlayback = () => {
    const video = videoRef.current
    if (!video) return
    pausedByUser.current = !video.paused
    if (video.paused) void video.play().catch(() => undefined)
    else video.pause()
  }

  return (
    <article ref={cardRef} className="about-clip" data-reveal style={revealDelay(60 + (index % 2) * 100)}>
      <div className="about-clip-media" data-parallax="10">
        <video
          ref={videoRef}
          src={clip.src}
          poster={clip.poster}
          width={960}
          height={540}
          muted
          loop
          playsInline
          preload="none"
          onError={(event) => {
            // Optional backup copy (CDN or Supabase Storage) if the local file fails.
            const video = event.currentTarget
            const backup = import.meta.env.VITE_ABOUT_MEDIA_URL
            if (!backup || video.dataset.backup) return
            video.dataset.backup = 'yes'
            video.src = backup.replace(/\/$/, '') + clip.src.replace('/about', '')
          }}
          aria-label={clip.alt}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
        <button
          type="button"
          className="about-clip-toggle"
          onClick={togglePlayback}
          aria-label={playing ? `Pause clip: ${clip.alt}` : `Play clip: ${clip.alt}`}
        >
          <span className="about-clip-toggle-icon" aria-hidden="true">
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </span>
        </button>
        <span className="about-clip-badge" aria-hidden="true">
          {playing ? 'Playing' : 'Paused'}
        </span>
      </div>
      <p className="about-clip-caption">{clip.caption}</p>
    </article>
  )
}

export function AboutFun() {
  return (
    <section className="about-section about-fun" id="fun" aria-labelledby="about-fun-title">
      <div className="about-inner">
        <div className="about-section-head">
          <div>
            <p className="about-kicker" data-reveal>
              04 · The fun side
            </p>
            <h2 id="about-fun-title" data-reveal style={revealDelay(60)}>
              Warning: may cause <em>spontaneous laughter.</em>
            </h2>
          </div>
          <p className="about-section-intro" data-reveal style={revealDelay(140)}>
            Connecting is serious business — but it should never feel like it. Here are a few feel-good moments, on
            us.
          </p>
        </div>

        <div className="about-clip-grid">
          {clips.map((clip, index) => (
            <ClipCard key={clip.src} clip={clip} index={index} />
          ))}
        </div>

        <p className="about-clip-credit">
          Fun clips courtesy of <a href="https://mixkit.co" target="_blank" rel="noreferrer">Mixkit</a> — free stock
          videos. Clips loop muted; tap a clip to pause or replay.
        </p>
      </div>
    </section>
  )
}
