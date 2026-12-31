import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Copy, ImagePlus, Trash2, Type } from 'lucide-react'
import { EFFECTS, FILTERS, grade, NEUTRAL, NO_LOOK, SLIDERS, type Look } from './color'
import { FONTS, makeLayer, uid, type Layer } from './layers'
import { Chips, FileButton, Slider } from './ui'

type SetLook = (change: Partial<Look>, key?: string) => void

/** Small previews of every filter or effect, made from the current picture. */
function useThumbs(sample: HTMLCanvasElement | null, names: string[], make: (name: string) => Look) {
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!sample) return
    setThumbs(Object.fromEntries(names.map((n) => [n, grade(sample, make(n), 1.3).toDataURL('image/jpeg', .7)])))
  }, [sample]) // eslint-disable-line react-hooks/exhaustive-deps
  return thumbs
}
function Gallery({ names, thumbs, value, set }: { names: string[]; thumbs: Record<string, string>; value: string; set: (n: string) => void }) {
  return <div className="st-gallery">{names.map((n) => <button type="button" key={n} aria-pressed={value === n} onClick={() => set(n)}>
    {thumbs[n] ? <img src={thumbs[n]} alt="" /> : <i />}<span>{n}</span></button>)}</div>
}

export function FilterPanel({ look, set, sample }: { look: Look; set: SetLook; sample: HTMLCanvasElement | null }) {
  const names = Object.keys(FILTERS)
  const thumbs = useThumbs(sample, names, (filter) => ({ ...NO_LOOK, filter }))
  return <>
    {look.filter !== 'Original' && <Slider label="Filter strength" value={look.strength} set={(strength) => set({ strength }, 'strength')} min={0} reset={100} unit="%" />}
    <Gallery names={names} thumbs={thumbs} value={look.filter} set={(filter) => set({ filter, strength: 100 })} />
  </>
}
export function EffectPanel({ look, set, sample }: { look: Look; set: SetLook; sample: HTMLCanvasElement | null }) {
  const thumbs = useThumbs(sample, EFFECTS, (effect) => ({ ...NO_LOOK, effect, amount: 80 }))
  return <>
    {look.effect !== 'None' && <Slider label="Intensity" value={look.amount} set={(amount) => set({ amount }, 'amount')} min={0} reset={60} unit="%" />}
    <Gallery names={EFFECTS} thumbs={thumbs} value={look.effect} set={(effect) => set({ effect })} />
  </>
}
export function AdjustPanel({ look, set }: { look: Look; set: SetLook }) {
  return <>
    {SLIDERS.map(({ group, items }) => <div className="st-group" key={group}><h4>{group}</h4>
      {items.map(([key, label, min]) => <Slider key={key} label={label} min={min} value={look.adjust[key]} set={(v) => set({ adjust: { ...look.adjust, [key]: v } }, key)} />)}
    </div>)}
    <button type="button" onClick={() => set({ adjust: NEUTRAL })}>Reset all adjustments</button>
  </>
}

const EMOJI = '🔥 ❤️ 😂 😍 🥰 😎 🤩 😢 😮 🎉 ✨ ⭐ 👑 💯 👏 🙌 👍 🙏 💪 📍 🎵 📸 🎬 ☀️ 🌙 🌈 🌸 🍕 ☕ ⚽ 🏆 🚀 💥 💬 ➡️ ⬅️ ⬆️ ⬇️ ✅ ❌ 🇷🇼'.split(' ')
const PRESETS: [string, Partial<Layer>][] = [
  ['Heading', { size: .11 }], ['Caption', { size: .06, bg: '#000000b0' }], ['Outline', { font: 'Impact', outline: '#000000', shadow: false, size: .11 }],
  ['Neon', { color: '#FFFFFF', outline: '#A3A3A3', font: 'Modern' }], ['Label', { bg: '#ffffff', color: '#111111', size: .06 }], ['Elegant', { font: 'Classic', italic: true, bold: false }],
]

