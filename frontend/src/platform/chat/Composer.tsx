import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { FileText, Mic, Paperclip, Send, Trash2, X } from 'lucide-react'
import { EmojiField } from '../../emoji/EmojiField'
import { useToast } from '../../components/toast-context'
import { seconds } from './format'

const ACCEPT = 'image/*,.heic,.heif,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv'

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
  editing: boolean; send: () => void; sendVoice: (file: File) => void
}) {
  const toast = useToast()
  const box = useRef<HTMLTextAreaElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const ready = Boolean(text.trim()) || (!editing && files.length > 0)

  useLayoutEffect(() => {
    const el = box.current
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 140)}px` }
  }, [text, recording])
  useEffect(() => {
    if (!recording) return
    const from = Date.now(), timer = window.setInterval(() => setElapsed((Date.now() - from) / 1000), 500)
    return () => window.clearInterval(timer)
  }, [recording])

  const finish = (keep: boolean) => {
    const rec = recorder.current
    if (!rec) return
    if (!keep) rec.onstop = () => rec.stream.getTracks().forEach((t) => t.stop())
    recorder.current = null; rec.stop(); setRecording(false)
  }
  // Leaving the chat discards a recording in progress.
  useEffect(() => () => finish(false), []) // eslint-disable-line react-hooks/exhaustive-deps

  const record = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      // AAC in MP4 plays on every phone, including iPhones; other formats are the fallback.
      const mimeType = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus'].find((type) => MediaRecorder.isTypeSupported(type))
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined), parts: Blob[] = []
      rec.ondataavailable = (e) => parts.push(e.data)
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        const type = rec.mimeType.split(';')[0]
        sendVoice(new File(parts, `voice.${type.split('/')[1]}`, { type }))
      }
      recorder.current = rec; rec.start(); setElapsed(0); setRecording(true)
    } catch { toast('error', 'Allow microphone access to record.') }
  }

  return <footer className="kc-composer">
    {files.length > 0 && !editing && <ul className="kc-tray">{files.map((f, i) => <Thumb key={`${f.name}-${f.lastModified}-${i}`} file={f} remove={() => removeFile(i)} />)}</ul>}
    {recording ? <div className="kc-line">
      <button type="button" aria-label="Discard recording" onClick={() => finish(false)}><Trash2 size={20} /></button>
      <span className="kc-rec" role="status"><i />Recording {seconds(elapsed)}</span>
      <button type="button" className="kc-send" aria-label="Send voice message" onClick={() => finish(true)}><Send size={18} /></button>
    </div> : <div className="kc-line">
      {!editing && <label className="kc-attach" title="Attach photos, videos or files"><Paperclip size={20} /><input type="file" multiple accept={ACCEPT} aria-label="Attach files" onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = '' }} /></label>}
      <div className="kc-input">
        <EmojiField grow><textarea ref={box} rows={1} aria-label="Message" placeholder={files.length ? 'Add a caption' : 'Message'} maxLength={4000} value={text}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => { const pasted = [...e.clipboardData.files]; if (pasted.length && !editing) { e.preventDefault(); addFiles(pasted) } }}
        onKeyDown={(e) => {
          // On touch keyboards Enter makes a new line; the button sends.
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !window.matchMedia('(pointer: coarse)').matches) { e.preventDefault(); send() }
        }} /></EmojiField>
        <button type="button" className="kc-send" aria-label={editing ? 'Save edit' : 'Send'} title={editing ? 'Save edit' : 'Send'} disabled={!ready} onClick={send}><Send size={18} /></button>
      </div>
      {!ready && !editing && <button type="button" className="kc-mic" aria-label="Record voice message" onClick={() => void record()}><Mic size={20} /></button>}
    </div>}
  </footer>
}
