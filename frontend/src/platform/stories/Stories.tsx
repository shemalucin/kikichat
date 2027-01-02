import { RichText } from '../../emoji/RichText'
import { useCallback, useEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react'
import { Camera, ChevronLeft, ChevronRight, MapPin, Music2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { avatarOf, onChange, type Profile } from '../data'
import { suspendPostAudioAutoplay } from '../postAudioAutoplay'
import { StoryStudio } from './StoryStudio'
import { StoryViewer } from './StoryViewer'
import { resolveDriveMediaUrl } from '../driveMedia'
import { storyMediaFallbackMessage, visibleStoryStickers, type StoryMediaStatus } from './presentation'
import { VerifiedName } from '../VerifiedBadge'
import './stories.css'

export type Sticker = { id: string; type: 'text' | 'music' | 'poll' | 'qa' | 'mood' | 'location' | 'countdown'; x: number; y: number; text: string; a?: string; b?: string; color?: string; font?: string; date?: string }
export type Music = { id: string; title: string; artist: string; art: string | null; url: string; start: number }
export type Story = { id: string; user_id: string; media_type: 'image' | 'video' | 'voice' | 'text'; media_url: string | null; caption: string; background_style: string; music_data: Music | null; sticker_data: Sticker[] | null; created_at: string; author: Profile }
export type Group = { author: Profile; stories: Story[]; seen: boolean }
export const mediaUrl = (path: string) => /^https?:\/\//i.test(path) ? path : supabase.storage.from('stories-media').getPublicUrl(path).data.publicUrl
/** Resolve and decode the first story before showing the full-screen viewer. */
export async function preloadStoryMedia(story: Story): Promise<string> {
  const path = story.media_url
  if (!path || (story.media_type !== 'image' && story.media_type !== 'video')) return ''
  const privateMedia = path.startsWith('storage://stories-media-private/') || path.includes('/api/drive/google/media/')
  const src = privateMedia ? await resolveDriveMediaUrl(path) : mediaUrl(path)
  if (!src) return ''

  if (story.media_type === 'image') {
    const image = new Image()
    image.decoding = 'async'
    image.src = src
    try {
      if (typeof image.decode === 'function') await image.decode()
      else if (!image.complete) await new Promise<void>((resolve) => {
        image.addEventListener('load', () => resolve(), { once: true })
        image.addEventListener('error', () => resolve(), { once: true })
      })
    } catch {
      // The viewer's normal image error state handles an unavailable asset.
    }
    return src
  }

  const video = document.createElement('video')
  video.preload = 'auto'
  video.muted = true
  video.playsInline = true
  await new Promise<void>((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      video.removeEventListener('loadeddata', finish)
      video.removeEventListener('error', finish)
      resolve()
    }
    const timeout = window.setTimeout(finish, 12000)
    video.addEventListener('loadeddata', finish, { once: true })
    video.addEventListener('error', finish, { once: true })
    video.src = src
    video.load()
    if (video.readyState >= 2) finish()
  })
  return src
}

/** Resolve public and private story media without silently leaving a gradient in its place. */
export function useStoryMediaUrl(path: string | null | undefined, preloadedSrc?: string) {
  const privateMedia = Boolean(path && (
    path.startsWith('storage://stories-media-private/') ||
    path.includes('/api/drive/google/media/')
  ))
  const direct = !path || privateMedia ? '' : mediaUrl(path)
  const immediate = preloadedSrc || direct
  const [state, setState] = useState<{ path: string; src: string; status: StoryMediaStatus }>(() => ({
    path: path ?? '',
    src: immediate,
    status: !path ? 'empty' : immediate ? 'ready' : 'loading',
  }))
  useEffect(() => {
    if (!path) {
      setState({ path: '', src: '', status: 'empty' })
      return
    }
    // The first story is preloaded before the viewer mounts; reuse its decoded URL.
    if (preloadedSrc) {
      setState({ path, src: preloadedSrc, status: 'ready' })
      return
    }
    // Public Supabase story URLs are deterministic and can render immediately.
    if (!privateMedia) {
      setState({ path, src: mediaUrl(path), status: 'ready' })
      return
    }
    let active = true
    setState({ path, src: '', status: 'loading' })
    void resolveDriveMediaUrl(path)
      .then((src) => { if (active) setState({ path, src, status: 'ready' }) })
      .catch(() => { if (active) setState({ path, src: '', status: 'error' }) })
    return () => { active = false }
  }, [path, preloadedSrc, privateMedia])
  return state.path === (path ?? '') ? state : {
    path: path ?? '', src: immediate, status: !path ? 'empty' as const : immediate ? 'ready' as const : 'loading' as const,
  }
}
export const Bars = () => <span className="ks-bars" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ animationDelay: `${i * -0.13}s` }} />)}</span>

