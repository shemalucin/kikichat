import { fastStart } from '../../lib/media'
import { backupUploadedMedia } from '../../lib/googleDriveBackup'
import { API_URL } from '../../config'
import { EmojiField } from '../../emoji/EmojiField'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, CircleHelp, Eye, EyeOff, ListChecks, Loader2, MapPin, Mic, Music2, UploadCloud, Pause, Play, Smile, Square, Timer } from 'lucide-react'
import { useToast } from '../../components/toast-context'
import { supabase } from '../../lib/supabase'
import { fetchMusicTracks, type MusicTrack } from '../../music/catalog'
import { nameOf, type Profile } from '../data'
import { Canvas, type Music, type Sticker, type Story } from './Stories'

// Loaded only when someone opens an editor.
const PhotoStudio = lazy(() => import('../../editor/PhotoStudio').then((m) => ({ default: m.PhotoStudio })))
const VideoStudio = lazy(() => import('../../editor/VideoStudio').then((m) => ({ default: m.VideoStudio })))

const STICKERS: [Sticker['type'], string, string][] = [['music', 'Music', ''], ['poll', 'Poll', 'Which one?'], ['qa', 'Q&A Box', 'Ask Me Anything!'], ['mood', 'Mood Vibe', '🔥'], ['location', 'Location', 'Kigali, Rwanda'], ['countdown', 'Countdown', 'Counting down']]
const FILTERS = [['original', 'Original'], ['amber', 'Kiki Amber'], ['vivid', 'Vivid'], ['noir', 'Noir'], ['golden', 'Golden Hour']]
const TABS = { media: 'Photo / Video', voice: 'Voice Note', text: 'Text Story' }

const ICONS = { music: Music2, poll: ListChecks, qa: CircleHelp, mood: Smile, location: MapPin, countdown: Timer, text: Smile }
const FEEDS = ['All Trending', 'Rwandan', 'Afrobeats'] as const

/** Draws the microphone's live waveform while recording. */
function LiveWave({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const audio = new AudioContext()
    const analyser = audio.createAnalyser()
    analyser.fftSize = 512
    audio.createMediaStreamSource(stream).connect(analyser)
    const data = new Uint8Array(analyser.fftSize)
    let frame = 0
    const draw = () => {
      const c = ref.current!, g = c.getContext('2d')!
      analyser.getByteTimeDomainData(data)
      g.clearRect(0, 0, c.width, c.height)
      g.fillStyle = '#FF6B00'
      for (let i = 0; i < 48; i++) {
        const h = Math.max(3, Math.abs(data[i * 10] - 128) / 128 * c.height * 2)
        g.fillRect(i * 6, (c.height - h) / 2, 3, h)
      }
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => { cancelAnimationFrame(frame); void audio.close() }
  }, [stream])
  return <canvas ref={ref} width={288} height={48} aria-hidden="true" />
}

