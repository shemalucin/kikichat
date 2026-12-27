/** Text, sticker and picture overlays. Positions are fractions of the frame, so they survive any export size. */
export type Layer = {
  id: string; kind: 'text' | 'sticker' | 'image'; text: string; src?: string
  x: number; y: number; size: number; rotation: number; opacity: number
  color: string; font: string; bold: boolean; italic: boolean; bg: string; outline: string; shadow: boolean
  start: number; end: number; animation: 'none' | 'fade' | 'pop' | 'slide'
}
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
export const FONTS: Record<string, string> = { Modern: 'Manrope, system-ui, sans-serif', Classic: 'Georgia, serif', Impact: 'Impact, "Arial Narrow", sans-serif', Mono: '"Courier New", monospace', Script: '"Snell Roundhand", "Segoe Script", cursive' }
export const makeLayer = (kind: Layer['kind'], text: string, more: Partial<Layer> = {}): Layer => ({
  id: uid(), kind, text, x: .5, y: .5, size: kind === 'text' ? .08 : kind === 'sticker' ? .18 : .35, rotation: 0, opacity: 1,
  color: '#ffffff', font: 'Modern', bold: true, italic: false, bg: '', outline: '', shadow: kind === 'text', start: 0, end: 36000, animation: 'none', ...more,
})

const pictures = new Map<string, HTMLImageElement>()
export function picture(src: string, loaded?: () => void) {
  let img = pictures.get(src)
  if (!img) { img = new Image(); img.src = src; pictures.set(src, img) }
  if (!img.complete && loaded) img.addEventListener('load', loaded, { once: true })
  return img
}

/** Box of a layer in canvas pixels, before rotation. */
export function measure(g: CanvasRenderingContext2D, l: Layer) {
  const unit = Math.min(g.canvas.width, g.canvas.height), px = l.size * unit
  if (l.kind === 'image') { const img = picture(l.src!); return { w: px, h: px * ((img.naturalHeight || 1) / (img.naturalWidth || 1)), px } }
  g.font = `${l.italic ? 'italic ' : ''}${l.bold ? 800 : 500} ${px}px ${FONTS[l.font] ?? FONTS.Modern}`
  const lines = l.text.split('\n')
  return { w: Math.max(px * .6, ...lines.map((s) => g.measureText(s).width)) + px * .4, h: lines.length * px * 1.2 + px * .2, px }
}

export function drawLayers(g: CanvasRenderingContext2D, layers: Layer[], time: number | null = null) {
  const { width: W, height: H } = g.canvas
  for (const l of layers) {
    if (time !== null && (time < l.start || time >= l.end)) continue
    const { w, h, px } = measure(g, l)
    let alpha = l.opacity, scale = 1, dy = 0
    if (time !== null && l.animation !== 'none') {
      const t = Math.min(1, (time - l.start) / .4), out = Math.min(1, (l.end - time) / .3)
      if (l.animation === 'fade') alpha *= Math.min(t, out)
      if (l.animation === 'pop') scale = .5 + .5 * (1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2)
      if (l.animation === 'slide') { dy = (1 - t) ** 3 * H * .15; alpha *= Math.min(t, out) }
    }
    g.save()
    g.globalAlpha = Math.max(0, alpha)
    g.translate(l.x * W, l.y * H + dy); g.rotate(l.rotation * Math.PI / 180); g.scale(scale, scale)
    if (l.kind === 'image') { const img = picture(l.src!); if (img.complete && img.naturalWidth) g.drawImage(img, -w / 2, -h / 2, w, h) }
    else {
      g.textAlign = 'center'; g.textBaseline = 'middle'
      if (l.bg) { g.fillStyle = l.bg; g.beginPath(); if (g.roundRect) g.roundRect(-w / 2, -h / 2, w, h, px * .22); else g.rect(-w / 2, -h / 2, w, h); g.fill() }
      if (l.shadow && !l.bg) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = px * .18; g.shadowOffsetY = px * .05 }
      const lines = l.text.split('\n')
      lines.forEach((s, i) => {
        const y = (i - (lines.length - 1) / 2) * px * 1.2
        if (l.outline) { g.lineJoin = 'round'; g.lineWidth = px * .16; g.strokeStyle = l.outline; g.strokeText(s, 0, y) }
        g.fillStyle = l.color; g.fillText(s, 0, y)
      })
    }
    g.restore()
  }
}
