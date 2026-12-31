import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { AudioLines, Captions, Film, Type, ZoomIn, ZoomOut } from 'lucide-react'
import { layout, type Media, type Project, clock } from './videoModel'

export type Selection = { type: 'clip' | 'layer' | 'cue' | 'sound'; id: string } | null

export function Timeline({ project, media, time, playing, selection, onSelect, onSeek, onRange, onReorder }: {
  project: Project; media: Map<string, Media>; time: number; playing: boolean; selection: Selection
  onSelect: (s: Selection) => void; onSeek: (t: number) => void
  /** A block was dragged: new timeline start and end, or new source in and out for clips. */
  onRange: (s: NonNullable<Selection>, from: number, to: number, key: string) => void
  onReorder: (id: string, to: number) => void
}) {
  const [zoom, setZoom] = useState(60)
  const scroller = useRef<HTMLDivElement>(null)
  const placed = layout(project.clips)
  const total = placed.at(-1)?.end ?? 0
  const drag = useRef<null | { x: number; from: number; to: number; edge: string; key: string; moved: number }>(null)
  const [shift, setShift] = useState({ id: '', px: 0 })

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const x = time * zoom
    if (playing && (x > el.scrollLeft + el.clientWidth * .85 || x < el.scrollLeft)) el.scrollLeft = x - el.clientWidth * .15
  }, [time, playing, zoom])

  const seekTo = (e: PointerEvent<HTMLElement>) => onSeek(Math.max(0, e.clientX - e.currentTarget.getBoundingClientRect().left) / zoom)

  const block = (type: NonNullable<Selection>['type'], id: string, start: number, end: number, from: number, to: number, label: string, images: string[] = []) => {
    const on = selection?.id === id
    const release = () => {
      const d = drag.current; drag.current = null
      if (d && type === 'clip' && d.edge === 'move' && Math.abs(d.moved) > 8) {
        const centre = (start + end) / 2 + d.moved / zoom
        onReorder(id, placed.filter((p) => p.clip.id !== id && (p.start + p.end) / 2 < centre).length)
      }
      setShift({ id: '', px: 0 })
    }
    return <div key={id} role="button" tabIndex={0} aria-pressed={on} aria-label={label} className={`st-block ${type}`}
      style={{ left: start * zoom + (shift.id === id ? shift.px : 0), width: Math.max(14, (end - start) * zoom - 2) }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect({ type, id }) } }}
      onPointerDown={(e) => {
        const edge = (e.target as HTMLElement).dataset.edge ?? 'move'
        // Unselected blocks only select, so that swiping still scrolls the timeline.
        if (!on) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, from, to, edge, key: `tl${Date.now()}`, moved: 0 }
      }}
      onClick={() => onSelect({ type, id })}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        d.moved = e.clientX - d.x
        const delta = d.moved / zoom
        if (type === 'clip') {
          if (d.edge === 'move') return setShift({ id, px: d.moved })
          const c = project.clips.find((x) => x.id === id)!
          onRange({ type, id }, d.edge === 'l' ? d.from + delta * c.speed : d.from, d.edge === 'r' ? d.to + delta * c.speed : d.to, d.key)
        } else if (d.edge === 'move') onRange({ type, id }, Math.max(0, d.from + delta), Math.max(0, d.from + delta) + d.to - d.from, d.key)
        else onRange({ type, id }, d.edge === 'l' ? d.from + delta : d.from, d.edge === 'r' ? d.to + delta : d.to, d.key)
      }}
      onPointerUp={release} onPointerCancel={() => { drag.current = null; setShift({ id: '', px: 0 }) }}>
      {images.length > 0 && <span className="st-strip">{images.map((src, i) => <img key={i} src={src} alt="" draggable={false} />)}</span>}
      <span className="st-label">{label}</span>
      {on && <><i data-edge="l" className="l" /><i data-edge="r" className="r" /></>}
    </div>
  }

  const step = zoom > 90 ? 1 : zoom > 35 ? 2 : zoom > 14 ? 5 : 15
  return <>
    <div className="st-time-head">
      <h4>Timeline <small>{placed.length} {placed.length === 1 ? 'clip' : 'clips'} · {clock(total)}</small></h4>
      <label><ZoomOut size={15} /><input type="range" aria-label="Timeline zoom" min={6} max={200} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /><ZoomIn size={15} /></label>
    </div>
    <div className="st-scroll" ref={scroller}>
      <div className="st-tracks" style={{ width: total * zoom + 80 }}>
        <div className="st-ruler" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seekTo(e) }} onPointerMove={(e) => { if (e.buttons) seekTo(e) }}>
          {Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => <span key={i} style={{ left: i * step * zoom }}>{i * step}s</span>)}
        </div>
        <div className="st-track video"><b className="st-kind" title="Video"><Film size={14} /></b>{placed.map(({ clip: c, start, end, index, overlap }) => {
          const m = media.get(c.media)
          const shots = m?.thumbs ?? [], count = Math.min(40, Math.ceil((end - start) * zoom / 56))
          const images = shots.length ? Array.from({ length: count }, (_, i) => shots[Math.min(shots.length - 1, Math.floor((c.in + (c.out - c.in) * i / count) / (m!.duration || 1) * shots.length))]) : []
          return block('clip', c.id, start + (overlap / 2), end - ((placed[index + 1]?.overlap ?? 0) / 2), c.in, c.out, `${index + 1}${c.speed !== 1 ? `, ${c.speed}x` : ''}${c.transition !== 'none' && index ? ', transition' : ''}`, images)
        })}</div>
        {project.layers.length > 0 && <div className="st-track"><b className="st-kind" title="Text and stickers"><Type size={14} /></b>{project.layers.map((l) => block('layer', l.id, l.start, Math.min(l.end, total), l.start, Math.min(l.end, total), l.kind === 'image' ? 'Picture' : l.text))}</div>}
        {project.cues.length > 0 && <div className="st-track"><b className="st-kind" title="Subtitles"><Captions size={14} /></b>{project.cues.map((c) => block('cue', c.id, c.start, c.end, c.start, c.end, c.text || 'Subtitle'))}</div>}
        {project.sounds.map((s) => { const m = media.get(s.media); return <div className="st-track" key={s.id}><b className="st-kind" title="Audio"><AudioLines size={14} /></b>{block('sound', s.id, s.start, s.start + s.out - s.in, s.start, s.start + s.out - s.in, m?.file.name ?? 'Audio', m?.thumbs)}</div> })}
        <div className="st-playhead" style={{ left: time * zoom }} />
      </div>
    </div>
  </>
}