function left(date?: string) {
  const s = Math.max(0, Math.floor((new Date(date ?? 0).getTime() - Date.now()) / 1000))
  return `${Math.floor(s / 86400)}d ${Math.floor(s / 3600) % 24}h ${Math.floor(s / 60) % 60}m ${s % 60}s`
}

function StoryPreviewMedia({ path, type }: { path: string; type: 'image' | 'video' }) {
  const media = useStoryMediaUrl(path)
  const [failed, setFailed] = useState(false)
  useEffect(() => { setFailed(false) }, [media.src])
  const fallback = storyMediaFallbackMessage(media.status, failed)
  if (fallback) return <span className="ks-media ks-media-state" role="status">{fallback}</span>
  return type === 'image'
    ? <img className="ks-media" src={media.src} alt="" loading="lazy" onError={() => setFailed(true)} />
    : <video className="ks-media" src={media.src + '#t=0.1'} preload="metadata" muted playsInline onError={() => setFailed(true)} />
}

/** The 9:16 card, shared by the studio preview and the viewer. */
export function Canvas({ style, kind, src, music, stickers, onMove, onTap, extra, mediaStatus }: {
  style: string; kind: Story['media_type']; src?: string; music: Music | null; stickers: Sticker[]
  onMove?: (id: string, x: number, y: number) => void; onTap?: (id: string) => void; extra?: (s: Sticker) => ReactNode
  mediaStatus?: StoryMediaStatus
}) {
  const [frame, filter = 'original', gradient = 'ember'] = style.split('|')
  const moved = useRef(false)
  const [, tick] = useState(0)
  const [mediaFailed, setMediaFailed] = useState(false)
  useEffect(() => { setMediaFailed(false) }, [src])
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(t) }, [])
  const mediaKind = kind === 'image' || kind === 'video'
  const mediaFallback = storyMediaFallbackMessage(mediaStatus ?? (src ? 'ready' : 'empty'), mediaFailed)
  const drag = (e: PointerEvent<HTMLDivElement>, id: string) => {
    if (!onMove || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const box = e.currentTarget.parentElement!.getBoundingClientRect()
    const clamp = (v: number) => Math.round(Math.max(5, Math.min(95, v)) * 10) / 10
    moved.current = true
    onMove(id, clamp((e.clientX - box.left) / box.width * 100), clamp((e.clientY - box.top) / box.height * 100))
  }
  return (
    <div className={`ks-canvas frame-${frame} bg-${gradient} ${mediaKind ? 'ks-media-canvas' : ''}`}>
      {src && kind === 'image' && <img className={`ks-media f-${filter}`} src={src} alt="" draggable={false} onError={() => setMediaFailed(true)} />}
      {src && kind === 'video' && <video className={`ks-media f-${filter}`} src={src} autoPlay playsInline muted={Boolean(onMove)} loop={Boolean(onMove)} onError={() => setMediaFailed(true)} />}
      {mediaKind && mediaFallback && <span className="ks-media-state" role="status">{mediaFallback}</span>}
      {visibleStoryStickers(stickers).map((s) => (
        <div key={s.id} className={`ks-sticker ks-${s.type} ${s.color ?? ''} ${s.font ?? ''} ${onMove ? 'drag' : ''}`} style={{ left: `${s.x}%`, top: `${s.y}%` }}
          onPointerDown={(e) => { if (onMove) { moved.current = false; e.currentTarget.setPointerCapture(e.pointerId) } }}
          onPointerMove={(e) => drag(e, s.id)} onPointerUp={() => { if (!moved.current) onTap?.(s.id) }}>
          {s.type === 'music' ? music && <>{music.art ? <img src={music.art} alt="" /> : <Music2 />}<span><b>{music.title}</b><small>{music.artist}</small><Bars /></span></>
            : s.type === 'location' ? <><MapPin size={14} /> <RichText text={s.text}/></>
            : s.type === 'countdown' ? <><small><RichText text={s.text}/></small><b>{left(s.date)}</b></>
            : <><b><RichText text={s.text}/></b>{extra ? extra(s) : s.type === 'poll' ? <span className="ks-opts"><i>{s.a}</i><i>{s.b}</i></span> : s.type === 'qa' ? <small>Type a response…</small> : null}</>}
        </div>
      ))}
    </div>
  )
}

