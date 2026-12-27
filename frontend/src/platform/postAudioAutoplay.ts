type AutoAudio = {
  target: Element
  audio: HTMLAudioElement
  ratio: number
  setPlaying: (playing: boolean) => void
  setError: (error: boolean) => void
  start: number
  end: number
}

const AUDIO_PLAY = 'kikichat:audio-play'
const AUDIO_STOP = 'kikichat:audio-stop'
const audios = new Map<Element, AutoAudio>()
let observer: IntersectionObserver | null = null
let active: AutoAudio | null = null
let manualAudio: HTMLAudioElement | null = null
let suspended = false

function pauseAutoAudio(entry: AutoAudio) {
  entry.audio.pause()
  entry.setPlaying(false)
}

function selectVisibleAudio() {
  if (suspended || document.hidden || manualAudio) return
  const visible = [...audios.values()].filter(entry => entry.ratio >= 0.35)
  visible.sort((a, b) => b.ratio - a.ratio)
  const next = visible[0] ?? null
  if (next === active && next && !next.audio.paused) return
  if (active && active !== next) pauseAutoAudio(active)
  active = next
  if (!next) return
  if (next.audio.currentTime < next.start || next.audio.currentTime >= next.end) next.audio.currentTime = next.start
  notifyPostAudioPlay(next.audio)
  next.audio.play().then(() => {
    if (active === next && !next.audio.paused) next.setPlaying(true)
  }).catch(error => {
    if (active !== next || error instanceof DOMException && error.name === 'AbortError') return
    next.setPlaying(false)
    next.setError(true)
    active = null
  })
}

function handlePlay(event: Event) {
  const audio = (event as CustomEvent<HTMLAudioElement>).detail
  const entry = [...audios.values()].find(value => value.audio === audio)
  manualAudio = entry ? null : audio
  for (const current of audios.values()) {
    if (current !== entry) pauseAutoAudio(current)
  }
  active = entry ?? null
}

function handleStop(event: Event) {
  const audio = (event as CustomEvent<HTMLAudioElement>).detail
  if (manualAudio === audio) manualAudio = null
  if (active?.audio === audio) active = null
  selectVisibleAudio()
}

function handleVisibilityChange() {
  if (document.hidden && active) pauseAutoAudio(active)
  else selectVisibleAudio()
}

window.addEventListener(AUDIO_PLAY, handlePlay)
window.addEventListener(AUDIO_STOP, handleStop)
document.addEventListener('visibilitychange', handleVisibilityChange)

export function notifyPostAudioPlay(audio: HTMLAudioElement) {
  window.dispatchEvent(new CustomEvent(AUDIO_PLAY, { detail: audio }))
}

export function notifyPostAudioStop(audio: HTMLAudioElement) {
  window.dispatchEvent(new CustomEvent(AUDIO_STOP, { detail: audio }))
}

export function observePostAudio(entry: AutoAudio) {
  if (!('IntersectionObserver' in window)) return () => {}
  if (!observer) {
    observer = new IntersectionObserver(changes => {
      for (const change of changes) {
        const audio = audios.get(change.target)
        if (audio) audio.ratio = change.isIntersecting ? change.intersectionRatio : 0
      }
      selectVisibleAudio()
    }, { threshold: [0, 0.35, 0.5, 0.75, 1] })
  }
  audios.set(entry.target, entry)
  observer.observe(entry.target)
  return () => {
    observer?.unobserve(entry.target)
    audios.delete(entry.target)
    if (active === entry) {
      pauseAutoAudio(entry)
      active = null
    }
    selectVisibleAudio()
  }
}

export function suspendPostAudioAutoplay(value: boolean) {
  suspended = value
  if (value && active) {
    pauseAutoAudio(active)
    active = null
  } else if (!value) {
    selectVisibleAudio()
  }
}
