import { useState } from 'react'
import { ArrowLeft, ArrowRight, Contrast, Crop, Droplets, FlipHorizontal, FlipVertical, Grid2X2, RotateCcw, RotateCw, SlidersHorizontal, Sparkles, Sun, Thermometer, ZoomIn, ZoomOut } from 'lucide-react'
import './photo-editor.css'

export type EditorPhoto = { id: string; file: File; url: string }

type Aspect = 'Original' | '1:1' | '4:5' | '16:9'
type Filter = 'Original' | 'Kiki Amber' | 'Vivid' | 'Golden Hour' | 'Noir' | 'Vintage' | 'Fade' | 'Cool Breeze' | 'Drama' | 'Soft Glow'
type Effect = 'None' | 'Vignette' | 'Film Grain' | 'Light Leak' | 'Bokeh Glow' | 'VHS Retro' | 'Prism Flare' | 'Soft Blur / Dreamy' | 'Glitch' | 'Sparkle / Dust'
type Adjustment = 'brightness' | 'contrast' | 'saturation' | 'warmth'
type Edit = {
  aspect: Aspect
  filter: Filter
  effect: Effect
  rotation: number
  flipH: boolean
  flipV: boolean
  zoom: number
  brightness: number
  contrast: number
  saturation: number
  warmth: number
}

const FILTERS: Filter[] = ['Original', 'Kiki Amber', 'Vivid', 'Golden Hour', 'Noir', 'Vintage', 'Fade', 'Cool Breeze', 'Drama', 'Soft Glow']
const EFFECTS: Effect[] = ['None', 'Vignette', 'Film Grain', 'Light Leak', 'Bokeh Glow', 'VHS Retro', 'Prism Flare', 'Soft Blur / Dreamy', 'Glitch', 'Sparkle / Dust']
const EFFECT_CLASS: Record<Effect, string> = {
  None: 'none',
  Vignette: 'vignette',
  'Film Grain': 'film-grain',
  'Light Leak': 'light-leak',
  'Bokeh Glow': 'bokeh-glow',
  'VHS Retro': 'vhs-retro',
  'Prism Flare': 'prism-flare',
  'Soft Blur / Dreamy': 'soft-blur',
  Glitch: 'glitch',
  'Sparkle / Dust': 'sparkle-dust',
}
const ASPECTS: Aspect[] = ['1:1', '4:5', '16:9', 'Original']
const DEFAULT_EDIT: Edit = {
  aspect: 'Original',
  filter: 'Original',
  effect: 'None',
  rotation: 0,
  flipH: false,
  flipV: false,
  zoom: 1,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
}
const FILTER_CSS: Record<Filter, string> = {
  Original: 'none',
  'Kiki Amber': 'sepia(25%) saturate(140%) contrast(105%) brightness(105%)',
  Vivid: 'saturate(155%) contrast(115%) brightness(105%)',
  'Golden Hour': 'sepia(35%) saturate(135%) brightness(108%) hue-rotate(-10deg)',
  Noir: 'grayscale(100%) contrast(135%) brightness(95%)',
  Vintage: 'sepia(45%) contrast(90%) brightness(105%) saturate(85%)',
  Fade: 'contrast(85%) brightness(110%) saturate(90%)',
  'Cool Breeze': 'hue-rotate(15deg) saturate(110%) brightness(105%) contrast(105%)',
  Drama: 'contrast(140%) saturate(120%) brightness(95%)',
  'Soft Glow': 'brightness(112%) contrast(95%) saturate(115%)',
}
const ADJUSTMENTS: { key: Adjustment; label: string; Icon: typeof Sun }[] = [
  { key: 'brightness', label: 'Brightness', Icon: Sun },
  { key: 'contrast', label: 'Contrast', Icon: Contrast },
  { key: 'saturation', label: 'Saturation', Icon: Droplets },
  { key: 'warmth', label: 'Warmth', Icon: Thermometer },
]