export function StoryStudio({ me, onClose, onShared }: { me: string; onClose: () => void; onShared: () => void }) {
  const toast = useToast()
  const [mode, setMode] = useState<keyof typeof TABS>('media')
  const [file, setFile] = useState<File | null>(null)
  const [src, setSrc] = useState('')
  const [filter, setFilter] = useState('original')
  const [editing, setEditing] = useState<{ file: File; url: string } | null>(null)
  const edit = (f: File) => setEditing({ file: f, url: URL.createObjectURL(f) })
  const closeEditor = () => setEditing((e) => { if (e) URL.revokeObjectURL(e.url); return null })
  const takeEdited = (f: File) => { if (f.size > 26214400) return toast('error', 'The edited file is over 25 MB. Export at a smaller size.'); setFile(f); closeEditor() }
  const [gradient, setGradient] = useState('ember')
  const [stickers, setStickers] = useState<Sticker[]>([])
  const [picked, setPicked] = useState('')
  const [music, setMusic] = useState<Music | null>(null)
  const [musicCoverVisible, setMusicCoverVisible] = useState(true)
  const [length, setLength] = useState(30)
  const [query, setQuery] = useState('')
  const [feed, setFeed] = useState<typeof FEEDS[number]>('All Trending')
  const [live, setLive] = useState<MediaStream | null>(null)
  const [tracks, setTracks] = useState<MusicTrack[]>([])
  const [playing, setPlaying] = useState(false)
  const [audience, setAudience] = useState('followers')
  const [caption, setCaption] = useState('')
  const [followers, setFollowers] = useState<Profile[]>([])
  const [close, setClose] = useState<string[]>([])
  const [seconds, setSeconds] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const sticker = stickers.find((s) => s.id === picked)

  useEffect(() => { if (!file) { setSrc(''); return } const url = URL.createObjectURL(file); setSrc(url); return () => URL.revokeObjectURL(url) }, [file])
  useEffect(() => {
    const c = new AbortController()
    const t = window.setTimeout(() => void fetchMusicTracks(query, feed, c.signal).then((r) => setTracks(r.tracks.slice(0, 20))).catch(() => { if (!c.signal.aborted) setTracks([]) }), 300)
    return () => { window.clearTimeout(t); c.abort() }
  }, [query, feed])
  useEffect(() => {
    void supabase.from('follows').select('p:profiles!follows_follower_id_fkey(*)').eq('following_id', me).then(({ data }) => setFollowers((data as unknown as { p: Profile | null }[] | null)?.flatMap((x) => x.p ? [x.p] : []) ?? []))
    void supabase.from('close_friends').select('friend_id').eq('user_id', me).then(({ data }) => setClose(data?.map((x) => x.friend_id) ?? []))
    return () => { const r = recorder.current; if (r) { r.onstop = null; r.stream.getTracks().forEach((t) => t.stop()) } }
  }, [me])
  useEffect(() => {
    if (seconds === null) return
    if (seconds >= 15) { recorder.current?.stop(); return }
    const t = window.setTimeout(() => setSeconds(seconds + 1), 1000)
    return () => window.clearTimeout(t)
  }, [seconds])

  const add = (type: Sticker['type'], text: string) => {
    const s: Sticker = { id: crypto.randomUUID(), type, text, x: 50, y: type === 'music' ? 12 : 50, ...(type === 'poll' ? { a: 'Yes', b: 'No' } : {}), ...(type === 'text' ? { color: 'orange', font: 'bold' } : {}),
      ...(type === 'countdown' ? { date: new Date(Date.now() + 86400000).toISOString() } : {}) }
    setStickers((all) => [...all, s]); setPicked(type === 'music' ? '' : s.id)
  }
  const toggle = (type: Sticker['type'], text: string) => {
    if (type === 'music' && !music) return toast('error', 'Pick a song first.')
    if (type === 'music') {
      const nextVisible = !musicCoverVisible
      setMusicCoverVisible(nextVisible)
      if (!stickers.some((s) => s.type === 'music')) add('music', text)
      else setStickers((all) => all.map((s) => s.type === 'music' ? { ...s, showArt: nextVisible } : s))
      return
    }
    if (stickers.some((s) => s.type === type)) setStickers((all) => all.filter((s) => s.type !== type))
    else add(type, text)
  }
  const patch = (id: string, change: Partial<Sticker>) => setStickers((all) => all.map((s) => s.id === id ? { ...s, ...change } : s))
  const choose = (t: MusicTrack) => {
    setMusic({ id: t.id, title: t.title, artist: t.artist, art: t.artworkUrl, url: t.previewUrl, start: 0 }); setLength(t.previewDuration); setPlaying(false); setQuery('')
    if (!stickers.some((s) => s.type === 'music')) add('music', '')
    else setStickers((all) => all.map((s) => s.type === 'music' ? { ...s, showArt: musicCoverVisible } : s))
  }
  const preview = () => {
    const a = audio.current!
    if (playing) { a.pause(); setPlaying(false); return }
    a.currentTime = music!.start
    a.play().then(() => setPlaying(true)).catch(() => toast('error', 'Could not play this song.'))
  }
  const accept = (f?: File) => {
    if (!f) return
    const video = ['video/mp4', 'video/webm'].includes(f.type)
    if (!['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'].includes(f.type) || f.size > (video ? 104857600 : 26214400)) return toast('error', 'Use JPG, PNG or WEBP up to 25 MB, or MP4 or WEBM up to 100 MB.')
    if (f.type.startsWith('image/')) return setFile(f)
    const v = document.createElement('video')
    const url = URL.createObjectURL(f)
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(url)
      // Long or large videos go to the editor to be trimmed or compressed first.
      if (v.duration > 30.5 || f.size > 26214400) { toast('success', 'Trim to 30 seconds, then export.'); edit(f) } else setFile(f)
    }
    v.onerror = () => { URL.revokeObjectURL(url); toast('error', 'That video could not be read.') }
    v.src = url
  }
  const record = async () => {
    if (seconds !== null) { recorder.current?.stop(); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const r = new MediaRecorder(stream)
      const parts: Blob[] = []
      r.ondataavailable = (e) => parts.push(e.data)
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop()); recorder.current = null; setSeconds(null)
        const type = r.mimeType.split(';')[0]
        setFile(new File(parts, `voice.${type.split('/')[1]}`, { type }))
      }
      recorder.current = r; r.start(); setLive(stream); setFile(null); setSeconds(0)
    } catch { toast('error', 'Allow microphone access to record.') }
  }
  const friend = async (id: string) => {
    const on = close.includes(id)
    const { error } = on ? await supabase.from('close_friends').delete().match({ user_id: me, friend_id: id }) : await supabase.from('close_friends').insert({ user_id: me, friend_id: id })
    if (error) toast('error', 'Could not update Close Friends.')
    else setClose((all) => on ? all.filter((x) => x !== id) : [...all, id])
  }

  const kind: Story['media_type'] = mode === 'text' ? 'text' : mode === 'voice' ? 'voice' : file?.type.startsWith('video/') ? 'video' : 'image'
  const ready = seconds === null && (mode === 'media' ? Boolean(file) : mode === 'voice' ? Boolean(file || music) : stickers.some((s) => s.type === 'text' && s.text.trim()))
  const style = `none|${filter}|${gradient}`
  const saveDraft = async () => {
    setBusy(true);audio.current?.pause();setPlaying(false)
    let path:string|null=null
    try{
      let mediaUrl:string|null=null
      if(file){
        path=`${me}/drafts/${crypto.randomUUID()}.${file.type.split('/')[1]||'bin'}`
        const up=await supabase.storage.from('stories-media').upload(path,await fastStart(file),{contentType:file.type,cacheControl:'31536000'})
        if(up.error)throw up.error
        mediaUrl=supabase.storage.from('stories-media').getPublicUrl(path).data.publicUrl
      }
      const {data}=await supabase.auth.getSession()
      if(!data.session)throw new Error('Please sign in again.')
      const response=await fetch(API_URL+'/api/content/drafts',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify({
        caption:caption.trim(),mediaType:kind,targetType:'story',mediaUrl,backgroundStyle:style,audience,
        musicData:music,stickerData:stickers,
      })})
      const body=await response.json().catch(()=>null)
      if(!response.ok)throw new Error(body?.error?.message||'Could not save this story draft.')
      toast('success','Your edited story is saved in Drafts.')
      onClose()
    }catch(e){
      if(path)void supabase.storage.from('stories-media').remove([path])
      toast('error',(e as Error).message||'Could not save story draft.')
    }finally{setBusy(false)}
  }

  const share = async () => {
    setBusy(true); audio.current?.pause(); setPlaying(false)
    let path: string | null = null
    try {
      if (file) {
        path = `${me}/${crypto.randomUUID()}.${file.type.split('/')[1]}`
        const up = await supabase.storage.from('stories-media').upload(path, await fastStart(file), { contentType: file.type, cacheControl: '31536000' })
        if (up.error) { path = null; throw up.error }
      }
      const { error } = await supabase.from('stories').insert({ user_id: me, media_type: kind, media_url: path, background_style: style, music_data: music, sticker_data: stickers, audience, caption: caption.trim() })
      if (error) throw error
      if (path) void backupUploadedMedia([{ bucket: 'stories-media', path }]).then((result) => {
        if (result.failed) toast('error', 'Your story is safe in KikiChat Storage, but its Google Drive backup did not finish.')
      })
      onShared()
    } catch {
      if (path) void supabase.storage.from('stories-media').remove([path])
      toast('error', 'Your story was not shared. Try again.'); setBusy(false)
    }
  }
  const tab = (next: keyof typeof TABS) => { if (seconds === null && next !== mode) { setMode(next); setFile(null); if (next === 'text' && !stickers.some((s) => s.type === 'text')) add('text', 'Type your mood') } }

  const picker = <input type="file" hidden accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={(e) => { accept(e.target.files?.[0]); e.target.value = '' }} />

  return createPortal(
    <div className="ks ks-modal" role="dialog" aria-modal="true" aria-label="Create Kiki Story">
      <div className="ks-studio">
        <header><button onClick={onClose} disabled={busy}><ChevronLeft size={16} /> Close</button><strong><span className="ks-live-dot" /> Create Story</strong>
          <button className="ks-secondary" disabled={!ready || busy} onClick={() => void saveDraft()}>{busy ? <Loader2 className="ks-spin" size={16} /> : 'Save draft'}</button><button className="ks-primary" disabled={!ready || busy} onClick={() => void share()}>{busy ? <Loader2 className="ks-spin" size={16} /> : 'Share story'}</button></header>
        <div className="ks-cols">
          <div className="ks-stage" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (mode === 'media') accept(e.dataTransfer.files[0]) }}>
            {mode === 'media' && !file ? <label className="ks-drop" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.querySelector('input')?.click() }}>
              <UploadCloud size={34} /><b>Drag & drop photo or video</b><span>or click to browse files</span><small>JPG, PNG, WEBP, MP4, WEBM • Max 30s</small>{picker}</label>
              : <Canvas style={style} kind={kind} src={kind === 'voice' ? '' : src} music={music} stickers={stickers} onMove={(id, x, y) => patch(id, { x, y })} onTap={setPicked} />}
            {mode === 'media' && file && <label className="ks-change">Change file{picker}</label>}
            {mode === 'media' && file && <button className="ks-change" onClick={() => edit(file)}>Edit {file.type.startsWith('video/') ? 'video' : 'photo'}</button>}
            <small>Drag to reposition • Tap to edit</small>
          </div>
          <div className="ks-panel">
            <nav>{(Object.keys(TABS) as (keyof typeof TABS)[]).map((k) => <button key={k} aria-pressed={mode === k} onClick={() => tab(k)}>{TABS[k]}</button>)}</nav>
            {mode === 'media' && <>
              <h3>Filters & Text</h3>
              <div className="ks-chips">{FILTERS.map(([k, l]) => <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div>
            </>}
            {mode === 'voice' && <div className="ks-record">
              <button onClick={() => void record()}>{seconds !== null ? <><Square size={16} /> Stop {seconds}s / 15s</> : <><Mic size={16} /> {file ? 'Re-record' : 'Record voice note'}</>}</button>
              {seconds !== null && live && <LiveWave stream={live} />}{file && src && <audio src={src} controls />}<small>Or share just a song from the list below.</small></div>}
            {mode === 'text' && <button onClick={() => add('text', 'Type your mood')}>+ Add quote</button>}
            {mode !== 'media' && <div className="ks-swatches">{['ember', 'sunset', 'night', 'aurora'].map((g) => <button key={g} className={`bg-${g}`} aria-label={`${g} background`} aria-pressed={gradient === g} onClick={() => setGradient(g)} />)}</div>}
            {mode !== 'text' && <button onClick={() => add('text', 'Your text')}>+ Add Text overlay</button>}

            <h3>Music & Audio</h3>
            <EmojiField><input placeholder="Search trending songs or artists..." value={query} onChange={(e) => setQuery(e.target.value)} /></EmojiField>
            <div className="ks-chips">{FEEDS.map((f) => <button key={f} aria-pressed={feed === f} onClick={() => { setFeed(f); setQuery('') }}>{f}</button>)}</div>
            <div className="ks-tracks">{tracks.map((t) => <button className="ks-track-option" key={t.id} aria-pressed={music?.id === t.id} onClick={() => choose(t)}>
              {t.artworkUrl ? <img src={t.artworkUrl} alt="" loading="lazy" /> : <span className="ks-track-art-fallback"><Music2 size={17} /></span>}
              <span><b>{t.title}</b><small>{t.artist}</small></span><small className="ks-track-select">{music?.id === t.id ? 'Selected' : 'Choose'}</small>
            </button>)}</div>
            {music && <div className="ks-trim">
              <b>{music.title}</b>
              <button aria-label={playing ? 'Pause' : 'Play'} onClick={preview}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
              <span className="ks-wave">{Array.from({ length: 50 }, (_, i) => <i key={i} className={i / 50 * length >= music.start && i / 50 * length < music.start + 15 ? 'in' : ''} style={{ height: `${25 + (i * 37) % 70}%` }} />)}
                <input aria-label="Clip start" type="range" min={0} max={Math.max(0, length - 15)} step={0.5} value={music.start} onChange={(e) => { const start = Number(e.target.value); setMusic({ ...music, start }); if (audio.current) audio.current.currentTime = start }} /></span>
              <small>{music.start.toFixed(0)}s to {(music.start + 15).toFixed(0)}s</small>
              <button type="button" className="ks-cover-toggle" aria-pressed={stickers.some((s) => s.type === 'music')} onClick={() => { const next = !musicCoverVisible; setMusicCoverVisible(next); if (!stickers.some((s) => s.type === 'music')) add('music', ''); else setStickers((all) => all.map((s) => s.type === 'music' ? { ...s, showArt: next } : s)) }}>
                {musicCoverVisible ? <><EyeOff size={14} /> Hide song cover</> : <><Eye size={14} /> Show song cover</>}
              </button>
              <button onClick={() => { audio.current?.pause(); setPlaying(false); setMusic(null); setMusicCoverVisible(true); setStickers((all) => all.filter((s) => s.type !== 'music')) }}>Remove song</button>
              <audio ref={audio} src={music.url} onTimeUpdate={(e) => { if (e.currentTarget.currentTime >= music.start + 15) e.currentTarget.currentTime = music.start }} />
            </div>}

            <h3>Interactive Stickers</h3>
            <div className="ks-grid ks-tools">{STICKERS.map(([type, label, text]) => { const Icon = ICONS[type]; return <button key={type} aria-pressed={stickers.some((s) => s.type === type)} onClick={() => toggle(type, text)}><Icon size={20} />{label}</button> })}</div>
            {sticker && sticker.type !== 'music' && <div className="ks-edit">
              <EmojiField><input aria-label="Sticker text" maxLength={120} value={sticker.text} onChange={(e) => patch(sticker.id, { text: e.target.value })} /></EmojiField>
              {sticker.type === 'poll' && (['a', 'b'] as const).map((k) => <EmojiField key={k}><input aria-label={`Option ${k.toUpperCase()}`} maxLength={30} value={sticker[k]} onChange={(e) => patch(sticker.id, { [k]: e.target.value })} /></EmojiField>)}
              {sticker.type === 'countdown' && <input type="datetime-local" aria-label="Countdown to" onChange={(e) => e.target.value && patch(sticker.id, { date: new Date(e.target.value).toISOString() })} />}
              {sticker.type === 'text' && <div className="ks-chips">{['orange', 'white', 'neon'].map((c) => <button key={c} aria-pressed={sticker.color === c} onClick={() => patch(sticker.id, { color: c })}>{c}</button>)}
                {['bold', 'serif', 'mono'].map((f) => <button key={f} aria-pressed={sticker.font === f} onClick={() => patch(sticker.id, { font: f })}>{f}</button>)}</div>}
              <button onClick={() => { setStickers((all) => all.filter((s) => s.id !== sticker.id)); setPicked('') }}>Delete sticker</button>
            </div>}
            <h3>Story caption</h3>
            <EmojiField><input aria-label="Story caption" placeholder="Add a thought to your story…" maxLength={180} value={caption} onChange={(e) => setCaption(e.target.value)} /></EmojiField>
            <small className="ks-caption-count">{caption.length}/180</small>
            <h3>Audience & Privacy</h3>
            <div className="ks-chips">{[['followers', 'Followers'], ['close_friends', 'Close Friends']].map(([k, l]) => <button key={k} aria-pressed={audience === k} onClick={() => setAudience(k)}>{l}</button>)}</div>
            {audience === 'close_friends' && <div className="ks-tracks">{followers.map((p) => <button key={p.id} aria-pressed={close.includes(p.id)} onClick={() => void friend(p.id)}><b>{nameOf(p)}</b><small>{close.includes(p.id) ? '✓ Close friend' : 'Add'}</small></button>)}</div>}
            <small>Your story will be visible for 24 hours</small>
          </div>
        </div>
      </div>
      <Suspense fallback={null}>
        {editing && (editing.file.type.startsWith('video/')
          ? <VideoStudio source={editing.file} onClose={closeEditor} onDone={takeEdited} doneLabel="Add to story" maxBytes={26214400} maxSeconds={30} />
          : <PhotoStudio photos={[{ id: 'story', ...editing }]} onBack={closeEditor} onDone={([f]) => takeEdited(f)} doneLabel="Add to story" />)}
      </Suspense>
    </div>, document.body)
}
