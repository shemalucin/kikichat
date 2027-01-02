import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Brush, Crop as CropIcon, Download, Eye, FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw, SlidersHorizontal, Smile, Sparkles, Type, Wand2 } from 'lucide-react'
import { AdjustPanel, EffectPanel, FilterPanel, OverlayPanel } from './panels'
import { picture, type Layer } from './layers'
import { FULL, freshEdit, isUntouched, outputSize, renderPhoto, turned, type Crop, type PhotoEdit, type Stroke } from './photoRender'
import { canGrade, type Look } from './color'
import { Stage } from './Stage'
import { baseName, Chips, Dialog, download, megabytes, Shell, Slider, useHistory } from './ui'

export type EditorPhoto = { id: string; file: File; url: string }
export type PhotoEdits = Record<string, PhotoEdit>

const TOOLS = [
  { id: 'crop', label: 'Crop', icon: <CropIcon size={20} /> }, { id: 'filters', label: 'Filters', icon: <Wand2 size={20} /> },
  { id: 'adjust', label: 'Adjust', icon: <SlidersHorizontal size={20} /> }, { id: 'effects', label: 'Effects', icon: <Sparkles size={20} /> },
  { id: 'text', label: 'Text', icon: <Type size={20} /> }, { id: 'sticker', label: 'Stickers', icon: <Smile size={20} /> },
  { id: 'draw', label: 'Draw', icon: <Brush size={20} /> },
]
const RATIOS: Record<string, number> = { '1:1': 1, '4:5': 4 / 5, '5:4': 5 / 4, '3:4': 3 / 4, '4:3': 4 / 3, '2:3': 2 / 3, '3:2': 3 / 2, '9:16': 9 / 16, '16:9': 16 / 9 }
const FORMATS = ([['image/jpeg', 'JPG'], ['image/png', 'PNG'], ['image/webp', 'WebP']] as [string, string][])
  .filter(([type]) => document.createElement('canvas').toDataURL(type).startsWith(`data:${type}`))

/** Largest centred crop with the given width:height, for a picture of size w x h. */
function centred(ratio: number, w: number, h: number): Crop {
  const cw = Math.min(1, h * ratio / w), ch = Math.min(1, w / ratio / h)
  return { x: (1 - cw) / 2, y: (1 - ch) / 2, w: cw, h: ch }
}