export function StoriesBar({ me }: { me: string }) {
  const [groups, setGroups] = useState<Group[]>([])
  const [error, setError] = useState(false)
  const [studio, setStudio] = useState(false)
  const [viewing, setViewing] = useState<{ groups: Group[]; at: number; preparedMedia?: { storyId: string; src: string } } | null>(null)
  const [openingStory, setOpeningStory] = useState(false)
  const [all, setAll] = useState(false)
  const row = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const [s, v] = await Promise.all([
      supabase.from('stories').select('*, author:profiles!stories_user_id_fkey(*)').gt('expires_at', new Date().toISOString()).order('created_at'),
      supabase.from('story_views').select('story_id').eq('viewer_id', me),
    ])
    setError(Boolean(s.error || v.error))
    if (s.error || v.error) return
    const seen = new Set(v.data.map((x) => x.story_id))
    const map = new Map<string, Group>()
    for (const story of s.data as unknown as Story[]) {
      const g = map.get(story.user_id) ?? { author: story.author, stories: [], seen: true }
      g.stories.push(story)
      if (story.user_id !== me && !seen.has(story.id)) g.seen = false
      map.set(story.user_id, g)
    }
    setGroups([...map.values()].sort((a, b) => Number(b.author.id === me) - Number(a.author.id === me) || Number(a.seen) - Number(b.seen)))
  }, [me])

  useEffect(() => {
    void load()
    const channel = supabase.channel(`stories-${crypto.randomUUID()}`).on('postgres_changes', { event: '*', schema: 'public', table: 'stories' }, () => void load()).subscribe()
    const timer = window.setInterval(() => void load(), 60000)
    const off = onChange(() => void load())
    return () => { off(); window.clearInterval(timer); void supabase.removeChannel(channel) }
  }, [load])
  useEffect(() => { suspendPostAudioAutoplay(studio || Boolean(viewing)); return () => suspendPostAudioAutoplay(false) }, [studio, viewing])

  const slide = (d: number) => row.current?.scrollBy({ left: d * 280, behavior: 'smooth' })
  const openStories = async (at: number) => {
    if (openingStory) return
    const firstStory = groups[at]?.stories[0]
    if (!firstStory) return
    setOpeningStory(true)
    try {
      const src = await preloadStoryMedia(firstStory)
      setViewing({ groups, at, preparedMedia: src ? { storyId: firstStory.id, src } : undefined })
    } catch {
      // Still open the viewer so its normal unavailable-media state can be shown.
      setViewing({ groups, at })
    } finally {
      setOpeningStory(false)
    }
  }
  return (
    <section className="ks ks-bar">
      <header><strong>Stories <i /></strong><button onClick={() => setAll(!all)}>{all ? 'Show less' : 'See all'}</button></header>
      <div className="ks-wrap">
        <button className="ks-arrow prev" aria-label="Scroll left" onClick={() => slide(-1)}><ChevronLeft /></button>
        <div className={`ks-row ${all ? 'all' : ''}`} ref={row}>
          <button className="ks-card add" onClick={() => setStudio(true)}><span><Camera size={22} /></span>Add Story</button>
          {groups.map((g, at) => {
            const s = g.stories[g.stories.length - 1]
            return (
              <button key={g.author.id} className={`ks-card ${g.seen ? '' : 'unseen'} bg-${s.background_style.split('|')[2] ?? 'ember'}`} disabled={openingStory} aria-busy={openingStory} onClick={() => void openStories(at)}>
                {s.media_url && s.media_type === 'image' && <StoryPreviewMedia path={s.media_url} type="image" />}
                {s.media_url && s.media_type === 'video' && <StoryPreviewMedia path={s.media_url} type="video" />}
                <img className="ks-avatar" src={avatarOf(g.author)} alt="" />
                <span className="ks-foot">
                  {s.sticker_data?.some((x) => x.type === 'poll' || x.type === 'qa') && <em>⚡ {s.sticker_data.some((x) => x.type === 'poll') ? 'Poll' : 'Vibe'}</em>}
                  <b><VerifiedName userId={g.author.id}>@{g.author.username}</VerifiedName></b>
                </span>
              </button>
            )
          })}
        </div>
        <button className="ks-arrow next" aria-label="Scroll right" onClick={() => slide(1)}><ChevronRight /></button>
      </div>
      {error && <small role="alert">Stories could not load.</small>}
      {studio && <StoryStudio me={me} onClose={() => setStudio(false)} onShared={() => { setStudio(false); void load() }} />}
      {viewing && <StoryViewer me={me} groups={viewing.groups} start={viewing.at} preparedMedia={viewing.preparedMedia} onClose={() => { setViewing(null); void load() }} />}
    </section>
  )
}
