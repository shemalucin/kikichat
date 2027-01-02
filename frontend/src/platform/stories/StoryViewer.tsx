import { RichText } from '../../emoji/RichText'
import { EmojiField } from '../../emoji/EmojiField'
import { StoryComments, type Comment } from './StoryComments'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Heart, Lock, MessageCircle, MoreHorizontal, SendHorizontal, Volume2, VolumeX, X } from 'lucide-react'
import { useToast } from '../../components/toast-context'
import { supabase } from '../../lib/supabase'
import { uploadDriveMedia, deleteDriveMedia, resolveDriveMediaUrl } from '../driveMedia'
import { submitContentReport } from '../../lib/api'
import { freshAudioUrl } from '../../music/catalog'
import { avatarOf, nameOf, timeAgo, type Profile } from '../data'
import { Canvas, preloadStoryMedia, useStoryMediaUrl, type Group, type Story } from './Stories'
import { VerifiedName } from '../VerifiedBadge'

type Act = { user_id: string; interaction_type: string; response_value: string }
type Seen = { viewed_at: string; viewer: Profile }

export function StoryViewer({ me, groups, start, preparedMedia, onClose }: { me: string; groups: Group[]; start: number; preparedMedia?: { storyId: string; src: string }; onClose: () => void }) {
  const [at, setAt] = useState({ g: start, i: 0 })
  const toast = useToast()
  const navigating = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const [ready, setReady] = useState(false)
  const mediaReady = useCallback(() => setReady(true), [])
  const [prepared, setPrepared] = useState(preparedMedia)
  const move = useCallback(async (target: { g: number; i: number }) => {
    if (navigating.current) return
    navigating.current = true
    try {
      const targetStory = groups[target.g].stories[target.i]
      const src = await preloadStoryMedia(targetStory)
      if (!mounted.current) return
      setPrepared(src ? { storyId: targetStory.id, src } : undefined)
      setReady(false)
      setAt(target)
    } catch (error) {
      if (mounted.current) toast('error', error instanceof Error ? error.message : 'Story media unavailable.')
    } finally { navigating.current = false }
  }, [groups, toast])
  const [muted, setMuted] = useState(false)
  const group = groups[at.g]
  const story = group.stories[at.i]
  const next = useCallback(() => {
    if (at.i + 1 < groups[at.g].stories.length) void move({ g: at.g, i: at.i + 1 })
    else if (at.g + 1 < groups.length) void move({ g: at.g + 1, i: 0 })
    else onClose()
  }, [at, groups, onClose, move])
  const prev = () => { if (at.i > 0) void move({ g: at.g, i: at.i - 1 }); else if (at.g > 0) void move({ g: at.g - 1, i: 0 }) }
  return createPortal(
    <div className="ks ks-modal" style={{ visibility: ready ? 'visible' : 'hidden' }} role="dialog" aria-modal="true" aria-label="Story">
      <One key={story.id} me={me} story={story} onMediaReady={mediaReady} preparedSrc={prepared?.storyId === story.id ? prepared.src : undefined} count={group.stories.length} index={at.i} muted={muted} setMuted={setMuted} next={next} prev={prev} close={onClose} />
    </div>, document.body)
}

