import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpFromLine, Blend, Captions, Circle, Copy, Download, FilePlus2, FlipVertical2, Mic, Moon, MoveRight, Music2, PanelRight, Pause, Play, RotateCw, Scissors, SkipBack, SlidersHorizontal, Smile, Sparkles, Square, Sun, Trash2, Type, Volume2, VolumeX, Wand2, ZoomIn } from 'lucide-react'
import { AdjustPanel, EffectPanel, FilterPanel, OverlayPanel } from './panels'
import { FONTS, uid, type Layer } from './layers'
import { loadMedia, makeThumbs } from './media'
import { lengthOf, VIDEO_FORMATS, VideoEngine } from './videoEngine'
import { clock, freshProject, layout, makeClip, parseSubtitles, splitAt, toSrt, TRANSITIONS, type Transition, type Clip, type Cue, type Media, type Project, type SavedVideo, type Sound } from './videoModel'
import { Stage } from './Stage'
import { Timeline, type Selection } from './Timeline'
import { baseName, Chips, Dialog, download, FileButton, megabytes, Section, Shell, Slider, useHistory } from './ui'
import type { Look } from './color'
import { MusicPicker } from '../music/MusicPicker'

const TOOLS = [
  { id: 'clip', label: 'Edit', icon: <Scissors size={20} /> }, { id: 'media', label: 'Media', icon: <FilePlus2 size={20} /> },
  { id: 'audio', label: 'Audio', icon: <Music2 size={20} /> }, { id: 'text', label: 'Text', icon: <Type size={20} /> },
  { id: 'subtitles', label: 'Subtitles', icon: <Captions size={20} /> }, { id: 'sticker', label: 'Stickers', icon: <Smile size={20} /> },
  { id: 'filters', label: 'Filters', icon: <Wand2 size={20} /> }, { id: 'adjust', label: 'Adjust', icon: <SlidersHorizontal size={20} /> },
  { id: 'effects', label: 'Effects', icon: <Sparkles size={20} /> }, { id: 'transitions', label: 'Transitions', icon: <Blend size={20} /> },
]

const TRANSITION_ICONS: Record<Transition, ReactNode> = {
  none: <Scissors />, crossfade: <Blend />, black: <Moon />, white: <Sun />, slide: <MoveRight />,
  rise: <ArrowUpFromLine />, wipe: <PanelRight />, circle: <Circle />, zoom: <ZoomIn />,
}