function filterStyle(edit: Edit) {
  const filters = FILTER_CSS[edit.filter] === 'none' ? [] : [FILTER_CSS[edit.filter]]
  if (edit.brightness !== 0) filters.push(`brightness(${100 + edit.brightness}%)`)
  if (edit.contrast !== 0) filters.push(`contrast(${100 + edit.contrast}%)`)
  if (edit.saturation !== 0) filters.push(`saturate(${100 + edit.saturation}%)`)
  if (edit.warmth > 0) filters.push(`sepia(${edit.warmth / 4}%)`)
  if (edit.warmth < 0) filters.push(`hue-rotate(${edit.warmth * 0.6}deg)`)
  return filters.join(' ') || 'none'
}

function seededRandom(seed: number) {
  let value = seed >>> 0
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value / 4294967296
  }
}

let grainTexture: HTMLCanvasElement | null = null
function getGrainTexture() {
  if (grainTexture) return grainTexture
  const tile = document.createElement('canvas')
  tile.width = 96
  tile.height = 96
  const context = tile.getContext('2d')
  if (!context) return null
  const pixels = context.createImageData(tile.width, tile.height)
  const random = seededRandom(229)
  for (let index = 0; index < pixels.data.length; index += 4) {
    const shade = Math.floor(random() * 256)
    pixels.data[index] = shade
    pixels.data[index + 1] = shade
    pixels.data[index + 2] = shade
    pixels.data[index + 3] = 255
  }
  context.putImageData(pixels, 0, 0)
  grainTexture = tile
  return tile
}

