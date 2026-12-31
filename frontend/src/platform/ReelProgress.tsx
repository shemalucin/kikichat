import { useEffect, useRef, useState, type RefObject } from 'react'

const stamp = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Playback line along the bottom of a Reel. Drag it, tap it or use the arrow keys to seek. */
export function ReelProgress({ videoRef: video, active }: { videoRef: RefObject<HTMLVideoElement | null>; active: boolean }) {
  const [at, setAt] = useState({ time: 0, length: 0 })
  const [scrubbing, setScrubbing] = useState(false)
  const resume = useRef(false)

  // Read every frame so the line moves smoothly; "timeupdate" only fires a few times a second.
  useEffect(() => {
    let frame = 0
    const read = () => {
      const v = video.current
      if (v) {
        const length = Number.isFinite(v.duration) ? v.duration : 0, time = v.currentTime
        setAt((old) => old.time === time && old.length === length ? old : { time, length })
      }
      if (active) frame = requestAnimationFrame(read)
    }
    read()
    return () => cancelAnimationFrame(frame)
  }, [video, active])

  const start = () => {
    const v = video.current
    if (!v) return
    resume.current = !v.paused
    v.pause()
    setScrubbing(true)
  }
  const end = () => {
    if (!scrubbing) return
    setScrubbing(false)
    if (resume.current) void video.current?.play().catch(() => {})
  }
  const seek = (time: number) => {
    // Stop just short of the end, so that dragging there does not skip to the next Reel.
    if (video.current) video.current.currentTime = Math.min(time, Math.max(0, at.length - .1))
    setAt((old) => ({ ...old, time }))
  }

  return (
    <div className={`rv-progress ${scrubbing ? 'scrubbing' : ''}`}>
      {scrubbing && <output>{stamp(at.time)} / {stamp(at.length)}</output>}
      <input type="range" aria-label="Seek" aria-valuetext={`${stamp(at.time)} of ${stamp(at.length)}`} tabIndex={active ? 0 : -1}
        min={0} max={at.length || 1} step="any" value={at.time} disabled={!at.length}
        style={{ '--p': `${at.length ? at.time / at.length * 100 : 0}%` } as React.CSSProperties}
        onPointerDown={start} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
        onChange={(e) => seek(Number(e.target.value))} />
    </div>
  )
}
