import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Music2, Pause, Play, Search, Trash2, Upload } from 'lucide-react'
import { EmojiField } from '../emoji/EmojiField'
import { fetchMusicTracks, fetchTrackBlob, fetchTrackLyrics, FILTERS, type MusicFilter, type MusicTrack, type Source, type TrackLyrics } from './catalog'
import { cutToWav, decode, peaks, removeSong, saveSong, savedSongs, type SavedSong } from './audioFile'
import { AudioTrimmer } from './AudioTrimmer'
import './music.css'

/** `file` is the cut audio. It is absent for catalogue songs when `asFile` is off: those are streamed, not copied. */
export type MusicPick = { track: MusicTrack; start: number; duration: number; file?: File }
type Draft = { track: MusicTrack; url: string; duration: number; audio: AudioBuffer | null; bars: number[] | null; range: [number, number] }

const MAX_UPLOAD = 50 * 1048576
const SOURCES: [Source, string][] = [['all', 'All'], ['deezer', 'Deezer previews'], ['audius', 'Audius full songs']]
const length = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function MusicPicker({ asFile, maxLength, defaultLength, actionLabel, onPick }: {
  asFile: boolean; maxLength: number; defaultLength: number; actionLabel: string; onPick: (pick: MusicPick) => void
}) {
  const [tab, setTab] = useState<'browse' | 'extra'>('browse')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<MusicFilter>('All Trending')
  const [source, setSource] = useState<Source>('all')
  const [page, setPage] = useState(0)
  const [list, setList] = useState<{ tracks: MusicTrack[]; more: boolean }>({ tracks: [], more: false })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [songs, setSongs] = useState<SavedSong[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [opening, setOpening] = useState('')
  const [playing, setPlaying] = useState('')
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null)
  const [lyricsLoading, setLyricsLoading] = useState(false)
  const [lyricsError, setLyricsError] = useState('')
  const player = useRef<HTMLAudioElement>(null)
  const job = useRef<AbortController | null>(null)
  const urls = useRef<string[]>([])

  useEffect(() => { void savedSongs().then(setSongs, () => {}) }, [])
  useEffect(() => () => { job.current?.abort(); urls.current.forEach((u) => URL.revokeObjectURL(u)) }, [])

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('')
      try {
        const result = await fetchMusicTracks(query, filter, controller.signal, page, source)
        if (controller.signal.aborted) return
        setList((old) => ({ more: result.more, tracks: page ? [...old.tracks, ...result.tracks.filter((t) => !old.tracks.some((o) => o.id === t.id))] : result.tracks }))
        setError(result.warning)
      } catch (e) {
        if (!controller.signal.aborted) { setError((e as Error).message); if (!page) setList({ tracks: [], more: false }) }
      }
      if (!controller.signal.aborted) setLoading(false)
    }, query.trim() ? 300 : 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [query, filter, source, page])

  const restart = () => { setPage(0); setList({ tracks: [], more: false }) }
  const stop = () => { player.current?.pause(); setPlaying('') }
  const loadLyrics = async (t: MusicTrack) => {
    setLyrics(null); setLyricsError(''); setLyricsLoading(true)
    try { setLyrics(await fetchTrackLyrics(t, new AbortController().signal)) }
    catch (e) { setLyricsError((e as Error).message || 'Lyrics are unavailable.') }
    finally { setLyricsLoading(false) }
  }
  const preview = (t: MusicTrack) => {
    const a = player.current!
    if (playing === t.id) return stop()
    a.src = t.previewUrl; setPlaying(t.id); void loadLyrics(t)
    void a.play().catch((e: Error) => { if (e.name !== 'AbortError') { setPlaying(''); setError('Could not play that song. Try another.') } })
  }
  const link = (blob: Blob) => { const u = URL.createObjectURL(blob); urls.current.push(u); return u }

  /** Opens the trimmer for a catalogue song or an uploaded file. */
  const open = async (track: MusicTrack, local?: Blob) => {
    stop(); void loadLyrics(track); job.current?.abort()
    const controller = job.current = new AbortController()
    setOpening(track.id); setError('')
    let audio: AudioBuffer | null = null, blob: Blob | null = null
    try {
      blob = local ?? await fetchTrackBlob(track, controller.signal)
      audio = await decode(blob)
    } catch {
      // A streamed pick can still be trimmed without a waveform; a copy cannot be made.
      if (controller.signal.aborted) return
      if (asFile || local) { setOpening(''); return setError(local ? 'This browser cannot read that audio file. Try MP3, M4A or WAV.' : 'Could not download this song. Try another.') }
    }
    if (controller.signal.aborted) return
    const duration = audio?.duration ?? track.previewDuration
    setDraft({ track, audio, duration, url: blob ? link(blob) : track.previewUrl, bars: audio && peaks(audio), range: [0, Math.min(duration, defaultLength, maxLength)] })
    setOpening('')
  }
  const asTrack = (s: SavedSong): MusicTrack => ({ id: `upload:${s.id}`, providerId: s.id, source: 'upload', title: s.name.replace(/\.[^.]+$/, ''), artist: 'Your upload', artworkUrl: null, duration: s.duration, previewDuration: s.duration, previewUrl: '', streamable: true })

  const upload = async (file: File) => {
    setError('')
    if (file.size > MAX_UPLOAD) return setError('Choose an audio file of 50 MB or less.')
    setOpening('upload')
    try {
      const song = { id: crypto.randomUUID(), name: file.name, blob: file as Blob, duration: (await decode(file)).duration, added: Date.now() }
      // Private browsing can refuse storage; the song still works for this visit.
      await saveSong(song).catch(() => {})
      setSongs((all) => [song, ...all])
      await open(asTrack(song), file)
    } catch { setOpening(''); setError('This browser cannot read that audio file. Try MP3, M4A or WAV.') }
  }

  const use = () => {
    if (!draft) return
    const [start, end] = draft.range
    const file = draft.audio && (asFile || draft.track.source === 'upload') ? cutToWav(draft.audio, start, end, `${draft.track.title} - ${draft.track.artist}`) : undefined
    onPick({ track: draft.track, start: file ? 0 : start, duration: end - start, file })
    setDraft(null)
  }

  const row = (t: MusicTrack, extra?: SavedSong) => <li key={t.id}>
    <span className="mu-art">{t.artworkUrl ? <img src={t.artworkUrl} alt="" loading="lazy" /> : <Music2 size={18} />}</span>
    <span className="mu-name"><strong title={t.title}>{t.title}</strong><small>{t.artist}, {length(t.duration)}{t.source === 'deezer' ? ', 30s preview' : ''}</small></span>
    {extra
      ? <button type="button" className="mu-icon" aria-label={`Delete ${t.title}`} onClick={() => { void removeSong(extra.id).catch(() => {}); setSongs((all) => all.filter((s) => s.id !== extra.id)) }}><Trash2 size={15} /></button>
      : <button type="button" className="mu-icon" aria-label={`${playing === t.id ? 'Pause' : 'Play'} ${t.title}`} onClick={() => preview(t)}>{playing === t.id ? <Pause size={15} /> : <Play size={15} />}</button>}
    <button type="button" className="mu-pick" disabled={Boolean(opening)} onClick={() => void open(t, extra?.blob)}>{opening === t.id ? 'Opening…' : 'Trim'}</button>
  </li>

  return <div className="mu">
    {draft ? <>
      <button type="button" className="mu-back" onClick={() => setDraft(null)}><ArrowLeft size={15} />All songs</button>
      <p className="mu-title"><strong>{draft.track.title}</strong><small>{draft.track.artist}</small></p>
      <AudioTrimmer url={draft.url} duration={draft.duration} bars={draft.bars} range={draft.range} maxLength={maxLength} onChange={(range) => setDraft((d) => d && { ...d, range })} />
      <p className="mu-note">Drag the handles to cut, or drag the middle to move the selection.</p>
      <button type="button" className="mu-use" onClick={use}>{actionLabel}</button>
    </> : <>
      <div className="mu-tabs" role="tablist">
        {([['browse', 'Songs'], ['extra', 'Extra songs']] as const).map(([id, label]) => <button type="button" role="tab" key={id} aria-selected={tab === id} onClick={() => { stop(); setTab(id); setError('') }}>{label}</button>)}
      </div>
      {tab === 'browse' ? <>
        <label className="mu-search"><Search size={16} /><EmojiField grow><input type="search" aria-label="Search songs" placeholder="Song or artist" value={query} onChange={(e) => { restart(); setQuery(e.target.value) }} /></EmojiField></label>
        <div className="mu-chips">{FILTERS.map((f) => <button type="button" key={f} aria-pressed={filter === f && !query} onClick={() => { restart(); setQuery(''); setFilter(f) }}>{f}</button>)}</div>
        <div className="mu-chips">{SOURCES.map(([id, label]) => <button type="button" key={id} aria-pressed={source === id} onClick={() => { restart(); setSource(id) }}>{label}</button>)}</div>
        <ul className="mu-list">{list.tracks.map((t) => row(t))}
          {loading && <li className="mu-note">Loading songs…</li>}
          {!loading && !list.tracks.length && <li className="mu-note">No songs found. Try another search or category.</li>}
          {!loading && list.more && <li><button type="button" className="mu-more" onClick={() => setPage((p) => p + 1)}>Load more songs</button></li>}
        </ul>
      </> : <>
        <label className="mu-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void upload(f) }}>
          <Upload size={22} /><strong>{opening === 'upload' ? 'Reading your file…' : 'Upload a song'}</strong><small>MP3, M4A, WAV or OGG, up to 50 MB. Saved on this device only. Use audio you have the right to share.</small>
          <input type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f) }} />
        </label>
        <ul className="mu-list">{songs.map((s) => row(asTrack(s), s))}</ul>
      </>}
    </>}
    {(playing || lyricsLoading || lyrics || lyricsError) && <section className="mu-lyrics" aria-live="polite"><div className="mu-lyrics-head"><strong>Song lyrics</strong>{lyrics?.instrumental && <small>Instrumental</small>}</div>{lyricsLoading ? <p className="mu-note">Finding lyrics…</p> : lyricsError ? <p className="mu-note">{lyricsError}</p> : lyrics?.available ? <pre>{lyrics.syncedLyrics || lyrics.plainLyrics}</pre> : <p className="mu-note">Lyrics aren't available for this song yet.</p>}</section>}
    {error && <p className="mu-error" role="alert">{error}</p>}
    <audio ref={player} onEnded={() => setPlaying('')} />
  </div>
}
