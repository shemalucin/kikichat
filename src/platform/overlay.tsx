import './editors.css'
export type Layer = { id: string; text: string; x: number; y: number; size: number; color: string; start: number; end: number; box: boolean }
export const layer = (text: string, more: Partial<Layer> = {}): Layer => ({ id: crypto.randomUUID(), text, x: .5, y: .5, size: .07, color: '#ffffff', start: 0, end: 9999, box: false, ...more })
export const STICKERS = ['🔥', '❤️', '😂', '😍', '🎉', '✨', '👑', '📍', '🇷🇼']
export const download = (file: File) => { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); window.setTimeout(() => URL.revokeObjectURL(a.href), 5000) }

export function drawLayers(g: CanvasRenderingContext2D, layers: Layer[], time = 0) {
  const { width: w, height: h } = g.canvas
  for (const l of layers) {
    if (time < l.start || time > l.end || !l.text) continue
    const px = l.size * Math.min(w, h)
    g.font = `800 ${px}px Manrope, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'
    if (l.box) { const m = g.measureText(l.text).width + px * .6; g.fillStyle = '#000a'; g.fillRect(l.x * w - m / 2, l.y * h - px * .7, m, px * 1.4) }
    g.fillStyle = l.color; g.fillText(l.text, l.x * w, l.y * h, w * .95)
  }
}
/** Drag the selected layer anywhere on the canvas. */
export const dragProps = (selected: string, move: (id: string, x: number, y: number) => void) => ({
  onPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => e.currentTarget.setPointerCapture(e.pointerId),
  onPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.buttons || !selected) return
    const r = e.currentTarget.getBoundingClientRect()
    move(selected, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
  },
})

export function Range({ label, value, set, min, max, step = 1 }: { label: string; value: number; set: (n: number) => void; min: number; max: number; step?: number }) {
  return <label>{label} <output>{Math.round(value * 100) / 100}</output><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} /></label>
}
export function LayerList({ layers, selected, select, set, timed }: { layers: Layer[]; selected: string; select: (id: string) => void; set: (l: Layer[]) => void; timed?: number }) {
  return <>{layers.map((l) => {
    const patch = (p: Partial<Layer>) => set(layers.map((x) => x.id === l.id ? { ...x, ...p } : x))
    return <div key={l.id} className={`ed-item ${selected === l.id ? 'on' : ''}`} onPointerDown={() => select(l.id)}>
      <input aria-label="Text" value={l.text} onChange={(e) => patch({ text: e.target.value })} />
      <input aria-label="Colour" type="color" value={l.color} onChange={(e) => patch({ color: e.target.value })} />
      <button onClick={() => set(layers.filter((x) => x.id !== l.id))}>Delete</button>
      <Range label="Size" value={l.size} set={(size) => patch({ size })} min={.03} max={.3} step={.01} />
      {timed !== undefined && <><Range label="From (s)" value={l.start} set={(start) => patch({ start })} min={0} max={timed} step={.1} /><Range label="To (s)" value={Math.min(l.end, timed)} set={(end) => patch({ end })} min={0} max={timed} step={.1} /></>}
    </div>
  })}</>
}