function One({ me, story, preparedSrc, onMediaReady, count, index, muted, setMuted, next, prev, close }: { me: string; story: Story; preparedSrc?: string; onMediaReady: () => void; count: number; index: number; muted: boolean; setMuted: (v: boolean) => void; next: () => void; prev: () => void; close: () => void }) {
  const storyMedia = useStoryMediaUrl(story.media_url, preparedSrc)
  const storyMediaUrl = storyMedia.src
  const toast = useToast()
  const mine = story.user_id === me
  const duration = story.media_type === 'video' || story.media_type === 'voice' || story.music_data ? 15000 : 6000
  const [elapsed, setElapsed] = useState(0)
  const [held, setHeld] = useState(false)
  const [menu, setMenu] = useState(false)
  const [typing, setTyping] = useState(false)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [reply, setReply] = useState('')
  const [answer, setAnswer] = useState('')
  const [poll, setPoll] = useState<Record<string, number> | null>(null)
  const [seen, setSeen] = useState<Seen[]>([])
  const [acts, setActs] = useState<Act[]>([])
  const [song, setSong] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const down = useRef(0)
  const [likes, setLikes] = useState<string[]>([])
  const [comments, setComments] = useState<Comment[] | null>(null)
  const [sheet, setSheet] = useState(false)
  const [failed, setFailed] = useState(false)
  const posting = useRef(false)
  const [secret, setSecret] = useState(false)
  const loadComments = useCallback(async () => {
    const { data, error } = await supabase.from('story_comments').select('*, author:profiles!story_comments_user_id_fkey(*)').eq('story_id', story.id).order('created_at')
    setFailed(Boolean(error))
    if (!error) setComments((data ?? []) as unknown as Comment[])
  }, [story.id])
  useEffect(() => {
    void loadComments()
    void supabase.from('story_likes').select('user_id').eq('story_id', story.id).then(({ data }) => setLikes(data?.map((l) => l.user_id) ?? []))
  }, [story.id, loadComments])
  const [clip, setClip] = useState(duration)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (sheet) { if (e.key === 'Escape') setSheet(false) }
      else if (e.key === 'Escape') close()
      else if ((e.target as Element).tagName === 'INPUT') return
      else if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const [mediaReady, setMediaReady] = useState(story.media_type !== 'image' && story.media_type !== 'video')
  const markMediaReady = useCallback(() => { setMediaReady(true); onMediaReady() }, [onMediaReady])
  const paused = !mediaReady || held || menu || typing || emojiOpen || drawer || sheet

  const loadPoll = useCallback(async () => {
    const { data } = await supabase.rpc('story_poll', { story: story.id })
    if (data) setPoll(Object.fromEntries((data as { choice: string; votes: number }[]).map((r) => [r.choice, Number(r.votes)])))
  }, [story.id])
  useEffect(() => {
    if (!mine) void supabase.from('story_views').upsert({ story_id: story.id, viewer_id: me }, { onConflict: 'story_id,viewer_id', ignoreDuplicates: true }).then()
    void supabase.from('story_interactions').select('user_id,interaction_type,response_value').eq('story_id', story.id).then(({ data }) => {
      setActs(data ?? [])
      if (mine || data?.some((a) => a.user_id === me && a.interaction_type === 'poll_vote')) void loadPoll()
    })
    if (mine) void supabase.from('story_views').select('viewed_at, viewer:profiles!story_views_viewer_id_fkey(*)').eq('story_id', story.id).then(({ data }) => setSeen((data ?? []) as unknown as Seen[]))
  }, [story.id, me, mine, loadPoll])
  useEffect(() => {
    const m = story.music_data
    const c = new AbortController()
    if (m) void freshAudioUrl(m.id, m.url, c.signal).then((url) => { if (!c.signal.aborted) setSong(url) })
    return () => c.abort()
  }, [story.music_data])
  useEffect(() => {
    root.current?.querySelectorAll<HTMLMediaElement>('audio,video').forEach((el) => {
      el.muted = muted || (el.tagName === 'VIDEO' && Boolean(story.music_data))
      if (paused) el.pause()
      else el.play().catch((e: Error) => { if (e.name === 'NotAllowedError') setMuted(true) })
    })
  }, [paused, muted, song, setMuted, story.music_data])
  useEffect(() => {
    if (paused) return
    const t = window.setInterval(() => { if (!document.hidden) setElapsed((v) => v + 100) }, 100)
    return () => window.clearInterval(t)
  }, [paused])
  useEffect(() => { if (elapsed >= clip) next() }, [elapsed, clip, next])

  const act = async (type: string, value: string) => {
    const { error } = await supabase.from('story_interactions').insert({ story_id: story.id, user_id: me, interaction_type: type, response_value: value })
    if (error) return toast('error', 'Could not send your response.')
    setActs((all) => [...all, { user_id: me, interaction_type: type, response_value: value }])
    if (type === 'poll_vote') void loadPoll()
    else toast('success', 'Sent.')
  }
  const message = async () => {
    const text = reply.trim()
    if (!text) return
    setReply('')
    try {
      const find = () => supabase.from('conversations').select('id').or(`and(user1_id.eq.${me},user2_id.eq.${story.user_id}),and(user1_id.eq.${story.user_id},user2_id.eq.${me})`).maybeSingle()
      let { data } = await find()
      if (!data) { await supabase.from('conversations').insert({ user1_id: me, user2_id: story.user_id }); data = (await find()).data }
      if (!data) throw new Error('closed')
      const row: Record<string, unknown> = { conversation_id: data.id, sender_id: me, content: `Replied to your story: ${text}`.slice(0, 4000) }
      if (story.media_url && (story.media_type === 'image' || story.media_type === 'video')) {
        // Copy the story into the chat, so the thumbnail outlives the 24 hours.
        const source = storyMediaUrl || await resolveDriveMediaUrl(story.media_url)
        const blob = await (await fetch(source)).blob()
        const url = await uploadDriveMedia(blob, `${crypto.randomUUID()}.${blob.type.split('/')[1] || 'bin'}`, 'private')
        Object.assign(row, { media_url: url, storage_url: url, message_type: story.media_type, mime_type: blob.type })
      }
      const { error } = await supabase.from('messages').insert(row)
      if (error) throw error
      toast('success', 'Reply sent.')
    } catch { setReply(text); toast('error', 'Could not send your reply.') }
  }
  const remove = async () => {
    const { error } = await supabase.from('stories').delete().eq('id', story.id)
    if (error) return toast('error', 'Could not delete the story.')
    if (story.media_url) {
      const privatePrefix = 'storage://stories-media-private/'
      if (story.media_url.startsWith(privatePrefix)) {
        await supabase.storage.from('stories-media-private').remove([story.media_url.slice(privatePrefix.length)])
      } else if (story.media_url.includes('/api/drive/google/media/')) {
        await deleteDriveMedia(story.media_url)
      } else {
        const markers = ['/object/public/stories-media/', '/object/sign/stories-media/', '/object/authenticated/stories-media/']
        let storagePath = story.media_url
        for (const marker of markers) {
          const at = story.media_url.indexOf(marker)
          if (at >= 0) { storagePath = decodeURIComponent(story.media_url.slice(at + marker.length).split('?')[0]!); break }
        }
        if (storagePath && !storagePath.startsWith('http://') && !storagePath.startsWith('https://')) {
          await supabase.storage.from('stories-media').remove([storagePath])
        }
      }
    }
    close()
  }
  const report = async () => {
    setMenu(false)
    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session?.access_token) throw new Error('Your session has ended. Sign in again.')
      await submitContentReport(data.session.access_token, {
        targetType: 'story', targetId: story.id, reason: 'other', details: 'Reported from the story viewer.',
      })
      toast('success', 'Story report submitted for review.')
    } catch (error) {
      toast('error', error instanceof Error ? error.message : 'Could not report this story.')
    }
  }
  const liked = likes.includes(me)
  const like = async () => {
    const before = likes
    setLikes(liked ? likes.filter((id) => id !== me) : [...likes, me])
    const { error } = liked ? await supabase.from('story_likes').delete().match({ story_id: story.id, user_id: me }) : await supabase.from('story_likes').insert({ story_id: story.id, user_id: me })
    if (error) { setLikes(before); toast('error', 'Could not save your like.') }
  }
  const post = async (body: string) => {
    if (posting.current) return false
    posting.current = true
    const { error } = await supabase.from('story_comments').insert({ story_id: story.id, user_id: me, body })
    posting.current = false
    if (error) toast('error', 'Could not post your comment.'); else await loadComments()
    return !error
  }
  const send = async () => {
    const body = reply.trim()
    if (!body) return
    if (secret && !mine) return message()
    if (await post(body)) { setReply(''); setSheet(true) }
  }
  const hasSound = story.media_type === 'video' || Boolean(story.music_data) || (story.media_type === 'voice' && Boolean(story.media_url))
  const voted = acts.some((a) => a.user_id === me && a.interaction_type === 'poll_vote')
  const total = (poll?.a ?? 0) + (poll?.b ?? 0)

  return (
    <div className="ks-viewer" ref={root} onLoadedMetadataCapture={(e) => {
      const el = e.target as HTMLMediaElement
      const main = el.tagName === 'VIDEO' || story.media_type === 'voice'
      if (main && !story.music_data && Number.isFinite(el.duration)) setClip(Math.min(15000, el.duration * 1000))
    }}>
      <div className="ks-progress">{Array.from({ length: count }, (_, i) => <i key={i}><b style={{ width: `${i < index ? 100 : i > index ? 0 : Math.min(100, elapsed / clip * 100)}%` }} /></i>)}</div>
      <header><img src={avatarOf(story.author)} alt="" /><span><b><VerifiedName userId={story.author.id}>@{story.author.username}</VerifiedName></b><small>{timeAgo(story.created_at)}</small></span>
        {hasSound && <button aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => setMuted(!muted)}>{muted ? <VolumeX /> : <Volume2 />}</button>}
        <button aria-label="More" onClick={() => setMenu(!menu)}><MoreHorizontal /></button>
        <button aria-label="Close" onClick={close}><X /></button></header>
      {menu && <div className="ks-menu"><button onClick={() => void (mine ? remove() : report())}>{mine ? 'Delete Story' : 'Report'}</button></div>}
      <div className="ks-tap" onContextMenu={(e) => e.preventDefault()}
        onPointerDown={() => { down.current = Date.now(); setHeld(true) }} onPointerCancel={() => setHeld(false)} onPointerLeave={() => setHeld(false)}
        onPointerUp={(e) => {
          setHeld(false)
          if (Date.now() - down.current > 250 || (e.target as Element).closest('.ks-sticker')) return
          const box = e.currentTarget.getBoundingClientRect()
          if (e.clientX - box.left < box.width * 0.3) prev(); else next()
        }}>
        <Canvas style={story.background_style} kind={story.media_type} music={story.music_data} stickers={story.sticker_data ?? []}
          src={story.media_url && story.media_type !== 'voice' ? storyMediaUrl : ''} mediaStatus={storyMedia.status} onMediaReady={markMediaReady}
          extra={(s) => s.type === 'poll' ? <span className="ks-opts">{(['a', 'b'] as const).map((k) => <button key={k} disabled={mine || voted} onClick={() => void act('poll_vote', k)}>{s[k]}{poll && ` ${total ? Math.round((poll[k] ?? 0) / total * 100) : 0}%`}</button>)}</span>
            : s.type === 'qa' && !mine ? <span className="ks-opts"><EmojiField grow onOpenChange={setEmojiOpen}><input aria-label="Your answer" maxLength={500} value={answer} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(e) => setAnswer(e.target.value)} /></EmojiField><button onPointerDown={(e) => e.preventDefault()} onClick={() => { if (answer.trim()) { void act('qa_reply', answer.trim()); setAnswer('') } }}>Send</button></span>
            : s.type === 'mood' && !mine ? <button onClick={() => void act('reaction', s.text)}>React</button> : null} />
      </div>
      {story.caption&&<p className="ks-story-caption"><RichText text={story.caption}/></p>}
      {story.media_url && story.media_type === 'voice' && <audio src={storyMediaUrl} autoPlay />}
      {story.music_data && song && <audio src={song} autoPlay loop onLoadedMetadata={(e) => { e.currentTarget.currentTime = story.music_data!.start }} />}
      {mine && <button className="ks-seen" onClick={() => setDrawer(true)}>Seen by {seen.length} · {likes.length} likes</button>}
      <form className="ks-actions" onSubmit={(e) => { e.preventDefault(); void send() }}>
        <div className="ks-pill">
          {!mine && <button type="button" aria-label="Send as private message" aria-pressed={secret} onClick={() => setSecret(!secret)}><Lock size={17} /></button>}
          <EmojiField grow onOpenChange={setEmojiOpen}><input aria-label="Comment or reply" placeholder={secret ? 'Private message...' : 'Write a comment or reply...'} maxLength={500} value={reply} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(e) => setReply(e.target.value)} /></EmojiField>
          <button aria-label="Send" onPointerDown={(e) => e.preventDefault()}><SendHorizontal size={19} /></button>
        </div>
        <button type="button" className={`ks-like ${liked ? 'on' : ''}`} aria-label="Like" aria-pressed={liked} onClick={() => void like()}><Heart size={25} fill={liked ? 'currentColor' : 'none'} /></button>
        <button type="button" aria-label="Comments" onClick={() => setSheet(true)}><MessageCircle size={25} />{comments?.length ?? 0}</button>
      </form>
      {sheet && <StoryComments me={me} mine={mine} comments={comments} failed={failed} reload={loadComments} post={post} close={() => setSheet(false)} />}
      {drawer && <div className="ks-drawer"><button onClick={() => setDrawer(false)}>Close viewers</button>
        {!seen.length && <p>No views yet.</p>}
        {seen.map((v) => <div key={v.viewer.id}><img src={avatarOf(v.viewer)} alt="" /><span><b><VerifiedName userId={v.viewer.id}>{nameOf(v.viewer)}</VerifiedName></b><small>{timeAgo(v.viewed_at)}{likes.includes(v.viewer.id) && ' · ❤️ Liked'}</small>
          {acts.filter((a) => a.user_id === v.viewer.id).map((a, i) => <em key={i}>{a.interaction_type === 'poll_vote' ? `Voted ${story.sticker_data?.find((s) => s.type === 'poll')?.[a.response_value as 'a' | 'b'] ?? a.response_value}` : a.response_value}</em>)}</span></div>)}
      </div>}
    </div>
  )
}