export function OverlayPanel({ mode, layers, selected, select, change, addAt, duration }: {
  mode: 'text' | 'sticker'; layers: Layer[]; selected: string; select: (id: string) => void
  change: (next: (all: Layer[]) => Layer[], key?: string) => void; addAt: number; duration?: number
}) {
  const timing = duration !== undefined ? { start: addAt, end: Math.min(duration, addAt + 3) } : {}
  const add = (l: Layer) => { change((all) => [...all, l]); select(l.id) }
  const l = layers.find((x) => x.id === selected)
  const patch = (p: Partial<Layer>, key = '') => change((all) => all.map((x) => x.id === selected ? { ...x, ...p } : x), key && `${selected}${key}`)
  const order = (step: number) => change((all) => { const i = all.findIndex((x) => x.id === selected), j = i + step; if (j < 0 || j >= all.length) return all; const n = [...all]; [n[i], n[j]] = [n[j], n[i]]; return n })
  const optional = (label: string, key: 'bg' | 'outline', fallback: string) => <label className="st-color"><input type="checkbox" checked={Boolean(l![key])} onChange={(e) => patch({ [key]: e.target.checked ? fallback : '' })} />{label}
    {l![key] && <input type="color" aria-label={`${label} colour`} value={l![key].slice(0, 7)} onChange={(e) => patch({ [key]: e.target.value }, key)} />}</label>
  return <>
    {mode === 'text' ? <>
      <button type="button" className="st-primary" onClick={() => add(makeLayer('text', 'Your text', timing))}><Type size={16} />Add text</button>
      <div className="st-row">{PRESETS.map(([name, more]) => <button type="button" key={name} onClick={() => add(makeLayer('text', name, { ...more, ...timing }))}>{name}</button>)}</div>
    </> : <>
      <FileButton accept="image/png,image/jpeg,image/webp" onFiles={([f]) => add(makeLayer('image', f.name, { src: URL.createObjectURL(f), ...timing }))}><ImagePlus size={16} />Add your own picture or logo</FileButton>
      <div className="st-emoji">{EMOJI.map((e) => <button type="button" key={e} aria-label={`Add ${e}`} onClick={() => add(makeLayer('sticker', e, timing))}>{e}</button>)}</div>
    </>}
    {l ? <div className="st-group st-selected">
      <h4>Selected {l.kind === 'image' ? 'picture' : l.kind}</h4>
      {l.kind === 'text' && <>
        <EmojiField><textarea aria-label="Text" rows={2} value={l.text} onChange={(e) => patch({ text: e.target.value }, 'text')} /></EmojiField>
        <Chips options={Object.keys(FONTS)} value={l.font} set={(font) => patch({ font })} />
        <div className="st-row">
          <button type="button" aria-pressed={l.bold} onClick={() => patch({ bold: !l.bold })}><b>Bold</b></button>
          <button type="button" aria-pressed={l.italic} onClick={() => patch({ italic: !l.italic })}><i>Italic</i></button>
          <button type="button" aria-pressed={l.shadow} onClick={() => patch({ shadow: !l.shadow })}>Shadow</button>
          <input type="color" aria-label="Text colour" value={l.color} onChange={(e) => patch({ color: e.target.value }, 'color')} />
        </div>
        <div className="st-row">{optional('Background', 'bg', '#000000')}{optional('Outline', 'outline', '#000000')}</div>
      </>}
      <Slider label="Size" min={.02} max={1} step={.005} reset={.1} value={l.size} set={(size) => patch({ size }, 'size')} />
      <Slider label="Rotation" min={-180} max={180} value={l.rotation} set={(rotation) => patch({ rotation }, 'rot')} unit="°" />
      <Slider label="Opacity" min={0} max={1} step={.01} reset={1} value={l.opacity} set={(opacity) => patch({ opacity }, 'op')} />
      {duration !== undefined && <>
        <Slider label="Appears at" min={0} max={duration} step={.1} value={l.start} set={(start) => patch({ start: Math.min(start, l.end - .2) }, 'start')} unit="s" />
        <Slider label="Disappears at" min={0} max={duration} step={.1} reset={duration} value={Math.min(l.end, duration)} set={(end) => patch({ end: Math.max(end, l.start + .2) }, 'end')} unit="s" />
        <Chips label="Animation" options={['none', 'fade', 'pop', 'slide']} value={l.animation} set={(animation) => patch({ animation })} />
      </>}
      <div className="st-row">
        <button type="button" onClick={() => order(1)}><ArrowUp size={15} />Forward</button>
        <button type="button" onClick={() => order(-1)}><ArrowDown size={15} />Back</button>
        <button type="button" onClick={() => add({ ...l, id: uid(), x: Math.min(.95, l.x + .05), y: Math.min(.95, l.y + .05) })}><Copy size={15} />Duplicate</button>
        <button type="button" className="st-danger" onClick={() => { change((all) => all.filter((x) => x.id !== selected)); select('') }}><Trash2 size={15} />Delete</button>
      </div>
    </div> : <p className="st-hint">Tap an item on the preview to edit it. Drag to move; use the round handle to resize and rotate.</p>}
  </>
}
