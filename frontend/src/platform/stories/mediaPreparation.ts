export type PreparedStoryMedia = { src: string; poster?: string }

const prepared = new Map<string, { at: number; value: Promise<PreparedStoryMedia> }>()

export function storyVideoPoster(src: string): string | undefined {
  return posters.get(src)
}
const posters = new Map<string, string>()

/** Cache only decoded assets, never a timeout or a failed request. */
export function prepareDecodedStoryMedia(src: string, kind: 'image' | 'video'): Promise<PreparedStoryMedia> {
  const key = `${kind}:${src}`
  const cached = prepared.get(key)
  if (cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.value
  const value = kind === 'image' ? decodeImage(src) : decodeVideo(src)
  prepared.set(key, { at: Date.now(), value })
  if (prepared.size > 40) {
    const oldest = prepared.keys().next().value!
    posters.delete(oldest.slice(oldest.indexOf(':') + 1))
    prepared.delete(oldest)
  }
  void value.catch(() => { if (prepared.get(key)?.value === value) prepared.delete(key) })
  return value
}

function decodeImage(src: string): Promise<PreparedStoryMedia> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    let settled = false
    const timeout = window.setTimeout(() => finish(new Error('Story media took too long to load. Try again.')), 12000)
    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      image.onload = image.onerror = null
      if (error) reject(error)
      else resolve({ src })
    }
    image.onerror = () => finish(new Error('Story image unavailable.'))
    image.onload = () => {
      if (typeof image.decode === 'function') void image.decode().then(() => finish(), () => finish(new Error('Story image unavailable.')))
      else finish()
    }
    image.decoding = 'async'
    image.src = src
  })
}

function decodeVideo(src: string): Promise<PreparedStoryMedia> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'auto'
    video.muted = true
    video.playsInline = true
    video.crossOrigin = 'anonymous'
    let settled = false
    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      video.removeEventListener('loadeddata', loaded)
      video.removeEventListener('error', failed)
      if (error) reject(error)
      else {
        let poster: string | undefined
        try {
          const canvas = document.createElement('canvas')
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          if (canvas.width && canvas.height) {
            canvas.getContext('2d')!.drawImage(video, 0, 0)
            poster = canvas.toDataURL('image/jpeg', 0.95)
            posters.set(src, poster)
          }
        } catch { /* The playable video remains usable if its host disallows frame capture. */ }
        resolve({ src, poster })
      }
      video.removeAttribute('src')
      video.load()
    }
    const loaded = () => { if (video.readyState >= 2) finish() }
    const failed = () => finish(new Error('Story video unavailable.'))
    const timeout = window.setTimeout(() => finish(new Error('Story media took too long to load. Try again.')), 12000)
    video.addEventListener('loadeddata', loaded)
    video.addEventListener('error', failed)
    video.src = src
    video.load()
  })
}
