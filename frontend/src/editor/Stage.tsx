import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { measure, type Layer } from './layers'

type Point = { x: number; y: number }
/** The preview: fits the canvas to the space and lets overlays be dragged, resized and rotated on it. */
export function Stage({ canvas, width, height, layers = [], selected = '', select, patch, draw, children }: {
  canvas: RefObject<HTMLCanvasElement | null>; width: number; height: number
  layers?: Layer[]; selected?: string; select?: (id: string) => void
  patch?: (id: string, p: Partial<Layer>, key: string) => void
  /** Brush mode: receives points as fractions of the frame. */
  draw?: { start: (p: Point) => void; move: (p: Point) => void; end: () => void }
  children?: ReactNode
}) {
  const host = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = host.current!
    const fit = () => { const s = Math.min(el.clientWidth / width, el.clientHeight / height); setBox({ w: Math.floor(width * s), h: Math.floor(height * s) }) }
    fit()
    const ro = new ResizeObserver(fit); ro.observe(el)
    return () => ro.disconnect()
  }, [width, height])

  const pointers = useRef(new Map<number, Point>())
  const drag = useRef<null | { id: string; mode: 'move' | 'handle' | 'pinch' | 'draw'; from: Point; layer?: Layer; dist: number; angle: number; key: string }>(null)
  const at = (e: PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } }
  const polar = (a: Point, b: Point) => ({ dist: Math.hypot((b.x - a.x) * box.w, (b.y - a.y) * box.h) || 1, angle: Math.atan2((b.y - a.y) * box.h, (b.x - a.x) * box.w) * 180 / Math.PI })
  const hit = (p: Point) => {
    const g = canvas.current!.getContext('2d')!
    return [...layers].reverse().find((l) => {
      const { w, h } = measure(g, l), a = -l.rotation * Math.PI / 180
      const dx = (p.x - l.x) * canvas.current!.width, dy = (p.y - l.y) * canvas.current!.height
      return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= w / 2 + 8 && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= h / 2 + 8
    })
  }
  const down = (e: PointerEvent) => {
    const p = at(e)
    host.current!.setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, p)
    const key = `drag${Date.now()}`
    if (draw) { drag.current = { id: '', mode: 'draw', from: p, dist: 1, angle: 0, key }; draw.start(p); return }
    const current = layers.find((l) => l.id === selected)
    if (pointers.current.size === 2 && current) { const [a, b] = [...pointers.current.values()]; drag.current = { id: current.id, mode: 'pinch', from: p, layer: current, ...polar(a, b), key }; return }
    const handle = (e.target as HTMLElement).dataset.handle
    const l = handle ? current : hit(p)
    if (!handle) select?.(l?.id ?? '')
    drag.current = l ? { id: l.id, mode: handle ? 'handle' : 'move', from: p, layer: l, ...polar(l, p), key } : null
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d || !pointers.current.has(e.pointerId)) return
    const p = at(e); pointers.current.set(e.pointerId, p)
    if (d.mode === 'draw') return draw?.move(p)
    const l = d.layer!
    if (d.mode === 'move') {
      const snap = (v: number) => Math.abs(v - .5) < .015 ? .5 : Math.max(0, Math.min(1, v))
      return patch?.(d.id, { x: snap(l.x + p.x - d.from.x), y: snap(l.y + p.y - d.from.y) }, d.key)
    }
    const [a, b] = d.mode === 'pinch' ? [...pointers.current.values()] : [l, p]
    if (!b) return
    const now = polar(a, b)
    let rotation = l.rotation + now.angle - d.angle
    rotation = ((rotation + 540) % 360) - 180
    if (Math.abs(rotation) < 4) rotation = 0
    patch?.(d.id, { size: Math.max(.02, Math.min(1.5, l.size * now.dist / d.dist)), rotation: Math.round(rotation) }, d.key)
  }
  const up = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (drag.current?.mode === 'draw') draw?.end()
    drag.current = null
  }

  const [outline, setOutline] = useState<{ x: number; y: number; w: number; h: number; r: number } | null>(null)
  useEffect(() => {
    const l = layers.find((x) => x.id === selected), c = canvas.current
    if (!l || !c) return setOutline(null)
    const { w, h } = measure(c.getContext('2d')!, l), k = box.w / c.width
    setOutline({ x: l.x * box.w, y: l.y * box.h, w: w * k, h: h * k, r: l.rotation })
  }, [layers, selected, box, width, height, canvas])

  return <div ref={host} className={`st-stage ${draw ? 'drawing' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    <div className="st-frame" style={{ width: box.w, height: box.h }}>
      <canvas ref={canvas} width={width} height={height} aria-label="Live preview" />
      {outline && !draw && <div className="st-outline" style={{ left: outline.x, top: outline.y, width: outline.w, height: outline.h, transform: `translate(-50%,-50%) rotate(${outline.r}deg)` }}><i data-handle="1" /></div>}
      {children}
    </div>
  </div>
}