function drawEffect(
  context: CanvasRenderingContext2D,
  output: HTMLCanvasElement,
  edit: Edit,
  source: HTMLCanvasElement,
  crop: { x: number; y: number; width: number; height: number },
) {
  const { width, height } = output
  const drawSource = (x: number, y: number) => context.drawImage(
    source, crop.x, crop.y, crop.width, crop.height, x, y, width, height,
  )
  const random = seededRandom(857)
  context.save()
  context.filter = 'none'
  context.globalAlpha = 1
  context.globalCompositeOperation = 'source-over'
  switch (edit.effect) {
    case 'Vignette': {
      const gradient = context.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.18, width / 2, height / 2, Math.max(width, height) * 0.72)
      gradient.addColorStop(0, 'rgba(0,0,0,0)')
      gradient.addColorStop(0.62, 'rgba(0,0,0,0.04)')
      gradient.addColorStop(1, 'rgba(0,0,0,0.62)')
      context.fillStyle = gradient
      context.fillRect(0, 0, width, height)
      break
    }
    case 'Film Grain': {
      const texture = getGrainTexture()
      const pattern = texture && context.createPattern(texture, 'repeat')
      if (pattern) {
        context.globalAlpha = 0.16
        context.globalCompositeOperation = 'soft-light'
        context.fillStyle = pattern
        context.fillRect(0, 0, width, height)
      }
      break
    }
    case 'Light Leak': {
      context.globalCompositeOperation = 'screen'
      let gradient = context.createRadialGradient(width * 0.08, height * 0.14, 0, width * 0.08, height * 0.14, Math.max(width, height) * 0.82)
      gradient.addColorStop(0, 'rgba(255,205,112,0.62)')
      gradient.addColorStop(0.28, 'rgba(255, 255, 255,0.3)')
      gradient.addColorStop(1, 'rgba(255,64,0,0)')
      context.fillStyle = gradient
      context.fillRect(0, 0, width, height)
      gradient = context.createLinearGradient(0, height * 0.72, width * 0.8, height)
      gradient.addColorStop(0, 'rgba(255,65,25,0)')
      gradient.addColorStop(1, 'rgba(255,89,26,0.17)')
      context.fillStyle = gradient
      context.fillRect(0, 0, width, height)
      break
    }
    case 'Bokeh Glow': {
      context.globalCompositeOperation = 'screen'
      for (let index = 0; index < 13; index++) {
        const x = random() * width
        const y = random() * height
        const radius = Math.min(width, height) * (0.025 + random() * 0.065)
        const gradient = context.createRadialGradient(x, y, 0, x, y, radius)
        gradient.addColorStop(0, 'rgba(255,236,198,0.2)')
        gradient.addColorStop(0.55, 'rgba(255,199,123,0.12)')
        gradient.addColorStop(1, 'rgba(255,190,116,0)')
        context.fillStyle = gradient
        context.beginPath()
        context.arc(x, y, radius, 0, Math.PI * 2)
        context.fill()
      }
      break
    }
    case 'VHS Retro': {
      context.globalAlpha = 0.12
      context.fillStyle = '#090718'
      for (let y = 0; y < height; y += Math.max(3, Math.round(height / 240))) context.fillRect(0, y, width, 1)
      for (const [offset, hue] of [[-3, -30], [3, 175]]) {
        context.save()
        context.globalAlpha = 0.12
        context.globalCompositeOperation = 'screen'
        context.filter = `hue-rotate(${hue}deg) saturate(180%)`
        const band = Math.max(2, Math.round(height * 0.012))
        for (let y = Math.round(height * 0.18); y < height; y += Math.max(24, Math.round(height / 15))) {
          context.save()
          context.beginPath()
          context.rect(0, y, width, band)
          context.clip()
          drawSource(offset, 0)
          context.restore()
        }
        context.restore()
      }
      break
    }
    case 'Prism Flare': {
      context.save()
      context.translate(width / 2, height / 2)
      context.rotate(-0.42)
      context.globalCompositeOperation = 'screen'
      context.globalAlpha = 0.48
      const gradient = context.createLinearGradient(-width, 0, width, 0)
      gradient.addColorStop(0, 'rgba(255,0,0,0)')
      gradient.addColorStop(0.36, 'rgba(255,80,95,0.22)')
      gradient.addColorStop(0.46, 'rgba(255,226,110,0.22)')
      gradient.addColorStop(0.55, 'rgba(95,255,186,0.2)')
      gradient.addColorStop(0.64, 'rgba(91,155,255,0.22)')
      gradient.addColorStop(1, 'rgba(145,70,255,0)')
      context.fillStyle = gradient
      context.fillRect(-width, -height * 0.055, width * 2, height * 0.11)
      context.restore()
      break
    }
    case 'Soft Blur / Dreamy': {
      context.globalCompositeOperation = 'screen'
      context.globalAlpha = 0.24
      context.filter = `blur(${Math.max(3, Math.min(width, height) * 0.012)}px)`
      drawSource(0, 0)
      break
    }
    case 'Glitch': {
      const band = Math.max(2, Math.round(height * 0.018))
      for (const [offset, hue] of [[-5, -35], [5, 175]]) {
        context.save()
        context.globalCompositeOperation = 'screen'
        context.globalAlpha = 0.2
        context.filter = `hue-rotate(${hue}deg) saturate(220%)`
        for (let y = Math.round(height * 0.12); y < height; y += Math.max(38, Math.round(height / 9))) {
          context.save()
          context.beginPath()
          context.rect(0, y, width, band)
          context.clip()
          drawSource(offset, 0)
          context.restore()
        }
        context.restore()
      }
      break
    }
    case 'Sparkle / Dust': {
      context.globalCompositeOperation = 'screen'
      context.fillStyle = '#fff3d6'
      for (let index = 0; index < 115; index++) {
        const x = random() * width
        const y = random() * height
        const size = index % 12 === 0 ? 2 : 1
        context.globalAlpha = 0.15 + random() * 0.32
        context.fillRect(x, y, size, size)
      }
      for (let index = 0; index < 7; index++) {
        const x = random() * width
        const y = random() * height
        const size = Math.max(3, Math.min(width, height) * 0.009)
        context.globalAlpha = 0.32
        context.fillRect(x - size, y, size * 2, 1)
        context.fillRect(x, y - size, 1, size * 2)
      }
      break
    }
    case 'None':
      break
  }
  context.restore()
}

