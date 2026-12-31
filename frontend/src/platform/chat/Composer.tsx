import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { FileText, Mic, Paperclip, Send, Trash2, X, Lock } from 'lucide-react'
import { EmojiField } from '../../emoji/EmojiField'
import { useToast } from '../../components/toast-context'
import { seconds } from './format'

const ACCEPT = 'image/*,.heic,.heif,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv'
const MAX_VOICE_BYTES = 10 * 1024 * 1024
const MAX_VOICE_SECONDS = 180

function Thumb({ file, remove }: { file: File; remove: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return <li>
    {file.type.startsWith('image/') ? <img src={url} alt="" /> : file.type.startsWith('video/') ? <video src={url} muted /> : <span><FileText size={20} />{file.name}</span>}
    <button type="button" aria-label={`Remove ${file.name}`} onClick={remove}><X size={13} /></button>
  </li>
}

export function Composer({ text, setText, files, addFiles, removeFile, editing, send, sendVoice }: {
  text: string; setText: (value: string) => void; files: File[]; addFiles: (files: File[]) => void; removeFile: (index: number) => void
  editing: boolean; send: () => void; sendVoice: (file: File, duration: number) => void
}) {
  const toast = useToast()
  const box = useRef<HTMLTextAreaElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const startedAt = useRef(0)
  const analyserFrame = useRef(0)
  const [recording, setRecording] = useState(false)
  const [locked, setLocked] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [levels, setLevels] = useState<number[]>(Array(28).fill(3))
  const ready = Boolean(text.trim()) || (!editing && files.length > 0)

  useLayoutEffect(() => {
    const el = box.current
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 140)}px` }
  }, [text, recording])

  useEffect(() => {
    if (!recording) return
    const timer = window.setInterval(() => {
      const duration = (Date.now() - startedAt.current) / 1000
      setElapsed(duration)
      if (duration >= MAX_VOICE_SECONDS) stopRecording(true)
    }, 200)
    return () => window.clearInterval(timer)
  }, [recording])

  const stopRecording = (keep: boolean) => {
    const rec = recorder.current
    if (!rec) return
    recorder.current = null
    const duration = Math.min(MAX_VOICE_SECONDS, (Date.now() - startedAt.current) / 1000)
    rec.onstop = () => {
      rec.stream.getTracks().forEach((t) => t.stop())
      if (!keep) return
      const type = rec.mimeType.split(';')[0] || 'audio/webm'
      const blob = new Blob(chunks.current, { type })
      if (blob.size > MAX_VOICE_BYTES) { toast('error', 'Voice note is over the 10 MB limit.'); return }
      if (blob.size < 500) { toast('error', 'Voice note is too short.'); return }
      const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'
      sendVoice(new File([blob], `voice-note.${ext}`, { type }), duration)
    }
    rec.stop()
    setRecording(false); setLocked(false); setLevels(Array(28).fill(3))
    if (analyserFrame.current) cancelAnimationFrame(analyserFrame.current)
  }

  useEffect(() => () => { if (recorder.current) stopRecording(false) }, [])

  const record = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('Voice recording is not supported in this browser.')
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      const mimeType = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].find((type) => MediaRecorder.isTypeSupported(type))
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      chunks.current = []
      rec.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data) }
      recorder.current = rec; startedAt.current = Date.now()
      rec.start(250); setElapsed(0); setRecording(true); setLocked(false)
      try {
        const context = new AudioContext()
        const source = context.createMediaStreamSource(stream)
        const analyser = context.createAnalyser()
        analyser.fftSize = 64; source.connect(analyser)
        const data = new Uint8Array(analyser.frequencyBinCount)
        const draw = () => {
          analyser.getByteFrequencyData(data)
          setLevels(Array.from({ length: 28 }, (_, i) => Math.max(3, Math.min(26, (data[Math.floor(i * data.length / 28)] / 255) * 26))))
          analyserFrame.current = requestAnimationFrame(draw)
        }
        draw()
        rec.addEventListener('stop', () => { void context.close() }, { once: true })
      } catch { /* Timer and recording remain available if waveform analysis is unavailable. */ }
    } catch (error) { toast('error', error instanceof Error ? error.message : 'Allow microphone access to record.') }
  }

  return <footer className="kc-composer">
    {files.length > 0 && !editing && <ul className="kc-tray">{files.map((f, i) => <Thumb key={`${f.name}-${f.lastModified}-${i}`} file={f} remove={() => removeFile(i)} />)}</ul>}
    {recording ? <div className="kc-recording">
      <button type="button" aria-label="Discard recording" onClick={() => stopRecording(false)}><Trash2 size={19} /></button>
      <div className="kc-record-live"><span className="kc-rec"><i />{seconds(elapsed)}</span><div className="kc-wave" aria-label="Live audio waveform">{levels.map((height, i) => <i key={i} style={{ height }} />)}</div></div>
      <button type="button" aria-label={locked ? 'Recording locked' : 'Lock recording'} title="Lock recording" onClick={() => setLocked(true)}><Lock size={17} /></button>
      <button type="button" className="kc-send" aria-label="Send voice message" onClick={() => stopRecording(true)}><Send size={18} /></button>
    </div> : <div className="kc-line">
      {!editing && <label className="kc-attach" title="Attach photos, videos or files"><Paperclip size={20} /><input type="file" multiple accept={ACCEPT} aria-label="Attach files" onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = '' }} /></label>}
      <div className="kc-input">
        <EmojiField grow><textarea ref={box} rows={1} aria-label="Message" placeholder={files.length ? 'Add a caption' : 'Message'} maxLength={4000} value={text}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => { const pasted = [...e.clipboardData.files]; if (pasted.length && !editing) { e.preventDefault(); addFiles(pasted) } }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !window.matchMedia('(pointer: coarse)').matches) { e.preventDefault(); send() } }} /></EmojiField>
        <button type="button" className="kc-send" aria-label={editing ? 'Save edit' : 'Send'} title={editing ? 'Save edit' : 'Send'} disabled={!ready} onClick={send}><Send size={18} /></button>
      </div>
      {!ready && !editing && <button type="button" className="kc-mic" aria-label="Record voice message" onClick={() => void record()}><Mic size={20} /></button>}
    </div>}
    {recording && <div className="kc-record-hint">{locked ? 'Recording locked · tap send when finished' : 'Recording · tap lock to finish hands-free'}</div>}
  </footer>
}
