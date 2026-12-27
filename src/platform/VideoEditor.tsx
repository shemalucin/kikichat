import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { download, dragProps, drawLayers, layer, LayerList, Range, STICKERS, type Layer } from './overlay'

type Clip = { id: string; el: HTMLVideoElement; gain: GainNode; from: number; to: number; speed: number; volume: number }
const FILTERS = { Original: 'none', Vivid: 'saturate(1.5) contrast(1.1)', 'Kiki Amber': 'sepia(.35) saturate(1.4)', Noir: 'grayscale(1) contrast(1.2)', Vintage: 'sepia(.6) contrast(.9)', Cool: 'hue-rotate(15deg) saturate(1.1)', Dreamy: 'blur(1.5px) brightness(1.1)' }
const TABS = ['Clip', 'Look', 'Text', 'Subtitles', 'Audio', 'Export']
const FORMATS = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].filter((t) => window.MediaRecorder?.isTypeSupported(t))
const length = (c: Clip) => (c.to - c.from) / c.speed

export function VideoEditor({ source, close, done }: { source: File; close: () => void; done: (file: File) => void }) {
  const [audio] = useState(() => { const ctx = new AudioContext(); const out = ctx.createGain(); const rec = ctx.createMediaStreamDestination(); const music = new Audio(); const gain = ctx.createGain(); ctx.createMediaElementSource(music).connect(gain); gain.connect(out); out.connect(ctx.destination); out.connect(rec); return { ctx, out, rec, music, gain } })
  const [clips, setClips] = useState<Clip[]>([])
  const [at, setAt] = useState(0)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [tab, setTab] = useState('Clip')
  const [layers, setLayers] = useState<Layer[]>([])
  const [selected, select] = useState('')
  const [look, setLook] = useState({ filter: 'Original', brightness: 1, contrast: 1, saturation: 1, vignette: 0, transition: 'None' })
  const [music, setMusic] = useState({ name: '', volume: .6 })
  const [ratio, setRatio] = useState('9:16')
  const [quality, setQuality] = useState(720)
  const [format, setFormat] = useState(FORMATS[0])
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<File | null>(null)
  const [error, setError] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const clock = useRef(0)
  const total = clips.reduce((n, c) => n + length(c), 0)
  const clip = clips[at]
  const [rw, rh] = ratio.split(':').map(Number)
  const unit = quality / Math.min(rw, rh)

  const add = (file: File) => {
    const el = document.createElement('video')
    el.src = URL.createObjectURL(file); el.preload = 'auto'; el.playsInline = true
    el.onerror = () => setError(`This browser cannot open ${file.name}.`)
    el.onloadedmetadata = () => {
      const ready = () => {
        const gain = audio.ctx.createGain(); audio.ctx.createMediaElementSource(el).connect(gain); gain.connect(audio.out)
        setClips((c) => [...c, { id: crypto.randomUUID(), el, gain, from: 0, to: el.duration, speed: 1, volume: 1 }])
      }
      // Recorded WebM files report no length until the browser has seeked to the end.
      if (Number.isFinite(el.duration)) return ready()
      el.ondurationchange = () => { if (Number.isFinite(el.duration)) { el.ondurationchange = null; el.currentTime = 0; ready() } }
      el.currentTime = 1e9
    }
  }
  const added = useRef(false)
  useEffect(() => { if (!added.current) { added.current = true; add(source) } })
  const all = useRef(clips)
  all.current = clips
  const closing = useRef(0)
  useEffect(() => {
    window.clearTimeout(closing.current)
    // Delayed, so React's development double-mount does not close the audio engine.
    return () => { closing.current = window.setTimeout(() => {
      all.current.forEach((c) => c.el.pause()); audio.music.pause()
      if (recorder.current) { recorder.current.onstop = null; recorder.current = null }
      void audio.ctx.close()
    }) }
  }, [audio])

  const locate = (t: number) => {
    let start = 0
    for (let i = 0; i < clips.length; i++) { const len = length(clips[i]); if (t < start + len || i === clips.length - 1) return { c: clips[i], start, len }; start += len }
  }
  const draw = (t: number) => {
    const found = locate(t), g = canvas.current?.getContext('2d')
    if (!found || !g) return
    const { width: w, height: h } = g.canvas, { c, start, len } = found, v = c.el
    g.filter = 'none'; g.fillStyle = '#000'; g.fillRect(0, 0, w, h)
    const s = Math.min(w / v.videoWidth, h / v.videoHeight)
    const edge = Math.min(1, (t - start) / .5, (start + len - t) / .5)
    const slide = look.transition === 'Slide' ? (1 - Math.min(1, (t - start) / .5)) * w : 0
    g.filter = `${FILTERS[look.filter as keyof typeof FILTERS].replace('none', '')} brightness(${look.brightness}) contrast(${look.contrast}) saturate(${look.saturation})`
    g.globalAlpha = look.transition === 'Fade' ? Math.max(0, edge) : 1
    g.drawImage(v, (w - v.videoWidth * s) / 2 + slide, (h - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s)
    g.filter = 'none'; g.globalAlpha = 1
    if (look.vignette) { const r = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .3, w / 2, h / 2, Math.max(w, h) * .7); r.addColorStop(0, '#0000'); r.addColorStop(1, `rgba(0,0,0,${look.vignette})`); g.fillStyle = r; g.fillRect(0, 0, w, h) }
    drawLayers(g, layers, t)
  }
  const stop = () => { setPlaying(false); clips.forEach((c) => c.el.pause()); audio.music.pause(); if (recorder.current?.state === 'recording') recorder.current.stop() }
  const seek = (t: number) => {
    clock.current = t; setTime(t)
    const found = locate(t)
    if (found) found.c.el.currentTime = found.c.from + (t - found.start) * found.c.speed
    if (music.name) audio.music.currentTime = t % (audio.music.duration || 1e9)
  }
  const play = async () => {
    await audio.ctx.resume()
    seek(clock.current >= total - .05 ? 0 : clock.current)
    if (music.name) void audio.music.play()
    setPlaying(true)
  }

  useEffect(() => {
    let frame = 0
    const tick = () => {
      if (playing) {
        const found = locate(clock.current)!
        const { c, start, len } = found
        c.gain.gain.value = c.volume; c.el.playbackRate = c.speed
        clips.forEach((o) => { if (o.el !== c.el) o.el.pause() })
        if (c.el.paused && !c.el.seeking) { if (Math.abs(c.el.currentTime - (c.from + (clock.current - start) * c.speed)) > .3) c.el.currentTime = c.from + (clock.current - start) * c.speed; void c.el.play().catch(() => {}) }
        if (!c.el.seeking) clock.current = Math.max(clock.current, start + (c.el.currentTime - c.from) / c.speed)
        if (c.el.currentTime >= c.to - .03 || c.el.ended) { c.el.pause(); clock.current = start + len + .001; const n = locate(clock.current)!; if (n.c !== c) n.c.el.currentTime = n.c.from }
        setTime(Math.min(clock.current, total))
        if (recorder.current) setProgress(Math.min(99, Math.round(clock.current / total * 100)))
        if (clock.current >= total) { draw(total - .01); return stop() }
      }
      draw(clock.current)
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  })
  audio.gain.gain.value = music.volume

  const patch = (p: Partial<Clip>) => { stop(); setClips(clips.map((c, i) => i === at ? { ...c, ...p } : c)) }
  const split = () => {
    const found = locate(time)!
    const cut = found.c.from + (time - found.start) * found.c.speed
    if (cut - found.c.from < .2 || found.c.to - cut < .2) return setError('Move the playhead inside a clip to split it.')
    // Both halves share one video element.
    stop(); setError(''); setClips(clips.flatMap((c) => c === found.c ? [{ ...c, to: cut }, { ...c, id: crypto.randomUUID(), from: cut }] : [c]))
  }
  const move = (step: number) => { const n = [...clips]; const [c] = n.splice(at, 1); n.splice(at + step, 0, c); stop(); setClips(n); setAt(at + step) }

  const exportVideo = async () => {
    stop(); setError(''); setResult(null); clock.current = 0
    const stream = canvas.current!.captureStream(30)
    audio.rec.stream.getAudioTracks().forEach((t) => stream.addTrack(t))
    const r = new MediaRecorder(stream, { mimeType: format, videoBitsPerSecond: quality * 7000 })
    const parts: Blob[] = []
    r.ondataavailable = (e) => parts.push(e.data)
    r.onstop = () => {
      recorder.current = null; setProgress(null)
      if (clock.current < total - .2) return
      const type = format.split(';')[0]
      setResult(new File(parts, `kiki-video.${type.split('/')[1]}`, { type }))
    }
    recorder.current = r; setProgress(0); r.start(500); await play()
  }
  const addLayer = (l: Layer) => { setLayers([...layers, l]); select(l.id) }
  const subs = layers.filter((l) => l.box)
  const stamp = (s: number) => new Date(s * 1000).toISOString().slice(11, 23).replace('.', ',')

  return createPortal(
    <div className="ed">
      <header><button onClick={() => { stop(); close() }}>Cancel</button><b>Video editor</b>
        <button className="go" disabled={!result} onClick={() => done(result!)}>Use video</button></header>
      <div className="ed-stage">
        <canvas ref={canvas} width={Math.round(rw * unit / 2) * 2} height={Math.round(rh * unit / 2) * 2} {...dragProps(selected, (id, x, y) => setLayers((l) => l.map((o) => o.id === id ? { ...o, x, y } : o)))} />
        <div className="ed-row"><button disabled={!clips.length || progress !== null} onClick={() => playing ? stop() : void play()}>{playing ? 'Pause' : 'Play'}</button>
          <input aria-label="Timeline" type="range" min={0} max={total || 1} step={.05} value={time} disabled={progress !== null} onChange={(e) => { stop(); seek(Number(e.target.value)) }} /><output>{time.toFixed(1)} / {total.toFixed(1)}s</output></div>
        <div className="ed-track">{clips.map((c, i) => <button key={c.id} aria-pressed={at === i} style={{ flexGrow: length(c) }} onClick={() => { stop(); setAt(i); seek(clips.slice(0, i).reduce((n, x) => n + length(x), 0) + .01) }}>Clip {i + 1} · {length(c).toFixed(1)}s</button>)}</div>
      </div>
      <aside>
        <nav className="ed-row">{TABS.map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</nav>
        {error && <p role="alert">{error}</p>}
        <fieldset disabled={progress !== null}>
          {tab === 'Clip' && clip && <>
            <Range label="Trim start (s)" value={clip.from} set={(v) => patch({ from: Math.min(v, clip.to - .2) })} min={0} max={clip.el.duration} step={.1} />
            <Range label="Trim end (s)" value={clip.to} set={(v) => patch({ to: Math.max(v, clip.from + .2) })} min={0} max={clip.el.duration} step={.1} />
            <Range label="Speed" value={clip.speed} set={(speed) => patch({ speed })} min={.25} max={3} step={.25} />
            <div className="ed-row"><button onClick={split}>Split at playhead</button><button disabled={clips.length < 2} onClick={() => { stop(); setClips(clips.filter((_, i) => i !== at)); setAt(0); clock.current = 0; setTime(0) }}>Cut out clip</button>
              <button disabled={at === 0} onClick={() => move(-1)}>Move left</button><button disabled={at >= clips.length - 1} onClick={() => move(1)}>Move right</button></div>
            <label className="ed-file">+ Add video to merge<input type="file" accept="video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) add(f) }} /></label>
          </>}
          {tab === 'Look' && <>
            <div className="ed-row">{Object.keys(FILTERS).map((f) => <button key={f} aria-pressed={look.filter === f} onClick={() => setLook({ ...look, filter: f })}>{f}</button>)}</div>
            {(['brightness', 'contrast', 'saturation'] as const).map((k) => <Range key={k} label={k} value={look[k]} set={(v) => setLook({ ...look, [k]: v })} min={0} max={2} step={.05} />)}
            <Range label="Vignette" value={look.vignette} set={(vignette) => setLook({ ...look, vignette })} min={0} max={1} step={.05} />
            <label>Transition<select value={look.transition} onChange={(e) => setLook({ ...look, transition: e.target.value })}><option>None</option><option>Fade</option><option>Slide</option></select></label>
          </>}
          {tab === 'Text' && <>
            <div className="ed-row"><button onClick={() => addLayer(layer('Your text', { start: time }))}>+ Text</button>{STICKERS.map((s) => <button key={s} onClick={() => addLayer(layer(s, { size: .15 }))}>{s}</button>)}</div>
            <LayerList layers={layers.filter((l) => !l.box)} selected={selected} select={select} set={(n) => setLayers([...n, ...subs])} timed={total} />
          </>}
          {tab === 'Subtitles' && <>
            <div className="ed-row"><button onClick={() => addLayer(layer('Subtitle', { box: true, y: .85, size: .05, start: time, end: time + 2 }))}>+ Subtitle at playhead</button>
              <button disabled={!subs.length} onClick={() => download(new File([[...subs].sort((a, b) => a.start - b.start).map((l, i) => `${i + 1}\n${stamp(l.start)} --> ${stamp(Math.min(l.end, total))}\n${l.text}\n`).join('\n')], 'subtitles.srt'))}>Export .srt</button></div>
            <LayerList layers={subs} selected={selected} select={select} set={(n) => setLayers([...layers.filter((l) => !l.box), ...n])} timed={total} />
          </>}
          {tab === 'Audio' && <>
            {clip && <Range label="Clip volume" value={clip.volume} set={(volume) => { clip.gain.gain.value = volume; patch({ volume }) }} min={0} max={2} step={.05} />}
            <label className="ed-file">{music.name || '+ Add music from your device'}<input type="file" accept="audio/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) { stop(); audio.music.src = URL.createObjectURL(f); audio.music.loop = true; setMusic({ ...music, name: f.name }) } }} /></label>
            {music.name && <><Range label="Music volume" value={music.volume} set={(volume) => setMusic({ ...music, volume })} min={0} max={1} step={.05} /><button onClick={() => { audio.music.pause(); audio.music.removeAttribute('src'); setMusic({ ...music, name: '' }) }}>Remove music</button></>}
          </>}
          {tab === 'Export' && <>
            <label>Shape<select value={ratio} onChange={(e) => setRatio(e.target.value)}><option>9:16</option><option>1:1</option><option>4:5</option><option>16:9</option></select></label>
            <label>Resolution<select value={quality} onChange={(e) => setQuality(Number(e.target.value))}><option value={480}>480p</option><option value={720}>720p</option><option value={1080}>1080p</option></select></label>
            <label>Format<select value={format} onChange={(e) => setFormat(e.target.value)}>{FORMATS.map((f) => <option key={f} value={f}>{f.includes('mp4') ? 'MP4' : f.includes('vp9') ? 'WebM (VP9)' : 'WebM'}</option>)}</select></label>
            <button className="go" disabled={!clips.length || !format} onClick={() => void exportVideo()}>Export video</button>
            <small>Export takes as long as the video. Keep this screen open and visible.</small>
          </>}
        </fieldset>
        {progress !== null && <><p>Exporting… {progress}%</p><button onClick={stop}>Stop export</button></>}
        {result && <button onClick={() => download(result)}>Download ({(result.size / 1048576).toFixed(1)} MB)</button>}
      </aside>
    </div>, document.body)
}