function makeEditedFile(photo: EditorPhoto, edit: Edit): Promise<File> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const swapped = Math.abs(edit.rotation) % 180 === 90
      const width = swapped ? image.naturalHeight : image.naturalWidth
      const height = swapped ? image.naturalWidth : image.naturalHeight
      const transformed = document.createElement('canvas')
      transformed.width = width
      transformed.height = height
      const transformContext = transformed.getContext('2d')
      if (!transformContext) return reject(new Error('Your browser could not prepare this image.'))
      transformContext.translate(width / 2, height / 2)
      transformContext.rotate(edit.rotation * Math.PI / 180)
      transformContext.scale(edit.flipH ? -1 : 1, edit.flipV ? -1 : 1)
      transformContext.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2)

      const ratios: Record<Aspect, number> = {
        Original: width / height,
        '1:1': 1,
        '4:5': 4 / 5,
        '16:9': 16 / 9,
      }
      const ratio = ratios[edit.aspect]
      let cropWidth = Math.min(width, height * ratio)
      let cropHeight = cropWidth / ratio
      if (cropHeight > height) {
        cropHeight = height
        cropWidth = cropHeight * ratio
      }
      cropWidth /= edit.zoom
      cropHeight /= edit.zoom
      const outputScale = Math.min(1, 4096 / Math.max(cropWidth, cropHeight))
      const output = document.createElement('canvas')
      output.width = Math.max(1, Math.round(cropWidth * outputScale))
      output.height = Math.max(1, Math.round(cropHeight * outputScale))
      const context = output.getContext('2d')
      if (!context) return reject(new Error('Your browser could not export this image.'))
      context.filter = filterStyle(edit)
      const crop = {
        x: (width - cropWidth) / 2,
        y: (height - cropHeight) / 2,
        width: cropWidth,
        height: cropHeight,
      }
      context.drawImage(
        transformed,
        crop.x,
        crop.y,
        cropWidth,
        cropHeight,
        0,
        0,
        output.width,
        output.height,
      )
      drawEffect(context, output, edit, transformed, crop)
      const type = photo.file.type === 'image/png' ? 'image/png' : 'image/jpeg'
      output.toBlob((blob) => {
        if (!blob) return reject(new Error('Your browser could not export this image.'))
        const name = photo.file.name.replace(/\.[^.]+$/, '')
        resolve(new File([blob], `${name}-edited.${type === 'image/png' ? 'png' : 'jpg'}`, { type, lastModified: Date.now() }))
      }, type, type === 'image/jpeg' ? 0.92 : undefined)
    }
    image.onerror = () => reject(new Error(`Could not load ${photo.file.name}.`))
    image.src = photo.url
  })
}

