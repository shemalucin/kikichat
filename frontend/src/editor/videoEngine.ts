import { grade } from './color'
import { drawLayers, FONTS, makeLayer } from './layers'
import { withDuration } from './media'
import { layout, type Media, type Placed, type Project } from './videoModel'

type Node = { el: HTMLMediaElement; gain: GainNode }
export const VIDEO_FORMATS = ([['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'MP4'], ['video/mp4', 'MP4'], ['video/webm;codecs=vp9,opus', 'WebM (VP9)'], ['video/webm;codecs=vp8,opus', 'WebM (VP8)'], ['video/webm', 'WebM']] as [string, string][])
  .filter(([type], i, all) => window.MediaRecorder?.isTypeSupported(type) && all.findIndex((f) => f[1] === all[i][1] && window.MediaRecorder.isTypeSupported(f[0])) === i)

export const lengthOf = (p: Project) => layout(p.clips).at(-1)?.end ?? 0
const ramp = (t: number, start: number, end: number, fadeIn: number, fadeOut: number) =>
  Math.max(0, Math.min(1, fadeIn ? (t - start) / fadeIn : 1, fadeOut ? (end - t) / fadeOut : 1))

export class VideoEngine {
  time = 0
  playing = false
  private ctx = new AudioContext()
  private bus = this.ctx.createGain()
  private tape = this.ctx.createMediaStreamDestination()
  private nodes = new Map<string, Node>()
  private images = new Map<string, HTMLImageElement>()
  private frame = document.createElement('canvas')
  private small = document.createElement('canvas')
  private raf = 0
  private last = 0
  private drawn = { at: 0, time: -1, project: null as Project | null, width: 0 }
  private recorder: MediaRecorder | null = null
  private finish: ((complete: boolean) => void) | null = null

  private canvas: () => HTMLCanvasElement | null
  private project: () => Project
  private media: () => Map<string, Media>
  private tick: (t: number, playing: boolean) => void
  constructor(canvas: () => HTMLCanvasElement | null, project: () => Project, media: () => Map<string, Media>, tick: (t: number, playing: boolean) => void) {
    this.canvas = canvas; this.project = project; this.media = media; this.tick = tick
    this.bus.connect(this.ctx.destination); this.bus.connect(this.tape)
    document.addEventListener('visibilitychange', this.hidden)
    this.raf = requestAnimationFrame(this.loop)
  }

  private hidden = () => {
    if (!document.hidden) return
    this.nodes.forEach((n) => n.el.pause())
    if (this.recorder?.state === 'recording') this.recorder.pause()
  }

  private node(key: string, m: Media): Node {
    let n = this.nodes.get(key)
    if (!n) {
      const el = document.createElement(m.kind === 'audio' ? 'audio' : 'video')
      el.preload = 'auto'; el.src = m.url
      if (el instanceof HTMLVideoElement) el.playsInline = true
      const gain = this.ctx.createGain(); gain.gain.value = 0
      this.ctx.createMediaElementSource(el).connect(gain); gain.connect(this.bus)
      this.nodes.set(key, (n = { el, gain }))
    }
    return n
  }

  /** Lines every video and sound up with the clock. Returns false while something is still loading. */
  private sync(placed: Placed[]) {
    const p = this.project(), media = this.media(), t = Math.min(this.time, Math.max(0, lengthOf(p) - .001))
    const used = new Set<string>()
    let ready = true
    const drive = (key: string, m: Media, start: number, end: number, from: number, rate: number, volume: number) => {
      const { el, gain } = this.node(key, m)
      used.add(key)
      const active = t >= start && t < end, want = from + (t - start) * rate
      gain.gain.value = active ? volume : 0
      if (!active) {
        el.pause()
        if (start > t && start - t < 1.5 && !el.seeking && Math.abs(el.currentTime - from) > .05) el.currentTime = from
        return
      }
      el.playbackRate = rate
      const off = Math.abs(el.currentTime - want)
      if (!el.seeking && off > (this.playing ? Math.max(.25, rate * .2) : .03)) el.currentTime = want
      if (!this.playing) el.pause()
      else if (el.paused && !el.seeking && want < el.duration - .05) void el.play().catch(() => {})
      if (el.seeking || el.readyState < 2) ready = false
    }
    placed.forEach(({ clip: c, start, end, overlap }, i) => {
      const m = media.get(c.media)
      if (!m || m.kind !== 'video') return
      // Sound crossfades along with the picture.
      const next = placed[i + 1]
      const volume = c.muted ? 0 : c.volume * p.master * ramp(t, start, end, Math.max(c.fadeIn, overlap), Math.max(c.fadeOut, next?.overlap ?? 0))
      drive(c.id, m, start, end, c.in, c.speed, volume)
    })
    for (const s of p.sounds) {
      const m = media.get(s.media), end = Math.min(s.start + s.out - s.in, lengthOf(p))
      if (m) drive(s.id, m, s.start, end, s.in, 1, s.volume * ramp(t, s.start, end, s.fadeIn, s.fadeOut))
    }
    this.nodes.forEach((n, key) => { if (!used.has(key)) { n.el.pause(); n.gain.gain.value = 0 } })
    return ready
  }

  private source(item: Placed): { el: CanvasImageSource; w: number; h: number } | null {
    const m = this.media().get(item.clip.media)
    if (!m) return null
    if (m.kind === 'image') {
      let img = this.images.get(m.id)
      if (!img) { img = new Image(); img.src = m.url; this.images.set(m.id, img) }
      return img.complete && img.naturalWidth ? { el: img, w: img.naturalWidth, h: img.naturalHeight } : null
    }
    const v = this.node(item.clip.id, m).el as HTMLVideoElement
    return v.readyState >= 2 ? { el: v, w: v.videoWidth, h: v.videoHeight } : null
  }

  /** One clip, framed and graded, at the size of the output. */
  private picture(item: Placed, W: number, H: number): HTMLCanvasElement {
    const c = item.clip, p = this.project(), f = this.frame
    if (f.width !== W || f.height !== H) { f.width = W; f.height = H }
    const g = f.getContext('2d')!
    g.fillStyle = p.background === 'white' ? '#fff' : '#000'; g.fillRect(0, 0, W, H)
    const src = this.source(item)
    if (!src) return f
    const turned = c.turns % 2 === 1, w = turned ? src.h : src.w, h = turned ? src.w : src.h
    if (p.background === 'blur' && c.fit === 'contain') {
      this.small.width = 24; this.small.height = Math.max(2, Math.round(24 * H / W))
      const s = this.small.getContext('2d')!, k = Math.max(this.small.width / src.w, this.small.height / src.h)
      s.drawImage(src.el, (this.small.width - src.w * k) / 2, (this.small.height - src.h * k) / 2, src.w * k, src.h * k)
      g.imageSmoothingQuality = 'high'; g.drawImage(this.small, -W * .05, -H * .05, W * 1.1, H * 1.1)
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, 0, W, H)
    }
    const progress = Math.max(0, Math.min(1, (this.time - item.start) / item.len))
    const motion = c.motion === 'in' ? 1 + progress * .18 : c.motion === 'out' ? 1.18 - progress * .18 : 1
    const k = (c.fit === 'cover' ? Math.max(W / w, H / h) : Math.min(W / w, H / h)) * c.zoom * motion
    g.save(); g.translate(W / 2, H / 2); g.scale(c.flip ? -k : k, k); g.rotate(c.turns * Math.PI / 2)
    g.drawImage(src.el, -src.w / 2, -src.h / 2, src.w, src.h)
    g.restore()
    return grade(f, c.look, this.time)
  }

  draw(placed = layout(this.project().clips)) {
    const out = this.canvas(), p = this.project()
    if (!out) return
    const g = out.getContext('2d')!, W = out.width, H = out.height
    const t = Math.min(this.time, Math.max(0, lengthOf(p) - .001))
    const active = placed.filter((x) => t >= x.start && t < x.end)
    // Keep the previous frame on screen until the new one has decoded.
    if (active.some((x) => !this.source(x))) return
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H)
    const a = active[0], b = active[1]
    const put = (item: Placed, x = 0, y = 0, scale = 1, alpha = 1) => {
      g.globalAlpha = alpha
      g.drawImage(this.picture(item, W, H), x + W * (1 - scale) / 2, y + H * (1 - scale) / 2, W * scale, H * scale)
      g.globalAlpha = 1
    }
    if (a && !b) put(a)
    if (a && b) {
      const k = Math.max(0, Math.min(1, (t - b.start) / b.overlap))
      switch (b.clip.transition) {
        case 'black': case 'white': {
          put(k < .5 ? a : b)
          g.globalAlpha = 1 - Math.abs(k - .5) * 2; g.fillStyle = b.clip.transition === 'black' ? '#000' : '#fff'; g.fillRect(0, 0, W, H); g.globalAlpha = 1
          break
        }
        case 'slide': put(a, -k * W); put(b, (1 - k) * W); break
        case 'rise': put(a, 0, -k * H); put(b, 0, (1 - k) * H); break
        case 'wipe': case 'circle': {
          put(a); g.save(); g.beginPath()
          if (b.clip.transition === 'wipe') g.rect(0, 0, W * k, H); else g.arc(W / 2, H / 2, Math.hypot(W, H) / 2 * k, 0, Math.PI * 2)
          g.clip(); put(b); g.restore()
          break
        }
        case 'zoom': put(b); put(a, 0, 0, 1 + k * .6, 1 - k); break
        default: put(a); put(b, 0, 0, 1, k)
      }
    }
    drawLayers(g, p.layers, t)
    const unit = Math.min(W, H), s = p.subStyle
    for (const cue of p.cues) {
      if (t < cue.start || t >= cue.end) continue
      g.font = `800 ${s.size * unit}px ${FONTS[s.font]}`
      const lines = cue.text.split('\n').flatMap((line) => line.split(' ').reduce<string[]>((rows, word) => {
        const joined = rows.length ? `${rows.at(-1)} ${word}` : word
        if (rows.length && g.measureText(joined).width <= W * .86) rows[rows.length - 1] = joined; else rows.push(word)
        return rows
      }, []))
      drawLayers(g, [makeLayer('text', lines.join('\n'), { size: s.size, color: s.color, bg: s.bg, y: s.y, font: s.font })])
    }
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(.1, (now - this.last) / 1000 || 0)
    this.last = now
    if (document.hidden) return
    const p = this.project(), placed = layout(p.clips), total = lengthOf(p)
    if (this.time > total) this.time = total
    const ready = this.sync(placed)
    const r = this.recorder
    if (r) { if (!ready && r.state === 'recording') r.pause(); else if (ready && r.state === 'paused') r.resume() }
    if (this.playing && ready) this.time = Math.min(total, this.time + dt)
    const width = this.canvas()?.width ?? 0, d = this.drawn
    // While paused, redraw at once for changes, otherwise only now and then.
    if (this.playing || d.project !== p || d.time !== this.time || d.width !== width || now - d.at > 150) {
      this.draw(placed)
      this.drawn = { at: now, time: this.time, project: p, width }
    }
    if (this.playing && this.time >= total) { this.pause(); this.finish?.(true) }
    this.tick(this.time, this.playing)
  }

  /** Call directly from a tap: phones only let sound start from one. */
  unlock() {
    void this.ctx.resume()
    this.sync(layout(this.project().clips))
    // Starting each element once now lets later clips play with sound.
    this.nodes.forEach((n) => { if (n.el.paused) { void n.el.play().catch(() => {}); n.el.pause() } })
  }
  async play() {
    if (this.time >= lengthOf(this.project()) - .05) this.time = 0
    this.unlock()
    await this.ctx.resume()
    this.playing = true
  }
  pause() { this.playing = false; this.nodes.forEach((n) => n.el.pause()) }
  seek(t: number) { this.time = Math.max(0, Math.min(lengthOf(this.project()), t)) }
  monitor(on: boolean) { if (on) this.bus.connect(this.ctx.destination); else this.bus.disconnect(this.ctx.destination) }

  /** Plays the whole timeline once while recording the canvas and the mixed sound. */
  async record(opts: { type: string; fps: number; bitrate: number }): Promise<Blob | null> {
    this.pause(); this.time = 0
    await this.ctx.resume()
    const total = lengthOf(this.project()), placed = layout(this.project().clips)
    for (let i = 0; i < 100 && !this.sync(placed); i++) await new Promise((ok) => window.setTimeout(ok, 50))
    this.draw(placed)
    const stream = this.canvas()!.captureStream(opts.fps)
    this.tape.stream.getAudioTracks().forEach((track) => stream.addTrack(track.clone()))
    const recorder = new MediaRecorder(stream, { mimeType: opts.type, videoBitsPerSecond: opts.bitrate, audioBitsPerSecond: 192000 })
    const parts: Blob[] = []
    recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
    const done = new Promise<boolean>((resolve) => { this.finish = resolve; recorder.onerror = () => resolve(false) })
    recorder.start(1000); this.recorder = recorder
    await this.play()
    const complete = await done
    const stopped = new Promise((ok) => { recorder.onstop = ok })
    if (recorder.state !== 'inactive') { recorder.stop(); await stopped }
    stream.getTracks().forEach((track) => track.stop())
    this.recorder = null; this.finish = null; this.pause()
    if (!complete || !parts.length) return null
    const type = opts.type.split(';')[0], blob = new Blob(parts, { type })
    return type === 'video/webm' ? withDuration(blob, total) : blob
  }
  cancel() { this.pause(); this.finish?.(false) }

  dispose() {
    cancelAnimationFrame(this.raf); this.cancel()
    document.removeEventListener('visibilitychange', this.hidden)
    this.nodes.forEach((n) => { n.el.removeAttribute('src'); n.el.load() })
    void this.ctx.close()
  }
}