export function VideoStudio({ source, saved, onClose, onDone, doneLabel = 'Use video', maxBytes = 100 * 1048576, maxSeconds }: {
  source: File; saved?: SavedVideo; onClose: () => void; onDone: (file: File, project: SavedVideo) => void
  doneLabel?: string; maxBytes?: number; maxSeconds?: number
}) {
  const history = useHistory<Project>(() => saved?.project ?? freshProject())
  const project = history.value
  const [media, setMedia] = useState<Map<string, Media>>(() => new Map())
  const [opened] = useState(() => ({ project: saved?.project }))
  const [tool, setTool] = useState('clip')
  const [selection, setSelection] = useState<Selection>(null)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState('Opening your video…')
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState(false)
  const [music, setMusic] = useState(false)
  const [res, setRes] = useState(maxSeconds ? 720 : 1080)
  const [fps, setFps] = useState(30)
  const [format, setFormat] = useState(VIDEO_FORMATS[0]?.[0] ?? '')
  const [quality, setQuality] = useState(1)
  const [job, setJob] = useState(false)
  const [result, setResult] = useState<{ file: File; url: string } | null>(null)
  const [mic, setMic] = useState<MediaRecorder | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<VideoEngine | null>(null)
  const live = useRef({ project, media })
  live.current = { project, media }

  const placed = layout(project.clips)
  const total = lengthOf(project)

  useEffect(() => {
    let shown = { at: 0, playing: false }
    const e = new VideoEngine(() => canvas.current, () => live.current.project, () => live.current.media, (t, p) => {
      const now = performance.now()
      // The screen's clock only needs to refresh a few times a second.
      if (now - shown.at < 60 && p === shown.playing) return
      shown = { at: now, playing: p }
      setTime(t); setPlaying(p)
    })
    engine.current = e
    return () => { e.dispose(); engine.current = null }
  }, [])

  const register = (m: Media) => {
    setMedia((all) => new Map(all).set(m.id, m))
    void makeThumbs(m).then((thumbs) => { if (thumbs.length) setMedia((all) => new Map(all).set(m.id, { ...m, thumbs })) })
  }
  const addFiles = async (files: File[]) => {
    setError('')
    for (const file of files) {
      setLoading(`Adding ${file.name}…`)
      try {
        const m = await loadMedia(file)
        register(m)
        if (m.kind === 'audio') history.set((p) => ({ ...p, sounds: [...p.sounds, { id: uid(), media: m.id, start: engine.current?.time ?? 0, in: 0, out: m.duration, volume: .8, fadeIn: 0, fadeOut: 0 }] }))
        else history.set((p) => ({ ...p, clips: [...p.clips, makeClip(m)] }))
      } catch (e) { setError((e as Error).message) }
    }
    setLoading('')
  }
  const started = useRef(false)
  const urls = useRef(new Set<string>())
  media.forEach((m) => urls.current.add(m.url))
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (saved) void Promise.all(saved.media.map((m) => loadMedia(m.file, m.id).then(register))).then(() => setLoading(''), (e: Error) => { setError(e.message); setLoading('') })
    else void loadMedia(source).then((m) => {
      register(m)
      const ratio = (['9:16', '4:5', '1:1', '16:9'] as const).reduce((best, r) => {
        const [a, b] = r.split(':').map(Number), [c, d] = best.split(':').map(Number)
        return Math.abs(Math.log(m.w / m.h) - Math.log(a / b)) < Math.abs(Math.log(m.w / m.h) - Math.log(c / d)) ? r : best
      })
      const first = { ...freshProject(), ratio, clips: [makeClip(m)] }
      opened.project = first
      history.reset(first); setLoading('')
    }, (e: Error) => { setError(e.message); setLoading('') })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Delayed, so React's development double-mount keeps the addresses alive.
  const revoke = useRef(0)
  useEffect(() => { window.clearTimeout(revoke.current); const all = urls.current; return () => { revoke.current = window.setTimeout(() => all.forEach((u) => URL.revokeObjectURL(u))) } }, [])

  const seek = (t: number) => { engine.current?.seek(t); setTime(engine.current?.time ?? 0) }
  const pause = () => { engine.current?.pause(); setPlaying(false) }
  const toggle = () => { if (playing) pause(); else void engine.current?.play() }

  // Clip tools act on the selected clip, or else on the one under the playhead.
  const current = (selection?.type === 'clip' ? placed.find((p) => p.clip.id === selection.id) : undefined)
    ?? placed.find((p) => time >= p.start && time < p.end) ?? placed.at(-1)
  const clip = current?.clip
  const patchClip = (change: Partial<Clip>, key = '') => { if (clip) history.set((p) => ({ ...p, clips: p.clips.map((c) => c.id === clip.id ? { ...c, ...change } : c) }), key && clip.id + key) }
  const setLook = (change: Partial<Look>, key = '') => { if (clip) patchClip({ look: { ...clip.look, ...change } }, key) }
  const patch = (change: Partial<Project>, key = '') => history.set((p) => ({ ...p, ...change }), key)
  const patchCue = (id: string, change: Partial<Cue>, key = '') => history.set((p) => ({ ...p, cues: p.cues.map((c) => c.id === id ? { ...c, ...change } : c) }), key && id + key)
  const sound = selection?.type === 'sound' ? project.sounds.find((s) => s.id === selection.id) : project.sounds[0]
  const patchSound = (change: Partial<Sound>, key = '') => { if (sound) history.set((p) => ({ ...p, sounds: p.sounds.map((s) => s.id === sound.id ? { ...s, ...change } : s) }), key && sound.id + key) }

  const split = () => {
    const next = splitAt(project.clips, time)
    if (!next) return setError('Move the playhead inside a clip, away from its edges, to split it.')
    setError(''); patch({ clips: next.clips }); setSelection({ type: 'clip', id: next.id })
  }
  const removeSelected = () => {
    const s = selection ?? (clip ? { type: 'clip' as const, id: clip.id } : null)
    if (!s) return
    if (s.type === 'clip' && project.clips.length < 2) return setError('A video needs at least one clip.')
    const field = ({ clip: 'clips', layer: 'layers', cue: 'cues', sound: 'sounds' } as const)[s.type]
    history.set((p) => ({ ...p, [field]: (p[field] as { id: string }[]).filter((x) => x.id !== s.id) }))
    setSelection(null); setError('')
  }
  const reorder = (id: string, to: number) => history.set((p) => {
    const clips = [...p.clips], from = clips.findIndex((c) => c.id === id)
    if (to < 0 || to >= clips.length || from === to) return p
    clips.splice(to, 0, ...clips.splice(from, 1))
    return { ...p, clips }
  })
  const setRange = (s: NonNullable<Selection>, from: number, to: number, key: string) => history.set((p) => {
    if (s.type === 'clip') return { ...p, clips: p.clips.map((c) => {
      if (c.id !== s.id) return c
      const limit = media.get(c.media)?.duration ?? c.out
      const start = Math.max(0, Math.min(from, c.out - .2))
      return { ...c, in: start, out: Math.min(limit, Math.max(to, start + .2)) }
    }) }
    const start = Math.max(0, Math.min(from, to - .2)), end = Math.max(to, start + .2)
    if (s.type === 'layer') return { ...p, layers: p.layers.map((l) => l.id === s.id ? { ...l, start, end } : l) }
    if (s.type === 'cue') return { ...p, cues: p.cues.map((c) => c.id === s.id ? { ...c, start, end } : c) }
    return { ...p, sounds: p.sounds.map((x) => {
      if (x.id !== s.id) return x
      const length = x.out - x.in, moved = Math.abs(end - start - length) < .001
      if (moved) return { ...x, start }
      const head = start - x.start, newIn = Math.max(0, x.in + head)
      return { ...x, start: x.start + newIn - x.in, in: newIn, out: Math.min(media.get(x.media)?.duration ?? x.out, Math.max(newIn + .2, x.out + (end - (x.start + length)))) }
    }) }
  }, key)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input, textarea, select, button, [role=button], [role=slider]') || e.ctrlKey || e.metaKey || job || dialog || music) return
      if (e.code === 'Space') { e.preventDefault(); toggle() }
      else if (e.key.toLowerCase() === 's') split()
      else if (e.key === 'Delete' || e.key === 'Backspace') removeSelected()
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') seek(time + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : .1))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const record = async () => {
    if (mic) { mic.stop(); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream), parts: Blob[] = [], at = engine.current!.time
      recorder.ondataavailable = (e) => parts.push(e.data)
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop()); setMic(null); pause(); engine.current?.monitor(true)
        const type = recorder.mimeType.split(';')[0] || 'audio/webm'
        const file = new File(parts, `voiceover.${type.split('/')[1]}`, { type: type.replace('video/', 'audio/') })
        engine.current?.seek(at)
        void addFiles([file])
      }
      recorder.start(); setMic(recorder)
      engine.current!.monitor(false) // stops the speakers feeding back into the microphone
      void engine.current!.play()
    } catch { setError('Allow microphone access to record a voiceover.') }
  }
  useEffect(() => () => { if (mic && mic.state !== 'inactive') { mic.onstop = null; mic.stop(); mic.stream.getTracks().forEach((t) => t.stop()) } }, [mic])

  const [rw, rh] = project.ratio.split(':').map(Number)
  const short = job ? res : 540, unit = short / Math.min(rw, rh)
  const width = Math.round(rw * unit / 2) * 2, height = Math.round(rh * unit / 2) * 2
  const bitrate = Math.round(({ 480: 2.5, 720: 5, 1080: 9, 1440: 16 }[res] ?? 9) * 1e6 * quality * (fps === 60 ? 1.4 : 1))
  const tooLong = maxSeconds !== undefined && total > maxSeconds + .5

  const dropResult = () => { setResult((r) => { if (r) URL.revokeObjectURL(r.url); return null }) }
  const exportVideo = async () => {
    dropResult(); setError(''); engine.current?.unlock(); setJob(true)
    // Wait for the canvas to take its export size.
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
    try {
      const blob = await engine.current!.record({ type: format, fps, bitrate })
      if (blob) {
        const ext = blob.type.split('/')[1]
        const file = new File([blob], `${baseName(source.name)}-edited.${ext}`, { type: blob.type, lastModified: Date.now() })
        setResult({ file, url: URL.createObjectURL(file) })
      }
    } catch { setError('This browser could not export at these settings. Try a lower resolution or another format.') }
    setJob(false); seek(0)
  }

  const sample = useMemo(() => {
    const m = clip && media.get(clip.media), src = m?.thumbs[Math.floor((m.thumbs.length - 1) / 2)]
    return src ?? ''
  }, [clip, media])
  const [sampleCanvas, setSampleCanvas] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => {
    if (!sample) return
    const img = new Image()
    img.onload = () => { const c = document.createElement('canvas'), k = 120 / Math.max(img.width, img.height); c.width = img.width * k; c.height = img.height * k; c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); setSampleCanvas(c) }
    img.src = sample
  }, [sample])

  const layerChange = (next: (all: Layer[]) => Layer[], key = '') => history.set((p) => ({ ...p, layers: next(p.layers) }), key)
  const selectedLayer = selection?.type === 'layer' ? selection.id : ''
  const select = (s: Selection) => {
    setSelection(s)
    if (!s) return
    if (s.type === 'layer') setTool(project.layers.find((l) => l.id === s.id)?.kind === 'text' ? 'text' : 'sticker')
    if (s.type === 'cue') setTool('subtitles')
    if (s.type === 'sound') setTool('audio')
    if (s.type === 'clip' && ['text', 'sticker', 'subtitles'].includes(tool)) setTool('clip')
    const range = s.type === 'clip' ? placed.find((p) => p.clip.id === s.id) : s.type === 'layer' ? project.layers.find((l) => l.id === s.id) : s.type === 'cue' ? project.cues.find((c) => c.id === s.id) : undefined
    if (range && (time < range.start || time >= range.end)) seek(range.start + .01)
  }

  const clipMedia = clip && media.get(clip.media)
  const needClip = clip ? <p className="st-hint">Applies to clip {current!.index + 1}. Tap a clip on the timeline to change which.</p> : null
  const everyClip = (change: Partial<Clip>, label: string) => project.clips.length > 1 && <button type="button" onClick={() => patch({ clips: project.clips.map((c) => ({ ...c, ...change })) })}>{label}</button>

  const panel = <>
    {tool === 'clip' && clip && <>
      {needClip}
      <div className="st-tiles">
        <button type="button" onClick={split}><Scissors />Split</button>
        <button type="button" onClick={() => patch({ clips: project.clips.flatMap((c) => c.id === clip.id ? [c, { ...c, id: uid() }] : [c]) })}><Copy />Duplicate</button>
        <button type="button" onClick={() => patchClip({ turns: (clip.turns + 1) % 4 })}><RotateCw />Rotate</button>
        <button type="button" aria-pressed={clip.flip} onClick={() => patchClip({ flip: !clip.flip })}><FlipVertical2 />Mirror</button>
        <button type="button" disabled={current!.index === 0} onClick={() => reorder(clip.id, current!.index - 1)}><ArrowLeft />Earlier</button>
        <button type="button" disabled={current!.index === project.clips.length - 1} onClick={() => reorder(clip.id, current!.index + 1)}><ArrowRight />Later</button>
        <button type="button" className="st-danger" disabled={project.clips.length < 2} onClick={() => { patch({ clips: project.clips.filter((c) => c.id !== clip.id) }); setSelection(null) }}><Trash2 />Delete</button>
      </div>
      {clipMedia?.kind === 'image'
        ? <Section title="Length"><Slider label="Photo duration" min={.5} max={30} step={.1} reset={3} unit="s" value={clip.out} set={(out) => patchClip({ out }, 'out')} /></Section>
        : <>
          <Section title="Trim">
            <Slider label="Trim start" min={0} max={clipMedia?.duration ?? clip.out} step={.05} unit="s" value={clip.in} set={(v) => { patchClip({ in: Math.min(v, clip.out - .2) }, 'in'); seek(current!.start) }} />
            <Slider label="Trim end" min={0} max={clipMedia?.duration ?? clip.out} step={.05} reset={clipMedia?.duration} unit="s" value={clip.out} set={(v) => { const out = Math.max(v, clip.in + .2); patchClip({ out }, 'outv'); seek(current!.start + (out - clip.in) / clip.speed - .05) }} />
          </Section>
          <Section title="Speed">
            <Chips options={[.25, .5, 1, 1.5, 2, 3, 4].map((v) => [v, `${v}x`] as [number, string])} value={clip.speed} set={(speed) => patchClip({ speed })} />
            <Slider label="Custom speed" min={.25} max={4} step={.05} reset={1} unit="x" value={clip.speed} set={(speed) => patchClip({ speed }, 'speed')} />
          </Section>
        </>}
      <Section title="Frame">
        <Chips label="Framing" options={[['contain', 'Fit'], ['cover', 'Fill']]} value={clip.fit} set={(fit) => patchClip({ fit })} />
        <Slider label="Zoom" min={1} max={3} step={.01} reset={1} unit="x" value={clip.zoom} set={(zoom) => patchClip({ zoom }, 'zoom')} />
        <Chips label="Motion" options={[['none', 'Still'], ['in', 'Zoom in'], ['out', 'Zoom out']]} value={clip.motion} set={(motion) => patchClip({ motion })} />
      </Section>
    </>}
    {tool === 'media' && <>
      <div className="st-drop"><FileButton accept="video/*,image/*" multiple onFiles={(f) => void addFiles(f)}><FilePlus2 size={22} />Add videos or photos</FileButton></div>
      <p className="st-hint">New clips join the end of the timeline and merge into one video.</p>
      <Chips label="Video shape" options={['9:16', '4:5', '1:1', '16:9']} value={project.ratio} set={(ratio) => patch({ ratio })} />
      <Chips label="Background behind fitted clips" options={[['black', 'Black'], ['white', 'White'], ['blur', 'Blur']]} value={project.background} set={(background) => patch({ background })} />
    </>}
    {tool === 'audio' && <>
      {clip && clipMedia?.kind === 'video' && <div className="st-group"><h4>Sound of clip {current!.index + 1}</h4>
        <button type="button" aria-pressed={clip.muted} onClick={() => patchClip({ muted: !clip.muted })}>{clip.muted ? <><VolumeX size={16} />Muted</> : <><Volume2 size={16} />Mute clip</>}</button>
        <Slider label="Clip volume" min={0} max={2} step={.05} reset={1} value={clip.volume} set={(volume) => patchClip({ volume }, 'vol')} />
        <Slider label="Fade in" min={0} max={5} step={.1} unit="s" value={clip.fadeIn} set={(fadeIn) => patchClip({ fadeIn }, 'fi')} />
        <Slider label="Fade out" min={0} max={5} step={.1} unit="s" value={clip.fadeOut} set={(fadeOut) => patchClip({ fadeOut }, 'fo')} />
      </div>}
      <Section title="Overall"><Slider label="All clip sound" min={0} max={2} step={.05} reset={1} value={project.master} set={(master) => patch({ master }, 'master')} /></Section>
      <div className="st-group"><h4>Music and voiceover</h4>
        <button type="button" className="st-primary" onClick={() => { pause(); setMusic(true) }}><Music2 size={16} />Add a song at {clock(time)}</button>
        <button type="button" onClick={() => void record()}>{mic ? <><Square size={15} />Stop recording</> : <><Mic size={15} />Record voiceover at playhead</>}</button>
        {project.sounds.length > 1 && <Chips options={project.sounds.map((s, i) => [s.id, `Track ${i + 1}`] as [string, string])} value={sound?.id ?? ''} set={(id) => setSelection({ type: 'sound', id })} />}
      </div>
      {sound && <div className="st-group st-selected"><h4>{media.get(sound.media)?.file.name}</h4>
        <Slider label="Volume" min={0} max={1.5} step={.05} reset={.8} value={sound.volume} set={(volume) => patchSound({ volume }, 'v')} />
        <Slider label="Starts at" min={0} max={total} step={.1} unit="s" value={sound.start} set={(start) => patchSound({ start }, 's')} />
        <Slider label="Skip into track" min={0} max={Math.max(0, sound.out - .2)} step={.1} unit="s" value={sound.in} set={(v) => patchSound({ in: v }, 'in')} />
        <Slider label="Fade in" min={0} max={8} step={.1} unit="s" value={sound.fadeIn} set={(fadeIn) => patchSound({ fadeIn }, 'fi')} />
        <Slider label="Fade out" min={0} max={8} step={.1} unit="s" value={sound.fadeOut} set={(fadeOut) => patchSound({ fadeOut }, 'fo')} />
        <button type="button" className="st-danger" onClick={() => { patch({ sounds: project.sounds.filter((s) => s.id !== sound.id) }); setSelection(null) }}><Trash2 size={15} />Remove track</button>
      </div>}
    </>}
    {(tool === 'text' || tool === 'sticker') && <OverlayPanel mode={tool} layers={project.layers} selected={selectedLayer} select={(id) => setSelection(id ? { type: 'layer', id } : null)} change={layerChange} addAt={Math.min(time, Math.max(0, total - 1))} duration={total} />}
    {tool === 'subtitles' && <>
      <button type="button" className="st-primary" onClick={() => { const start = Math.min(time, Math.max(0, total - .5)), id = uid(); patch({ cues: [...project.cues, { id, start, end: Math.min(total, start + 2.5), text: '' }].sort((a, b) => a.start - b.start) }); setSelection({ type: 'cue', id }); pause() }}><Captions size={16} />Add subtitle at {clock(time)}</button>
      <div className="st-row">
        <FileButton accept=".srt,.vtt,text/vtt" onFiles={([f]) => void f.text().then((t) => { const cues = parseSubtitles(t); if (!cues.length) return setError('No subtitles were found in that file.'); patch({ cues }) })}>Import .srt or .vtt</FileButton>
        <button type="button" disabled={!project.cues.length} onClick={() => download(new Blob([toSrt(project.cues)], { type: 'text/plain' }), `${baseName(source.name)}.srt`)}>Save .srt</button>
      </div>
      {project.cues.map((c) => <div key={c.id} className={`st-cue ${selection?.id === c.id ? 'st-selected' : ''}`} onFocus={() => setSelection({ type: 'cue', id: c.id })}>
        <EmojiField><textarea rows={2} aria-label="Subtitle text" placeholder="Type what is said" value={c.text} onChange={(e) => patchCue(c.id, { text: e.target.value }, 't')} /></EmojiField>
        <label>From<input type="number" step={.1} min={0} value={Number(c.start.toFixed(1))} onChange={(e) => patchCue(c.id, { start: Math.max(0, Math.min(Number(e.target.value), c.end - .2)) })} /></label>
        <label>To<input type="number" step={.1} min={0} value={Number(c.end.toFixed(1))} onChange={(e) => patchCue(c.id, { end: Math.max(Number(e.target.value), c.start + .2) })} /></label>
        <button type="button" aria-label="Delete subtitle" onClick={() => patch({ cues: project.cues.filter((x) => x.id !== c.id) })}><Trash2 size={15} /></button>
      </div>)}
      <div className="st-group"><h4>Subtitle style</h4>
        <Chips options={Object.keys(FONTS)} value={project.subStyle.font} set={(font) => patch({ subStyle: { ...project.subStyle, font } })} />
        <Slider label="Size" min={.03} max={.12} step={.005} reset={.05} value={project.subStyle.size} set={(size) => patch({ subStyle: { ...project.subStyle, size } }, 'ssize')} />
        <Slider label="Height on screen" min={.08} max={.92} step={.01} reset={.84} value={project.subStyle.y} set={(y) => patch({ subStyle: { ...project.subStyle, y } }, 'sy')} />
        <div className="st-row">
          <label className="st-color">Text<input type="color" value={project.subStyle.color} onChange={(e) => patch({ subStyle: { ...project.subStyle, color: e.target.value } }, 'sc')} /></label>
          <label className="st-color"><input type="checkbox" checked={Boolean(project.subStyle.bg)} onChange={(e) => patch({ subStyle: { ...project.subStyle, bg: e.target.checked ? '#000000b0' : '' } })} />Background</label>
        </div>
      </div>
    </>}
    {tool === 'filters' && clip && <>{needClip}<FilterPanel look={clip.look} set={setLook} sample={sampleCanvas} />{everyClip({ look: clip.look }, 'Apply to all clips')}</>}
    {tool === 'adjust' && clip && <>{needClip}<AdjustPanel look={clip.look} set={setLook} />{everyClip({ look: clip.look }, 'Apply to all clips')}</>}
    {tool === 'effects' && clip && <>{needClip}<EffectPanel look={clip.look} set={setLook} sample={sampleCanvas} />{everyClip({ look: clip.look }, 'Apply to all clips')}</>}
    {tool === 'transitions' && (project.clips.length < 2
      ? <><p className="st-hint">A transition joins two clips. Split a clip under Edit, or add another one.</p><FileButton accept="video/*,image/*" multiple onFiles={(f) => void addFiles(f)}>Add a clip</FileButton></>
      : current && (() => {
        const target = current.index === 0 ? project.clips[1] : current.clip, index = project.clips.indexOf(target)
        const change = (c: Partial<Clip>, key = '') => history.set((p) => ({ ...p, clips: p.clips.map((x) => x.id === target.id ? { ...x, ...c } : x) }), key)
        return <>
          <p className="st-hint">Between clip {index} and clip {index + 1}.</p>
          <div className="st-tiles">{TRANSITIONS.map(([transition, label]) => <button type="button" key={transition} aria-pressed={target.transition === transition}
            onClick={() => { change({ transition }); const at = layout(project.clips.map((c) => c === target ? { ...c, transition } : c))[index]; seek(Math.max(0, at.start - .5)); void engine.current?.play() }}>{TRANSITION_ICONS[transition]}{label}</button>)}</div>
          {target.transition !== 'none' && <Slider label="Duration" min={.2} max={2} step={.1} reset={.6} unit="s" value={target.transitionTime} set={(transitionTime) => change({ transitionTime }, 'tt')} />}
          {project.clips.length > 2 && <button type="button" onClick={() => patch({ clips: project.clips.map((c, i) => i ? { ...c, transition: target.transition, transitionTime: target.transitionTime } : c) })}>Use between all clips</button>}
        </>
      })())}
  </>

  return <Shell title="Video editor" tools={TOOLS} tool={tool} setTool={(t) => { setTool(t); if (selection?.type === 'layer') setSelection(null) }} history={history} onClose={onClose}
    dirty={history.value !== (opened.project ?? history.value)} busy={job} panel={panel}
    actions={<button className="st-primary" disabled={!project.clips.length || Boolean(loading) || job} onClick={() => { pause(); setDialog(true) }}><Download size={16} />Export</button>}
    view={<>
      {(error || loading) && <p className={error ? 'st-error' : 'st-note'} role={error ? 'alert' : 'status'}>{error || loading}</p>}
      <Stage canvas={canvas} width={width} height={height} layers={job ? [] : project.layers.filter((l) => time >= l.start && time < l.end)} selected={selectedLayer}
        select={(id) => select(id ? { type: 'layer', id } : null)} patch={(id, p, key) => layerChange((all) => all.map((l) => l.id === id ? { ...l, ...p } : l), key)} />
      <div className="st-bar">
        <div className="st-transport">
          <button className="st-icon" aria-label="Back to start" title="Back to start" disabled={job} onClick={() => seek(0)}><SkipBack size={18} /></button>
          <button className="st-play" aria-label={playing ? 'Pause' : 'Play'} disabled={job || !project.clips.length} onClick={toggle}>{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>
          <output>{clock(time)} <small>/ {clock(total)}</small></output>
          <button className="st-icon" aria-label="Split at playhead" title="Split (S)" disabled={job} onClick={split}><Scissors size={18} /></button>
          <button className="st-icon" aria-label="Delete selected" title="Delete" disabled={job} onClick={removeSelected}><Trash2 size={18} /></button>
        </div>
      </div>
      {music && <Dialog title="Add a song" close={() => setMusic(false)}>
        <MusicPicker asFile maxLength={600} defaultLength={Math.max(15, Math.ceil(total))} actionLabel="Add to video"
          onPick={({ file }) => { setMusic(false); if (file) void addFiles([file]) }} />
      </Dialog>}
      {(dialog || job) && <Dialog title={job ? 'Exporting your video' : result ? 'Your video is ready' : 'Export video'} close={job ? undefined : () => { setDialog(false); dropResult() }}>
        {job ? <>
          <progress max={total} value={time} />
          <p className="st-hint">{Math.round(time / (total || 1) * 100)}%. Export runs in real time. Keep this screen open.</p>
          <button onClick={() => engine.current?.cancel()}>Cancel export</button>
        </> : result ? <>
          <video className="st-result" src={result.url} controls playsInline />
          <p className="st-hint">{megabytes(result.file.size)}, {res}p {result.file.type.split('/')[1].toUpperCase()}</p>
          {(result.file.size > maxBytes) && <p role="alert">This is over the {Math.round(maxBytes / 1048576)} MB upload limit. You can still download it, or export again at a lower resolution.</p>}
          <div className="st-row end">
            <button onClick={dropResult}>Change settings</button>
            <button onClick={() => download(result.file, result.file.name)}><Download size={16} />Download</button>
            <button className="st-primary" disabled={result.file.size > maxBytes} onClick={() => onDone(result.file, { media: [...media.values()], project })}>{doneLabel}</button>
          </div>
        </> : !VIDEO_FORMATS.length ? <p role="alert">This browser cannot export video. Update it, or use Chrome, Edge or Safari.</p> : <>
          <Chips label="Resolution" options={[[480, '480p'], [720, '720p'], [1080, '1080p'], [1440, '1440p']]} value={res} set={setRes} />
          <Chips label="Frame rate" options={[[24, '24 fps'], [30, '30 fps'], [60, '60 fps']]} value={fps} set={setFps} />
          <Chips label="Format" options={VIDEO_FORMATS} value={format} set={setFormat} />
          <Chips label="Quality" options={[[1.5, 'Best'], [1, 'High'], [.55, 'Smaller file']]} value={quality} set={setQuality} />
          <p className="st-hint">{clock(total)} long, about {megabytes(total * (bitrate + 192000) / 8)}.</p>
          {tooLong && <p role="alert">Keep it to {maxSeconds} seconds or less. Trim or delete clips first.</p>}
          <div className="st-row end"><button className="st-primary" disabled={tooLong} onClick={() => void exportVideo()}>Start export</button></div>
        </>}
      </Dialog>}
    </>}
    timeline={<Timeline project={project} media={media} time={time} playing={playing} selection={selection} onSelect={select} onSeek={(t) => { pause(); seek(t) }} onRange={setRange} onReorder={reorder} />} />
}