export function PhotoEditor({ photos, onBack, onDone }: {
  photos: EditorPhoto[]
  onBack: () => void
  onDone: (files: File[]) => void
}) {
  const [active, setActive] = useState(0)
  const [edits, setEdits] = useState<Edit[]>(() => photos.map(() => ({ ...DEFAULT_EDIT })))
  const [naturalRatio, setNaturalRatio] = useState(4 / 3)
  const [tab, setTab] = useState<'Crop' | 'Filters' | 'Effects' | 'Adjust'>('Crop')
  const [showGrid, setShowGrid] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [dragStart, setDragStart] = useState<{ y: number; zoom: number } | null>(null)
  const photo = photos[active]
  const edit = edits[active] ?? DEFAULT_EDIT
  const ratio = edit.aspect === 'Original'
    ? String(edit.rotation % 180 === 90 ? 1 / naturalRatio : naturalRatio)
    : edit.aspect === '1:1' ? '1 / 1' : edit.aspect === '4:5' ? '4 / 5' : '16 / 9'
  const update = (changes: Partial<Edit>) => setEdits(current => current.map((item, index) => index === active ? { ...item, ...changes } : item))
  const reset = () => update({ aspect: 'Original', rotation: 0, flipH: false, flipV: false, zoom: 1 })

  const exportPhotos = async () => {
    setExporting(true)
    setError('')
    try {
      const files = await Promise.all(photos.map((item, index) => makeEditedFile(item, edits[index] ?? DEFAULT_EDIT)))
      onDone(files)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not export the edited photos.')
    } finally {
      setExporting(false)
    }
  }

  const changeZoom = (zoom: number) => update({ zoom: Math.max(1, Math.min(3, zoom)) })
  const aspect = (value: Aspect) => update({ aspect: value, zoom: 1 })

  return (
    <div className="photo-editor-backdrop" role="presentation">
      <section className="photo-editor" role="dialog" aria-modal="true" aria-label="KikiChat Creator Studio">
        <header className="photo-editor-header">
          <button type="button" className="photo-editor-back" onClick={onBack} disabled={exporting}><ArrowLeft size={17} /> <span>Back</span></button>
          <div className="photo-editor-title"><strong>Edit Photo</strong><small>KikiChat Creator Studio</small></div>
          <button type="button" className="photo-editor-next" onClick={exportPhotos} disabled={exporting}>
            {exporting ? 'Exporting…' : <>Next <ArrowRight size={16} /></>}
          </button>
        </header>
        <div className="photo-editor-body">
          <main className="photo-editor-stage">
            <div className="photo-preview-wrap">
              <div className="photo-preview" style={{ aspectRatio: ratio }}>
                <img src={photo.url} alt={`Photo ${active + 1}`} onLoad={event => setNaturalRatio(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)} style={{
                  filter: filterStyle(edit),
                  transform: `rotate(${edit.rotation}deg) scale(${edit.zoom * (edit.flipH ? -1 : 1)}, ${edit.zoom * (edit.flipV ? -1 : 1)})`,
                }} />
                {edit.effect !== 'None' && <div className={`photo-effect-overlay effect-${EFFECT_CLASS[edit.effect]}`} />}
                <div className={`photo-crop-frame ${showGrid ? '' : 'grid-hidden'}`} style={{ width: `${100 / edit.zoom}%`, height: `${100 / edit.zoom}%` }}>
                  {showGrid && <div className="photo-thirds-grid"><i /><i /><i /><i /></div>}
                  {(['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const).map(corner => (
                    <button key={corner} type="button" className={`photo-crop-handle ${corner}`} aria-label="Resize crop frame"
                      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDragStart({ y: event.clientY, zoom: edit.zoom }) }}
                      onPointerMove={(event) => { if (dragStart) changeZoom(dragStart.zoom + (dragStart.y - event.clientY) / 180) }}
                      onPointerUp={() => setDragStart(null)} onPointerCancel={() => setDragStart(null)} />
                  ))}
                </div>
              </div>
            </div>
            <div className="photo-stage-tools">
              <div className="photo-zoom-control">
                <button type="button" aria-label="Zoom out" onClick={() => changeZoom(edit.zoom - 0.1)}><ZoomOut size={17} /></button>
                <input aria-label="Zoom" type="range" min="1" max="3" step="0.01" value={edit.zoom} onChange={event => changeZoom(Number(event.target.value))} />
                <button type="button" aria-label="Zoom in" onClick={() => changeZoom(edit.zoom + 0.1)}><ZoomIn size={17} /></button>
              </div>
              <button type="button" className={`photo-tool-button ${showGrid ? 'selected' : ''}`} aria-label="Toggle crop grid" onClick={() => setShowGrid(value => !value)}><Grid2X2 size={18} /></button>
              <button type="button" className="photo-tool-button" aria-label="Reset framing" onClick={reset}><RotateCcw size={17} /></button>
            </div>
            {photos.length > 1 && (
              <div className="photo-thumbnail-strip">
                <span className="photo-counter">{active + 1}/{photos.length}</span>
                {photos.map((item, index) => (
                  <button type="button" key={item.id} className={`photo-thumbnail ${active === index ? 'active' : ''}`} onClick={() => { setActive(index); setDragStart(null) }} aria-label={`Edit photo ${index + 1}`}>
                    <img src={item.url} alt="" />
                  </button>
                ))}
                <div className="photo-pagination" aria-label={`${active + 1} of ${photos.length} photos`}>
                  {photos.map((item, index) => <button type="button" key={item.id} aria-label={`Photo ${index + 1}`} className={active === index ? 'active' : ''} onClick={() => setActive(index)} />)}
                </div>
              </div>
            )}
          </main>
          <aside className="photo-editor-inspector">
            <nav className="photo-editor-tabs" aria-label="Editing tools">
              {([
                ['Crop', Crop],
                ['Filters', Droplets],
                ['Effects', Sparkles],
                ['Adjust', SlidersHorizontal],
              ] as const).map(([label, Icon]) => (
                <button type="button" key={label} className={tab === label ? 'active' : ''} onClick={() => setTab(label)}><Icon size={16} />{label}</button>
              ))}
            </nav>
            <div className="photo-editor-controls">
              {tab === 'Crop' && <>
                <section className="photo-control-section">
                  <h3>Aspect Ratio</h3>
                  <div className="photo-aspect-options">
                    {ASPECTS.map(value => <button type="button" key={value} className={edit.aspect === value ? 'active' : ''} onClick={() => aspect(value)}>
                      <span className={`aspect-glyph aspect-${value === 'Original' ? 'original' : value.replace(':', '-')}`} />
                      <strong>{value === 'Original' ? 'Original' : value}</strong><small>{value === '1:1' ? 'Square' : value === '4:5' ? 'Portrait' : value === '16:9' ? 'Wide' : 'Photo'}</small>
                    </button>)}
                  </div>
                </section>
                <section className="photo-control-section">
                  <h3>Rotate &amp; Flip</h3>
                  <div className="photo-transform-options">
                    <button type="button" onClick={() => update({ rotation: (edit.rotation + 90) % 360 })}><RotateCw size={18} /><span>Rotate 90°</span></button>
                    <button type="button" className={edit.flipH ? 'active' : ''} onClick={() => update({ flipH: !edit.flipH })}><FlipHorizontal size={18} /><span>Flip Horizontal</span></button>
                    <button type="button" className={edit.flipV ? 'active' : ''} onClick={() => update({ flipV: !edit.flipV })}><FlipVertical size={18} /><span>Flip Vertical</span></button>
                  </div>
                </section>
              </>}
              {tab === 'Filters' && <section className="photo-control-section">
                <h3>Filters</h3>
                <div className="photo-filter-list" aria-label="Photo filters">
                  {FILTERS.map(value => <button type="button" key={value} className={edit.filter === value ? 'active' : ''} onClick={() => update({ filter: value })}>
                    <img src={photo.url} alt="" style={{ filter: filterStyle({ ...edit, filter: value }) }} />
                    <span>{value}</span>
                  </button>)}
                </div>
              </section>}
              {tab === 'Effects' && <section className="photo-control-section">
                <h3>Effects</h3>
                <div className="photo-effects-list" aria-label="Photo effects">
                  {EFFECTS.map(value => <button type="button" key={value} className={edit.effect === value ? 'active' : ''} onClick={() => update({ effect: value })}>
                    <span className="photo-effect-preview">
                      <img src={photo.url} alt="" style={{ filter: filterStyle(edit) }} />
                      {value !== 'None' && <span className={`photo-effect-overlay effect-${EFFECT_CLASS[value]}`} />}
                    </span>
                    <span>{value}</span>
                  </button>)}
                </div>
              </section>}
              {tab === 'Adjust' && <section className="photo-control-section photo-adjustments">
                <h3>Adjustments</h3>
                {ADJUSTMENTS.map(({ key, label, Icon }) => <div className="photo-adjustment" key={key}>
                  <div className="photo-adjustment-label"><span><Icon size={15} />{label}</span>
                    <button type="button" onDoubleClick={() => update({ [key]: 0 })} onClick={() => update({ [key]: 0 })} aria-label={`Reset ${label}`}>{edit[key] > 0 ? '+' : ''}{edit[key]}</button>
                  </div>
                  <input aria-label={label} type="range" min="-100" max="100" value={edit[key]} onChange={event => update({ [key]: Number(event.target.value) })} />
                </div>)}
              </section>}
            </div>
            {error && <p className="photo-editor-error" role="alert">{error}</p>}
          </aside>
        </div>
      </section>
    </div>
  )
}
