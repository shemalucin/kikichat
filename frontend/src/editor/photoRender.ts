import { grade, NEUTRAL, NO_LOOK, type Look } from './color'
import { drawLayers, type Layer } from './layers'

export type Crop = { x: number; y: number; w: number; h: number }
export type Stroke = { tool: 'pen' | 'marker' | 'eraser'; color: string; width: number; points: { x: number; y: number }[] }
export type PhotoEdit = { crop: Crop; aspect: string; turns: number; angle: number; flipH: boolean; flipV: boolean; look: Look; layers: Layer[]; strokes: Stroke[]; outWidth: number }
export const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 }
export const freshEdit = (): PhotoEdit => ({ crop: FULL, aspect: 'Free', turns: 0, angle: 0, flipH: false, flipV: false, look: { ...NO_LOOK, adjust: NEUTRAL }, layers: [], strokes: [], outWidth: 0 })
export const isUntouched = (e: PhotoEdit) => JSON.stringify({ ...e, aspect: 'Free' }) === JSON.stringify(freshEdit())

/** Size of the picture after quarter turns. */
export const turned = (img: HTMLImageElement, e: PhotoEdit) => e.turns % 2 ? { w: img.naturalHeight, h: img.naturalWidth } : { w: img.naturalWidth, h: img.naturalHeight }
export function outputSize(img: HTMLImageElement, e: PhotoEdit) {
  const t = turned(img, e), cw = t.w * e.crop.w, ch = t.h * e.crop.h
  const wanted = e.outWidth || cw
  const k = Math.min(wanted / cw, 4096 / Math.max(cw, ch))
  return { w: Math.max(1, Math.round(cw * k)), h: Math.max(1, Math.round(ch * k)) }
}

const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c }

export function drawStrokes(target: CanvasRenderingContext2D, strokes: Stroke[]) {
  if (!strokes.length) return
  const { width: w, height: h } = target.canvas
  // Drawn on their own sheet so the eraser removes brush marks, not the photo.
  const sheet = canvasOf(w, h), g = sheet.getContext('2d')!
  g.lineCap = 'round'; g.lineJoin = 'round'
  for (const s of strokes) {
    g.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over'
    g.globalAlpha = s.tool === 'marker' ? .45 : 1
    g.strokeStyle = s.color; g.lineWidth = s.width * Math.min(w, h)
    g.beginPath()
    s.points.forEach((p, i) => i ? g.lineTo(p.x * w, p.y * h) : g.moveTo(p.x * w, p.y * h))
    const only = s.points[0]
    if (s.points.length === 1) g.lineTo(only.x * w + .1, only.y * h)
    g.stroke()
  }
  target.drawImage(sheet, 0, 0)
}

export function renderPhoto(img: HTMLImageElement, e: PhotoEdit, target: HTMLCanvasElement, opts: { maxSide?: number; uncropped?: boolean; plain?: boolean } = {}) {
  const crop = opts.uncropped ? FULL : e.crop
  const t = turned(img, e)
  let out = opts.uncropped ? { w: t.w, h: t.h } : outputSize(img, e)
  const limit = Math.min(1, (opts.maxSide ?? 4096) / Math.max(out.w, out.h))
  out = { w: Math.max(1, Math.round(out.w * limit)), h: Math.max(1, Math.round(out.h * limit)) }
  const k = out.w / (t.w * crop.w) // output pixels per source pixel
  const base = canvasOf(out.w, out.h), g = base.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.translate((t.w / 2 - crop.x * t.w) * k, (t.h / 2 - crop.y * t.h) * k)
  // Straightening zooms just enough to leave no empty corners.
  const a = Math.abs(e.angle) * Math.PI / 180, cover = Math.cos(a) + Math.sin(a) * Math.max(t.w / t.h, t.h / t.w)
  g.rotate(e.angle * Math.PI / 180); g.scale(cover * k, cover * k)
  g.scale(e.flipH ? -1 : 1, e.flipV ? -1 : 1)
  g.rotate(e.turns * Math.PI / 2)
  g.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)

  target.width = out.w; target.height = out.h
  const out2d = target.getContext('2d')!
  out2d.clearRect(0, 0, out.w, out.h)
  out2d.drawImage(opts.plain ? base : grade(base, e.look), 0, 0, out.w, out.h)
  if (!opts.plain && !opts.uncropped) { drawStrokes(out2d, e.strokes); drawLayers(out2d, e.layers) }
  return target
}
