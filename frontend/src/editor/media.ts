import { uid } from './layers'
import type { Media } from './videoModel'

const once = (target: EventTarget, ok: string, el: HTMLMediaElement | HTMLImageElement) => new Promise<void>((resolve, reject) => {
  const timer = window.setTimeout(() => reject(new Error('timeout')), 20000)
  target.addEventListener(ok, () => { window.clearTimeout(timer); resolve() }, { once: true })
  el.addEventListener('error', () => { window.clearTimeout(timer); reject(new Error('unreadable')) }, { once: true })
})

export async function loadMedia(file: File, id = uid()): Promise<Media> {
  const url = URL.createObjectURL(file)
  const base = { id, file, url, thumbs: [] as string[] }
  try {
    if (file.type.startsWith('image/')) {
      const img = new Image(), ready = once(img, 'load', img); img.src = url; await ready
      return { ...base, kind: 'image', duration: 30, w: img.naturalWidth, h: img.naturalHeight, thumbs: [url] }
    }
    const kind = file.type.startsWith('audio/') ? 'audio' : 'video'
    const el = document.createElement(kind)
    el.preload = 'auto'; el.muted = true
    const meta = once(el, 'loadedmetadata', el); el.src = url; el.load(); await meta
    // Recorded WebM files report no length until the browser has seeked to the end.
    if (!Number.isFinite(el.duration)) { const changed = once(el, 'timeupdate', el); el.currentTime = 1e9; await changed }
    const v = el as HTMLVideoElement
    return { ...base, kind, duration: el.duration, w: v.videoWidth || 0, h: v.videoHeight || 0 }
  } catch {
    URL.revokeObjectURL(url)
    throw new Error(`This browser cannot open ${file.name}.`)
  }
}

/** Pictures for the timeline: frames for video, a waveform for audio. */
export async function makeThumbs(m: Media): Promise<string[]> {
  const c = document.createElement('canvas'), g = c.getContext('2d')!
  try {
    if (m.kind === 'video') {
      const v = document.createElement('video')
      v.muted = true; v.preload = 'auto'; v.playsInline = true
      const ready = once(v, 'loadeddata', v); v.src = m.url; v.load(); await ready
      c.height = 72; c.width = Math.max(40, Math.round(72 * m.w / m.h))
      const shots: string[] = []
      for (let i = 0; i < 8; i++) {
        const seeked = once(v, 'seeked', v); v.currentTime = m.duration * (i + .5) / 8; await seeked
        g.drawImage(v, 0, 0, c.width, c.height); shots.push(c.toDataURL('image/jpeg', .6))
      }
      v.removeAttribute('src'); v.load()
      return shots
    }
    const audio = new AudioContext()
    const data = (await audio.decodeAudioData(await m.file.arrayBuffer())).getChannelData(0)
    void audio.close()
    c.width = 600; c.height = 48; g.fillStyle = '#ffffffb0'
    const step = Math.max(1, Math.floor(data.length / 200))
    for (let i = 0; i < 200; i++) {
      let peak = 0
      for (let j = i * step; j < (i + 1) * step; j += 32) peak = Math.max(peak, Math.abs(data[j] || 0))
      const h = Math.max(2, peak * 46); g.fillRect(i * 3, (48 - h) / 2, 2, h)
    }
    return [c.toDataURL()]
  } catch { return [] }
}

/** Browser recordings in WebM have no length in their header, which breaks seeking. This adds it. */
export async function withDuration(blob: Blob, seconds: number): Promise<Blob> {
  const head = new Uint8Array(await blob.slice(0, 4096).arrayBuffer())
  const at = head.findIndex((b, i) => b === 0x15 && head[i + 1] === 0x49 && head[i + 2] === 0xa9 && head[i + 3] === 0x66)
  if (at < 0) return blob
  const first = head[at + 4], width = Math.clz32(first) - 23
  if (width < 1 || width > 8) return blob
  let size = first & (0xff >> width)
  for (let i = 1; i < width; i++) size = size * 256 + head[at + 4 + i]
  const start = at + 4 + width, info = head.slice(start, start + size)
  if (size > 1000 || info.length !== size || info.some((b, i) => b === 0x44 && info[i + 1] === 0x89)) return blob
  const duration = new Uint8Array(11); duration.set([0x44, 0x89, 0x88]); new DataView(duration.buffer).setFloat64(3, seconds * 1000)
  const length = new Uint8Array(8); new DataView(length.buffer).setUint32(4, size + 11); length[0] = 1
  return new Blob([blob.slice(0, at + 4), length, info, duration, blob.slice(start + size)], { type: blob.type })
}
