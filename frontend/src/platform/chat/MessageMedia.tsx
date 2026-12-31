import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, FileText, Pause, Play, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { Message } from '../chatTypes'
import { resolveDriveMediaUrl } from '../driveMedia'
import { fileSize, seconds } from './format'

const signed = new Map<string, { url: string; until: number }>()
export function useAttachmentUrl(path: string | null, local?: File) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (local) { const made = URL.createObjectURL(local); setUrl(made); return () => URL.revokeObjectURL(made) }
    if (!path) return
    if (/^https?:\/\//i.test(path)) {
      if (path.includes('/api/drive/google/media/') && !path.includes('signature=')) {
        let live = true
        void resolveDriveMediaUrl(path).then(value => { if (live) setUrl(value) }).catch(() => { if (live) setUrl('') })
        return () => { live = false }
      }
      setUrl(path); return
    }
    const hit = signed.get(path)
    if (hit && hit.until > Date.now()) return setUrl(hit.url)
    let live = true
    void supabase.storage.from('chat-attachments').createSignedUrl(path, 3600).then(({ data }) => {
      if (!data) return
      signed.set(path, { url: data.signedUrl, until: Date.now() + 3000000 })
      if (live) setUrl(data.signedUrl)
    })
    return () => { live = false }
  }, [path, local])
  return url
}

function Voice({ url, duration }: { url: string; duration?: number | null }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [total, setTotal] = useState(duration ?? 0)
  const [speed, setSpeed] = useState(1)
  const length = (e: HTMLAudioElement) => {
    // Recorded WebM reports no length until it has been sought to the end once.
    if (e.duration === Infinity) e.currentTime = 1e9
    else if (Number.isFinite(e.duration)) setTotal(e.duration)
  }
  return <div className="kc-voice">
    <button type="button" aria-label={playing ? 'Pause voice message' : 'Play voice message'} onClick={() => playing ? audio.current!.pause() : void audio.current!.play()}>{playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</button>
    <input type="range" aria-label="Position" min={0} max={total || 1} step={.05} value={Math.min(at, total || 1)} onChange={(e) => { audio.current!.currentTime = Number(e.target.value); setAt(Number(e.target.value)) }} />
    <span>{seconds(at)} / {seconds(total)}</span>
    <button type="button" className="kc-speed" aria-label="Change playback speed" title="Playback speed" onClick={() => { const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1; setSpeed(next); if (audio.current) audio.current.playbackRate = next }}>{speed}x</button>
    <audio ref={audio} src={url} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setAt(0)}
      onLoadedMetadata={(e) => length(e.currentTarget)} onDurationChange={(e) => { const el = e.currentTarget; if (Number.isFinite(el.duration)) { setTotal(el.duration); if (el.paused) el.currentTime = 0 } }}
      onTimeUpdate={(e) => { if (e.currentTarget.currentTime < 1e8) setAt(e.currentTarget.currentTime) }} />
  </div>
}

export function Lightbox({ url, kind, name, close }: { url: string; kind: 'image' | 'video'; name: string; close: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [close])
  return createPortal(<div className="kc-light" role="dialog" aria-modal="true" aria-label={name} onClick={close}>
    <header onClick={(e) => e.stopPropagation()}><span>{name}</span><a href={url} download={name} target="_blank" rel="noreferrer" aria-label="Download"><Download size={20} /></a><button type="button" aria-label="Close" autoFocus onClick={close}><X size={22} /></button></header>
    {kind === 'image' ? <img src={url} alt={name} onClick={(e) => e.stopPropagation()} /> : <video src={url} controls autoPlay playsInline onClick={(e) => e.stopPropagation()} />}
  </div>, document.body)
}

export function MessageMedia({ m, local }: { m: Message; local?: File }) {
  const url = useAttachmentUrl(m.storage_url || m.media_url, local)
  const [open, setOpen] = useState(false)
  const name = m.attachment_name ?? 'Attachment'
  if (!url) return <span className="kc-media-wait" role="status" aria-label="Loading attachment" />
  if (m.message_type === 'voice') return <Voice url={url} duration={m.duration_seconds} />
  if (m.message_type === 'file') return <a className="kc-file" href={url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}><FileText size={22} /><span><strong>{name}</strong><small>{fileSize(m.file_size ?? local?.size)}</small></span></a>
  const kind = m.message_type === 'video' ? 'video' : 'image'
  return <>
    <button type="button" className="kc-media" aria-label={`Open ${name}`} onClick={(e) => { e.stopPropagation(); setOpen(true) }}>
      {kind === 'image' ? <img src={url} alt={name} loading="lazy" /> : <><video src={`${url}#t=0.1`} preload="metadata" muted playsInline /><Play className="kc-media-play" size={34} fill="currentColor" /></>}
    </button>
    {open && <Lightbox url={url} kind={kind} name={name} close={() => setOpen(false)} />}
  </>
}