function CropBox({ crop, ratio, set }: { crop: Crop; ratio: number; set: (c: Crop) => void }) {
  const drag = useRef<{ x: number; y: number; crop: Crop; edge: string } | null>(null)
  const down = (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, crop, edge: (e.target as HTMLElement).dataset.edge ?? 'move' }
  }
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d) return
    e.stopPropagation()
    const r = e.currentTarget.parentElement!.getBoundingClientRect()
    const dx = (e.clientX - d.x) / r.width, dy = (e.clientY - d.y) / r.height, c = d.crop, min = .05
    if (d.edge === 'move') return set({ ...c, x: Math.max(0, Math.min(1 - c.w, c.x + dx)), y: Math.max(0, Math.min(1 - c.h, c.y + dy)) })
    let left = c.x, top = c.y, right = c.x + c.w, bottom = c.y + c.h
    if (d.edge.includes('w')) left = Math.max(0, Math.min(right - min, left + dx))
    if (d.edge.includes('e')) right = Math.min(1, Math.max(left + min, right + dx))
    if (d.edge.includes('n')) top = Math.max(0, Math.min(bottom - min, top + dy))
    if (d.edge.includes('s')) bottom = Math.min(1, Math.max(top + min, bottom + dy))
    if (ratio) {
      // ratio is in pixels; `k` converts a width fraction into the matching height fraction.
      const k = r.width / r.height / ratio
      const room = { w: d.edge.includes('w') ? c.x + c.w : 1 - c.x, h: d.edge.includes('n') ? c.y + c.h : 1 - c.y }
      const w = Math.min(right - left, room.w, room.h / k), h = w * k
      if (d.edge.includes('w')) left = right - w; else right = left + w
      if (d.edge.includes('n')) top = bottom - h; else bottom = top + h
    }
    set({ x: left, y: top, w: right - left, h: bottom - top })
  }
  return <div className="ed-crop" style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
    onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
    {(ratio ? ['nw', 'ne', 'sw', 'se'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']).map((edge) => <i key={edge} data-edge={edge} className={edge} />)}
  </div>
}

export function PhotoStudio({ photos: given, edits: saved, onBack, onDone, doneLabel = 'Done' }: {
  photos: EditorPhoto[]; edits?: PhotoEdits; onBack: () => void; onDone: (files: File[], edits: PhotoEdits) => void; doneLabel?: string
}) {
  const [photos] = useState(given)
  const history = useHistory<PhotoEdits>(() => Object.fromEntries(photos.map((p) => [p.id, saved?.[p.id] ?? freshEdit()])))
  const [start] = useState(history.value)
  const [at, setAt] = useState(0)
  const [tool, setTool] = useState('filters')
  const [selected, select] = useState('')
  const [images, setImages] = useState<Record<string, HTMLImageElement>>({})
  const [compare, setCompare] = useState(false)
  const [brush, setBrush] = useState<Omit<Stroke, 'points'>>({ tool: 'pen', color: '#FFFFFF', width: .015 })
  const [exporting, setExporting] = useState(false)
  const [format, setFormat] = useState('image/jpeg')
  const [quality, setQuality] = useState(92)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [redraw, setRedraw] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 4, h: 3 })

  const photo = photos[at], edit = history.value[photo.id], img = images[photo.id]
  useEffect(() => {
    for (const p of photos) {
      const i = new Image()
      i.onload = () => setImages((all) => ({ ...all, [p.id]: i }))
      i.onerror = () => setError(`Could not open ${p.file.name}. Try a JPG or PNG copy.`)
      i.src = p.url
    }
  }, [photos])

  const strokeKey = useRef('')
  const update = (change: Partial<PhotoEdit> | ((e: PhotoEdit) => Partial<PhotoEdit>), key = '') => history.set((all) => {
    const now = all[photo.id]
    return { ...all, [photo.id]: { ...now, ...(typeof change === 'function' ? change(now) : change) } }
  }, key && `${photo.id}${key}`)
  const setLook = (change: Partial<Look>, key = '') => update((e) => ({ look: { ...e.look, ...change } }), key)
  const setLayers = (next: (all: Layer[]) => Layer[], key = '') => update((e) => ({ layers: next(e.layers) }), key)

  const cropping = tool === 'crop'
  useEffect(() => {
    if (!img || !canvas.current) return
    edit.layers.forEach((l) => { if (l.src) picture(l.src, () => setRedraw((n) => n + 1)) })
    renderPhoto(img, edit, canvas.current, { maxSide: 1400, uncropped: cropping, plain: compare })
    const next = { w: canvas.current.width, h: canvas.current.height }
    if (next.w !== size.w || next.h !== size.h) setSize(next)
  }, [img, edit, cropping, compare, redraw, size.w, size.h])

  // A small copy of the cropped, ungraded photo for the filter and effect thumbnails.
  const geometry = `${photo.id}|${JSON.stringify([edit.crop, edit.turns, edit.angle, edit.flipH, edit.flipV])}`
  const sample = useMemo(() => img ? renderPhoto(img, { ...edit, outWidth: 0 }, document.createElement('canvas'), { maxSide: 120, plain: true }) : null, [img, geometry]) // eslint-disable-line react-hooks/exhaustive-deps

  const dims = img ? turned(img, edit) : { w: 4, h: 3 }
  const ratio = edit.aspect === 'Original' ? dims.w / dims.h : RATIOS[edit.aspect] ?? 0
  const setAspect = (aspect: string) => {
    const r = aspect === 'Original' ? dims.w / dims.h : RATIOS[aspect]
    update({ aspect, crop: r ? centred(r, dims.w, dims.h) : edit.crop })
  }
  const rotate = (dir: 1 | -1) => update((e) => ({ turns: (e.turns + (e.flipH !== e.flipV ? -dir : dir) + 4) % 4, crop: FULL, aspect: 'Free' }))
  const out = img ? outputSize(img, edit) : { w: 0, h: 0 }

  const stroke = useRef<Stroke | null>(null)
  const draw = tool === 'draw' && !compare ? {
    start: (p: { x: number; y: number }) => { stroke.current = { ...brush, points: [p] }; const s = stroke.current; strokeKey.current = `stroke${Date.now()}`; update((e) => ({ strokes: [...e.strokes, s] }), strokeKey.current) },
    move: (p: { x: number; y: number }) => {
      if (!stroke.current) return
      const next = { ...stroke.current, points: [...stroke.current.points, p] }, previous = stroke.current
      stroke.current = next
      update((e) => ({ strokes: e.strokes.map((s) => s === previous ? next : s) }), strokeKey.current)
    },
    end: () => { stroke.current = null },
  } : undefined

  const render = async (p: EditorPhoto) => {
    const e = history.value[p.id]
    const image = images[p.id]
    if (!image) throw new Error(`${p.file.name} has not loaded yet.`)
    await Promise.all(e.layers.flatMap((l) => l.src ? [picture(l.src).decode().catch(() => {})] : []))
    await document.fonts.ready
    const c = renderPhoto(image, e, document.createElement('canvas'))
    if (format === 'image/jpeg') { const g = c.getContext('2d')!; g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height) }
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, format, quality / 100))
    if (!blob) throw new Error('This picture is too large for your browser. Choose a smaller size under Crop, Resize.')
    const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1]
    return new File([blob], `${baseName(p.file.name)}-edited.${ext}`, { type: blob.type, lastModified: Date.now() })
  }
  const run = async (job: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await job() } catch (e) { setError(e instanceof Error ? e.message : 'Could not export the photo.'); setExporting(false) } finally { setBusy(false) }
  }
  const finish = () => run(async () => {
    const files: File[] = []
    // One at a time keeps memory low on phones. Unedited photos keep their original file (and GIF animation).
    for (const p of photos) files.push(isUntouched(history.value[p.id]) ? p.file : await render(p))
    onDone(files, history.value)
  })

  const panel = <>
    {!canGrade() && ['filters', 'adjust', 'effects'].includes(tool) && <p role="alert">This browser has graphics acceleration off, so colour tools are unavailable.</p>}
    {tool === 'crop' && <>
      <Chips label="Aspect ratio" options={['Free', 'Original', ...Object.keys(RATIOS)]} value={edit.aspect} set={setAspect} />
      <div className="ed-group"><h4>Rotate and flip</h4><div className="ed-row">
        <button type="button" onClick={() => rotate(-1)}><RotateCcw size={16} />Left</button>
        <button type="button" onClick={() => rotate(1)}><RotateCw size={16} />Right</button>
        <button type="button" aria-pressed={edit.flipH} onClick={() => update({ flipH: !edit.flipH, crop: { ...edit.crop, x: 1 - edit.crop.x - edit.crop.w } })}><FlipVertical2 size={16} />Mirror</button>
        <button type="button" aria-pressed={edit.flipV} onClick={() => update({ flipV: !edit.flipV, crop: { ...edit.crop, y: 1 - edit.crop.y - edit.crop.h } })}><FlipHorizontal2 size={16} />Flip</button>
      </div></div>
      <Slider label="Straighten" min={-45} max={45} step={.5} value={edit.angle} set={(angle) => update({ angle }, 'angle')} unit="°" />
      <div className="ed-group"><h4>Resize</h4>
        <label className="ed-field">Width in pixels<input type="number" min={16} max={4096} placeholder={String(out.w)} value={edit.outWidth || ''} onChange={(e) => update({ outWidth: Math.min(4096, Math.max(0, Math.round(Number(e.target.value)))) }, 'width')} /></label>
        <Chips options={[[0, 'Original'], [2048, '2048'], [1080, '1080'], [720, '720']]} value={edit.outWidth} set={(outWidth) => update({ outWidth })} />
        <p className="ed-hint">Saves at {out.w} × {out.h}. Height follows the crop.</p>
      </div>
      <button type="button" onClick={() => update({ crop: FULL, aspect: 'Free', turns: 0, angle: 0, flipH: false, flipV: false, outWidth: 0 })}>Reset crop and size</button>
    </>}
    {tool === 'filters' && <FilterPanel look={edit.look} set={setLook} sample={sample} />}
    {tool === 'adjust' && <AdjustPanel look={edit.look} set={setLook} />}
    {tool === 'effects' && <EffectPanel look={edit.look} set={setLook} sample={sample} />}
    {(tool === 'text' || tool === 'sticker') && <OverlayPanel mode={tool} layers={edit.layers} selected={selected} select={select} change={setLayers} addAt={0} />}
    {tool === 'draw' && <>
      <Chips label="Brush" options={[['pen', 'Pen'], ['marker', 'Highlighter'], ['eraser', 'Eraser']]} value={brush.tool} set={(t) => setBrush({ ...brush, tool: t })} />
      <label className="ed-color">Colour<input type="color" value={brush.color} onChange={(e) => setBrush({ ...brush, color: e.target.value })} /></label>
      <Slider label="Brush size" min={.003} max={.1} step={.001} reset={.015} value={brush.width} set={(width) => setBrush({ ...brush, width })} />
      <div className="ed-row">
        <button type="button" disabled={!edit.strokes.length} onClick={() => update((e) => ({ strokes: e.strokes.slice(0, -1) }))}>Remove last stroke</button>
        <button type="button" disabled={!edit.strokes.length} onClick={() => update({ strokes: [] })}>Clear drawing</button>
      </div>
    </>}
    {photos.length > 1 && ['filters', 'adjust', 'effects'].includes(tool) && <button type="button" onClick={() => history.set((all) => Object.fromEntries(Object.entries(all).map(([id, e]) => [id, { ...e, look: edit.look }])))}>Apply this look to all {photos.length} photos</button>}
  </>

  return <Shell title="Photo editor" tools={TOOLS} tool={tool} setTool={(t) => { setTool(t); select('') }} history={history} onClose={onBack} dirty={history.value !== start} busy={busy} panel={panel}
    actions={<>
      <button disabled={busy || !img} onClick={() => setExporting(true)}><Download size={16} /><span className="ed-wide">Export</span></button>
      <button className="ed-primary" disabled={busy || !img} onClick={() => void finish()}>{busy ? 'Saving…' : doneLabel}</button>
    </>}
    view={<>
      {error && <p className="ed-error" role="alert">{error}</p>}
      <Stage canvas={canvas} width={size.w} height={size.h} layers={cropping ? [] : edit.layers} selected={selected} draw={draw}
        select={(id) => { select(id); const l = edit.layers.find((x) => x.id === id); if (l) setTool(l.kind === 'text' ? 'text' : 'sticker') }}
        patch={(id, p, key) => setLayers((all) => all.map((l) => l.id === id ? { ...l, ...p } : l), key)}>
        {cropping && !compare && <CropBox crop={edit.crop} ratio={ratio} set={(crop) => update({ crop }, 'crop')} />}
      </Stage>
      <div className="ed-bar">
        <button aria-pressed={compare} onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)} onPointerCancel={() => setCompare(false)}
          onKeyDown={(e) => { if (e.key === ' ') setCompare(true) }} onKeyUp={() => setCompare(false)}><Eye size={16} />Hold to compare</button>
        {photos.length > 1 && <div className="ed-thumbs">{photos.map((p, i) => <button key={p.id} aria-label={`Edit photo ${i + 1}`} aria-pressed={i === at} onClick={() => { setAt(i); select('') }}><img src={p.url} alt="" /></button>)}</div>}
      </div>
      {exporting && <Dialog title="Export photo" close={busy ? undefined : () => setExporting(false)}>
        <Chips label="Format" options={FORMATS} value={format} set={setFormat} />
        {format !== 'image/png' && <Slider label="Quality" min={40} max={100} reset={92} value={quality} set={setQuality} unit="%" />}
        <Chips label="Width" options={[[0, 'Original'], [4096, '4096'], [2048, '2048'], [1080, '1080'], [720, '720']]} value={edit.outWidth} set={(outWidth) => update({ outWidth })} />
        <p className="ed-hint">{out.w} × {out.h} pixels</p>
        <div className="ed-row end">
          {photos.length > 1 && <button disabled={busy} onClick={() => void run(async () => { for (const p of photos) { const f = await render(p); download(f, f.name) } })}>Download all {photos.length}</button>}
          <button className="ed-primary" disabled={busy} onClick={() => void run(async () => { const f = await render(photo); download(f, f.name); setError(''); console.info(`Saved ${f.name} (${megabytes(f.size)})`) })}><Download size={16} />{busy ? 'Saving…' : 'Download photo'}</button>
        </div>
      </Dialog>}
    </>} />
}
