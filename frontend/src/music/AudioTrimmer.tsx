import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Scissors } from 'lucide-react'

const time = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

export function AudioTrimmer({ url, duration, bars, range, maxLength, onChange }: {
  url: string; duration: number; bars: number[] | null; range: [number, number]; maxLength: number; onChange: (range: [number, number]) => void
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const drag = useRef<{ part: 'start' | 'end' | 'window'; offset: number } | null>(null)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [start, end] = range
  const min = Math.min(1, duration)

  useEffect(() => { audio.current?.pause() }, [url, start, end])

  const move = (part: 'start' | 'end' | 'window', to: number) => {
    if (part === 'start') { const s = Math.max(0, Math.min(to, end - min)); onChange([s, Math.min(end, s + maxLength)]) }
    else if (part === 'end') { const e = Math.min(duration, Math.max(to, start + min)); onChange([Math.max(start, e - maxLength), e]) }
    else { const s = Math.max(0, Math.min(to, duration - (end - start))); onChange([s, s + end - start]) }
  }
  const secondsAt = (x: number) => { const r = track.current!.getBoundingClientRect(); return (x - r.left) / r.width * duration }
  const toggle = () => {
    const a = audio.current!
    if (playing) return a.pause()
    a.currentTime = start
    void a.play().catch(() => {})
  }
  const handle = (part: 'start' | 'end', value: number) => <button type="button" className={`mu-handle ${part}`} data-part={part} style={{ left: `${value / duration * 100}%` }}
    role="slider" aria-label={`Cut ${part}`} aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(value * 10) / 10} aria-valuetext={time(value)}
    onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); move(part, value + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : .1)) } }} />

  return <div className="mu-trimmer">
    <div className="mu-wave" ref={track}
      onPointerDown={(e) => {
        const t = secondsAt(e.clientX), part = ((e.target as HTMLElement).dataset.part as 'start' | 'end' | undefined) ?? 'window'
        // A tap outside the selection jumps the selection there.
        const offset = part !== 'window' ? 0 : t >= start && t <= end ? t - start : (end - start) / 2
        e.currentTarget.setPointerCapture(e.pointerId); drag.current = { part, offset }; move(part, t - offset)
      }}
      onPointerMove={(e) => { if (drag.current) move(drag.current.part, secondsAt(e.clientX) - drag.current.offset) }}
      onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
      {(bars ?? Array.from({ length: 120 }, () => .25)).map((h, i, all) => {
        const t = (i + .5) / all.length * duration
        return <i key={i} className={t >= start && t <= end ? 'in' : ''} style={{ height: `${Math.max(6, h * 100)}%` }} />
      })}
      <span className="mu-window" style={{ left: `${start / duration * 100}%`, width: `${(end - start) / duration * 100}%` }} />
      {playing && <span className="mu-head" style={{ left: `${at / duration * 100}%` }} />}
      {handle('start', start)}{handle('end', end)}
    </div>
    <div className="mu-times">
      <button type="button" onClick={toggle}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? 'Stop' : 'Play cut'}</button>
      <output>{time(start)} to {time(end)}</output>
      <span><Scissors size={13} /> {(end - start).toFixed(1)}s</span>
    </div>
    <audio ref={audio} src={url} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onTimeUpdate={(e) => { const t = e.currentTarget.currentTime; setAt(t); if (t >= end) e.currentTarget.pause() }} />
  </div>
}
