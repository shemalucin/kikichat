import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { download, dragProps, drawLayers, layer, LayerList, STICKERS, type Layer } from './overlay'

export function PhotoFinish({ photos, close, done }: { photos: { file: File; url: string }[]; close: () => void; done: (files: File[]) => void }) {
  const [at, setAt] = useState(0)
  const [all, setAll] = useState<Layer[][]>(() => photos.map(() => []))
  const [selected, select] = useState('')
  const [side, setSide] = useState(2048)
  const [type, setType] = useState('image/jpeg')
  const [quality, setQuality] = useState('0.95')
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const layers = all[at]
  const set = (next: Layer[]) => setAll(all.map((l, i) => i === at ? next : l))
  const add = (l: Layer) => { set([...layers, l]); select(l.id) }

  const paint = (c: HTMLCanvasElement, img: HTMLImageElement, list: Layer[]) => {
    const scale = side ? Math.min(1, side / Math.max(img.width, img.height)) : 1
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
    const g = c.getContext('2d')!
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height)
    g.drawImage(img, 0, 0, c.width, c.height)
    drawLayers(g, list)
  }
  const load = (url: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url })
  useEffect(() => { void load(photos[at].url).then(setImage) }, [at, photos])
  useEffect(() => { if (image) paint(canvas.current!, image, layers) })

  const render = async (i: number) => {
    const c = document.createElement('canvas')
    paint(c, await load(photos[i].url), all[i])
    const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => b ? ok(b) : no(new Error('export')), type, Number(quality)))
    return new File([blob], `${photos[i].file.name.replace(/\.[^.]+$/, '')}-kiki.${blob.type.split('/')[1]}`, { type: blob.type })
  }

  return createPortal(
    <div className="ed">
      <header><button onClick={close}>Cancel</button><b>Text, stickers & export</b><button className="go" onClick={async () => done(await Promise.all(photos.map((_, i) => render(i))))}>Apply</button></header>
      <div className="ed-stage"><canvas ref={canvas} {...dragProps(selected, (id, x, y) => set(layers.map((l) => l.id === id ? { ...l, x, y } : l)))} /></div>
      <aside>
        {photos.length > 1 && <div className="ed-row">{photos.map((p, i) => <button key={p.url} aria-pressed={at === i} onClick={() => setAt(i)}>Photo {i + 1}</button>)}</div>}
        <div className="ed-row"><button onClick={() => add(layer('Your text'))}>+ Text</button>{STICKERS.map((s) => <button key={s} onClick={() => add(layer(s, { size: .15 }))}>{s}</button>)}</div>
        <LayerList layers={layers} selected={selected} select={select} set={set} />
        <label>Resize<select value={side} onChange={(e) => setSide(Number(e.target.value))}><option value={0}>Original</option><option value={4096}>4096 px</option><option value={2048}>2048 px</option><option value={1080}>1080 px</option><option value={720}>720 px</option></select></label>
        <label>Format<select value={type} onChange={(e) => setType(e.target.value)}><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></label>
        <label>Quality<select value={quality} onChange={(e) => setQuality(e.target.value)}><option value="1">Maximum</option><option value="0.95">High</option><option value="0.8">Smaller file</option></select></label>
        <button onClick={async () => download(await render(at))}>Download this photo</button>
      </aside>
    </div>, document.body)
}
