import { RichText } from '../emoji/RichText'
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  ChevronDown,
  ChevronUp,
  CloudOff,
  Copy,
  ExternalLink,
  Flag,
  Hand,
  Heart,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Play,
  RotateCw,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useToast } from '../components/toast-context'
import { submitContentReport } from '../lib/api'
import { supabase } from '../lib/supabase'
import { suspendAutoplay } from './AutoplayVideo'
import { PremiumBadge } from './PremiumBadge'
import { ReelComments } from './ReelComments'
import { saveItem, unsaveItem } from './SavedCollections'
import { avatarOf, mediaOf, nameOf, notifyChange, POST_FIELDS, recordView, timeAgo, type Post } from './data'
import { postUrl } from './PostCard'
import { suspendPostAudioAutoplay } from './postAudioAutoplay'
import type { useReels } from './reels'
import { href } from './route'
import { FollowButton } from './ui'
import './reels.css'

type Reels = ReturnType<typeof useReels>
type ReportReason = 'spam' | 'harassment' | 'hate' | 'nudity' | 'violence' | 'scam' | 'impersonation' | 'other'

const short = (value: number) =>
  value >= 1000 ? new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value) : value.toLocaleString('en')

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Full-screen Reels: one vertical video at a time, snapping as you scroll.
 * The visible Reel autoplays muted, pauses the moment it leaves the screen, and every
 * action (like, comment, share, save, follow, report) is wired to the real backend.
 */
export function ReelViewer({ reels, start, me, close, showScrollGuide = false }: { reels: Reels; start: string; me: string; close: () => void; showScrollGuide?: boolean }) {
  const { posts, more, state, load, update } = reels
  const [order, setOrder] = useState(() => posts.map((p) => p.id))
  const [active, setActive] = useState(start)
  const [muted, setMuted] = useState(true)
  const [sheet, setSheet] = useState(false)
  const [guideStatus, setGuideStatus] = useState<'checking' | 'new' | 'seen'>('checking')
  const [guideVisible, setGuideVisible] = useState(false)
  const guidePlaybackPending = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const videos = useRef(new Map<string, HTMLVideoElement>())
  const mutedRef = useRef(true)
  mutedRef.current = muted

  const registerVideo = useCallback((id: string, element: HTMLVideoElement | null) => {
    if (element) videos.current.set(id, element)
    else videos.current.delete(id)
  }, [])

  useEffect(() => {
    if (!showScrollGuide) { setGuideStatus('seen'); return }
    let live = true
    void supabase.auth.getUser().then(({ data, error }) => {
      if (!live) return
      const user = data.user
      let localSeen = false
      try { localSeen = localStorage.getItem(`kikichat.spotlight-guide.${me}`) === 'seen' } catch { /* storage may be disabled */ }
      const seen = localSeen || (!error && user?.id === me && user.user_metadata?.spotlight_scroll_guide_seen === true)
      setGuideStatus(seen ? 'seen' : 'new')
      if (!seen && guidePlaybackPending.current) setGuideVisible(true)
    }).catch(() => {
      if (!live) return
      let seen = false
      try { seen = localStorage.getItem(`kikichat.spotlight-guide.${me}`) === 'seen' } catch { /* storage may be disabled */ }
      setGuideStatus(seen ? 'seen' : 'new')
      if (!seen && guidePlaybackPending.current) setGuideVisible(true)
    })
    return () => { live = false }
  }, [me, showScrollGuide])

  const playbackStarted = () => {
    if (!showScrollGuide) return
    guidePlaybackPending.current = true
    if (guideStatus === 'new') setGuideVisible(true)
  }

  const dismissScrollGuide = () => {
    setGuideVisible(false)
    setGuideStatus('seen')
    try { localStorage.setItem(`kikichat.spotlight-guide.${me}`, 'seen') } catch { /* auth metadata remains the primary store */ }
    void (async () => {
      const { data, error } = await supabase.auth.getUser()
      if (error || data.user?.id !== me) return
      const metadata = data.user.user_metadata ?? {}
      await supabase.auth.updateUser({ data: { ...metadata, spotlight_scroll_guide_seen: true } })
    })()
  }

  // Keep the order stable while watching: new arrivals join at the end.
  const added = posts.filter((p) => !order.includes(p.id))
  if (added.length) setOrder([...order, ...added.map((p) => p.id)])
  const list = order.flatMap((id) => posts.find((p) => p.id === id) ?? [])
  const index = list.findIndex((p) => p.id === active)

  const go = (step: number) => {
    const next = box.current?.children[index + step]
    next?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth' })
  }

  useEffect(() => {
    box.current?.querySelector(`[data-id="${start}"]`)?.scrollIntoView()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    suspendAutoplay(true)
    suspendPostAudioAutoplay(true)
    return () => { document.body.style.overflow = overflow; suspendAutoplay(false); suspendPostAudioAutoplay(false) }
  }, [start])

  // Whichever slide fills most of the screen becomes the active Reel.
  useEffect(() => {
    const scroller = box.current
    if (!scroller || typeof IntersectionObserver === 'undefined') return
    const watcher = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.6) setActive((entry.target as HTMLElement).dataset.id!)
      }
    }, { root: scroller, threshold: 0.6 })
    for (const child of scroller.children) watcher.observe(child)
    return () => watcher.disconnect()
  }, [order.length])

  useEffect(() => { if (more && state === 'ready' && index >= list.length - 3) void load() }, [index, list.length, more, state, load])

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (guideVisible) dismissScrollGuide()
        else if (sheet) setSheet(false)
        else close()
        return
      }
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (guideVisible) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') event.preventDefault()
        return
      }
      if (event.key === 'ArrowDown') { event.preventDefault(); go(1) }
      if (event.key === 'ArrowUp') { event.preventDefault(); go(-1) }
      if (event.key === 'm' || event.key === 'M') setMuted((value) => !value)
      if (event.key === ' ' && !sheet && !target?.closest('button, a')) {
        event.preventDefault()
        const video = videos.current.get(active)
        if (!video) return
        if (video.paused) void video.play().catch(() => undefined)
        else video.pause()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  return createPortal(
    <div className={`rx${sheet ? ' chat' : ''}`} role="dialog" aria-modal="true" aria-label="Reels"
      onClick={(event) => { if ((event.target as Element).closest('a')) close() }}>
      <div className="rx-scroll" ref={box}>
        {list.map((post, i) => (
          <Slide
            key={post.id}
            post={post}
            me={me}
            active={post.id === active}
            near={Math.abs(i - index) <= 1}
            ahead={i === index + 1}
            muted={muted}
            onMutedChange={setMuted}
            registerVideo={registerVideo}
            chat={sheet}
            next={() => go(1)}
            comment={() => setSheet(true)}
            update={update}
            onPlaybackStarted={playbackStarted}
          />
        ))}
      </div>

      {guideVisible && showScrollGuide && (
        <div className="rv-tutorial-layer" role="presentation" onClick={(event) => event.stopPropagation()}>
          <section className="rv-scroll-guide" role="dialog" aria-modal="true" aria-labelledby="rv-scroll-guide-title">
            <button type="button" className="rv-scroll-guide-close" aria-label="Dismiss guide" onClick={dismissScrollGuide}><X size={18} /></button>
            <span className="rv-scroll-guide-icon"><Hand size={27} /></span>
            <span className="rv-scroll-guide-kicker">QUICK SPOTLIGHT GUIDE</span>
            <h2 id="rv-scroll-guide-title">Keep discovering</h2>
            <p>Move vertically through videos to find your next favourite.</p>
            <div className="rv-scroll-guide-directions">
              <div><span className="rv-guide-arrow"><ArrowUp size={19} /></span><span><b>Swipe up</b><small>or scroll down for the next video</small></span></div>
              <div><span className="rv-guide-arrow"><ArrowDown size={19} /></span><span><b>Swipe down</b><small>or scroll up to go back</small></span></div>
            </div>
            <div className="rv-guide-hint"><span className="rv-guide-motion"><i /><i /><i /></span>One video at a time. Enjoy the scroll.</div>
            <button type="button" className="rv-guide-okay" onClick={dismissScrollGuide}>Got it <ChevronDown size={16} /></button>
          </section>
        </div>
      )}

      <button type="button" className="rx-close" aria-label="Close Reels" onClick={close}><X size={22} /></button>
      <nav className="rx-nav" aria-label="Reels navigation">
        <button type="button" aria-label="Previous Reel" disabled={index <= 0} onClick={() => go(-1)}><ChevronUp size={22} /></button>
        <button type="button" aria-label="Next Reel" disabled={index >= list.length - 1} onClick={() => go(1)}><ChevronDown size={22} /></button>
      </nav>
      {state === 'loading' && (
        <div className="rx-loading" role="status"><Loader2 size={15} aria-hidden="true" /> Loading more Reels…</div>
      )}
      {sheet && list[index] && <ReelComments key={active} post={list[index]} me={me} close={() => setSheet(false)} update={update} />}
    </div>, document.body)
}

type SlideProps = {
  post: Post
  me: string
  active: boolean
  near: boolean
  ahead: boolean
  muted: boolean
  onMutedChange: (muted: boolean) => void
  registerVideo: (id: string, element: HTMLVideoElement | null) => void
  chat: boolean
  next: () => void
  comment: () => void
  update: Reels['update']
  onPlaybackStarted: () => void
}

function Slide({ post, me, active, near, ahead, muted, onMutedChange, registerVideo, chat, next, comment, update, onPlaybackStarted }: SlideProps) {
  const toast = useToast()
  const media = mediaOf(post)
  const video = useRef<HTMLVideoElement>(null)
  const progressBar = useRef<HTMLElement>(null)
  const [playing, setPlaying] = useState(false)
  const [buffering, setBuffering] = useState(true)
  const [failed, setFailed] = useState(false)
  const [landscape, setLandscape] = useState(false)
  const [menu, setMenu] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveReady, setSaveReady] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState<ReportReason>('spam')
  const [reportDetails, setReportDetails] = useState('')
  const [reportBusy, setReportBusy] = useState(false)
  const playbackNotified = useRef(false)
  const viewCounted = useRef(false)
  const userPaused = useRef(false)
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  const liked = post.likes.some((like) => like.user_id === me)
  const comments = post.comments.length + post.replies.length
  const creator = post.profiles

  // Saved state follows the same saved_items source as the feed and profile.
  useEffect(() => {
    if (!active) return
    let live = true
    void supabase.from('saved_items').select('id').eq('user_id', me).eq('item_type', 'video').eq('item_id', post.id).maybeSingle()
      .then(({ data }) => { if (live) { setSaved(Boolean(data)); setSaveReady(true) } })
    return () => { live = false }
  }, [active, me, post.id])

  // Autoplay the Reel that is on screen; pause it the moment it leaves.
  useEffect(() => {
    const element = video.current
    if (media.kind !== 'video') {
      if (active && media.kind === 'embed') recordView(post.id, 'reel')
      return
    }
    if (!element) return
    if (!active) { element.pause(); return }
    userPaused.current = false
    element.loop = true
    element.muted = mutedRef.current
    const startPlayback = async () => {
      try { await element.play() }
      catch {
        // Some browsers block unmuted autoplay; fall back to muted playback.
        if (!element.muted) {
          element.muted = true
          onMutedChange(true)
          try { await element.play() } catch { /* waits for a tap on the play button */ }
        }
      }
    }
    void startPlayback()
  }, [active, near, media.kind, onMutedChange, post.id])

  // Keep the <video> volume in step with the viewer mute control.
  useEffect(() => {
    if (video.current) video.current.muted = muted
  }, [muted, near])

  // A source can fail before React's listener is attached (for example a cached error).
  useEffect(() => {
    if (active && video.current?.error) setFailed(true)
  }, [active, near])

  // Forget playback state when this Reel leaves the screen.
  useEffect(() => {
    if (active) return
    setPlaying(false)
    setBuffering(false)
    setFailed(false)
    setMenu(false)
    userPaused.current = false
  }, [active])

  // Expose the active video for the Space shortcut.
  useEffect(() => {
    if (!active) return
    registerVideo(post.id, video.current)
    return () => registerVideo(post.id, null)
  }, [active, near, registerVideo, post.id])

  // Thin playback progress line along the bottom of the video.
  useEffect(() => {
    if (!active || media.kind !== 'video' || !near) return
    let frame = 0
    const tick = () => {
      const element = video.current
      if (element && progressBar.current) {
        const duration = Number.isFinite(element.duration) ? element.duration : 0
        progressBar.current.style.transform = `scaleX(${duration ? Math.min(1, element.currentTime / duration) : 0})`
      }
      frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [active, near, media.kind])

  // Fresh likes and comment counts each time a Reel comes into view.
  useEffect(() => {
    if (!active) return
    const sync = () => void supabase.from('posts').select(POST_FIELDS).eq('id', post.id).maybeSingle().then(({ data }) => {
      if (data) update(post.id, (old) => ({ ...(data as unknown as Post), views: old.views }))
    })
    sync()
    const timer = window.setInterval(sync, 10000)
    return () => window.clearInterval(timer)
  }, [active, post.id, update])

  const togglePlayback = () => {
    const element = video.current
    if (!element || failed) return
    if (element.paused) { userPaused.current = false; void element.play().catch(() => undefined) }
    else { userPaused.current = true; element.pause() }
  }

  const retry = () => {
    const element = video.current
    if (!element) return
    setFailed(false)
    setBuffering(true)
    userPaused.current = false
    element.load()
    element.muted = mutedRef.current
    void element.play().catch(() => setBuffering(false))
  }

  const like = async () => {
    const flip = (on: boolean) => update(post.id, (p) => ({ ...p, likes: [...p.likes.filter((row) => row.user_id !== me), ...(on ? [{ user_id: me }] : [])] }))
    flip(!liked)
    const { error } = liked
      ? await supabase.from('likes').delete().match({ post_id: post.id, user_id: me })
      : await supabase.from('likes').insert({ post_id: post.id, user_id: me })
    if (error) { flip(liked); toast('error', 'Could not save your like.') } else notifyChange()
  }
  const save = async () => {
    if (!saveReady) return
    const nextSaved = !saved
    setSaved(nextSaved)
    const result = nextSaved
      ? await saveItem(me, 'video', post.id, { caption: post.caption || '', media_type: post.media_type })
      : await unsaveItem(me, 'video', post.id)
    if (result.error) { setSaved(!nextSaved); toast('error', 'Could not update your saved videos.') }
    else {
      update(post.id, (p) => ({ ...p, saved_posts: [...(p.saved_posts ?? []).filter((item) => item.user_id !== me), ...(nextSaved ? [{ user_id: me }] : [])] }))
      toast('success', nextSaved ? 'Saved for later.' : 'Removed from saved.')
      notifyChange()
    }
  }
  const share = async () => {
    const url = postUrl(post.id)
    if (navigator.share) {
      try { await navigator.share({ title: 'KikiChat', text: post.caption, url }); void supabase.rpc('record_creator_share', { p_post_id: post.id }) }
      catch { /* The share sheet was dismissed. */ }
    } else {
      await navigator.clipboard.writeText(url).then(
        () => { toast('success', 'Link copied.'); void supabase.rpc('record_creator_share', { p_post_id: post.id }) },
        () => toast('error', 'Could not copy the link.'),
      )
    }
  }
  const copyLink = async () => {
    setMenu(false)
    try { await navigator.clipboard.writeText(postUrl(post.id)); toast('success', 'Link copied.') }
    catch { toast('error', 'Could not copy the link.') }
  }
  const remove = async () => {
    setMenu(false)
    if (!window.confirm('Delete this post?')) return
    const { error } = await supabase.from('posts').delete().eq('id', post.id)
    if (error) return toast('error', 'Could not delete the post.')
    toast('success', 'Post deleted.')
    notifyChange()
    next()
  }

  const submitReport = async (event: FormEvent) => {
    event.preventDefault()
    if (reportBusy) return
    setReportBusy(true)
    try {
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token
      if (!token) throw new Error('Your session has ended. Sign in again.')
      await submitContentReport(token, { targetType: 'post', targetId: post.id, reason: reportReason, details: reportDetails.trim() })
      setReportOpen(false)
      setReportDetails('')
      setMenu(false)
      toast('success', 'Report submitted. Our moderation team will review it.')
    } catch (error) {
      toast('error', error instanceof Error ? error.message : 'Could not submit your report.')
    } finally {
      setReportBusy(false)
    }
  }

  return (
    <section className="rx-slide" data-id={post.id} aria-label={`Reel by ${nameOf(creator)}`}>
      <div className="rx-stage">
        <div className="rx-frame">
          {near && media.kind === 'video' && (
            <video
              ref={video}
              className={`rx-video${landscape ? ' is-landscape' : ''}`}
              src={media.src}
              poster={media.poster ?? undefined}
              muted
              playsInline
              loop
              preload={active || ahead ? 'auto' : 'metadata'}
              aria-label={post.caption || `Video by ${nameOf(creator)}`}
              onClick={togglePlayback}
              onLoadedMetadata={(event) => {
                const element = event.currentTarget
                setLandscape(element.videoWidth >= element.videoHeight)
              }}
              onWaiting={() => setBuffering(true)}
              onCanPlay={() => setBuffering(false)}
              onPlaying={() => {
                setPlaying(true)
                setBuffering(false)
                setFailed(false)
                if (!active) return
                if (!playbackNotified.current) { playbackNotified.current = true; onPlaybackStarted() }
              }}
              // A Reel view only counts once the clip has actually been watched for three seconds.
              onTimeUpdate={(event) => {
                if (viewCounted.current || !active) return
                const element = event.currentTarget
                const duration = Number.isFinite(element.duration) ? element.duration : 0
                const threshold = duration > 0 ? Math.min(3, duration * 0.9) : 3
                if (element.currentTime >= threshold) {
                  viewCounted.current = true
                  recordView(post.id, 'reel')
                }
              }}
              onPlay={() => { setPlaying(true); setFailed(false) }}
              onPause={() => setPlaying(false)}
              onEnded={(event) => { if (chat) void event.currentTarget.play(); else next() }}
              onError={() => { setFailed(true); setBuffering(false); setPlaying(false) }}
            />
          )}
          {!near && media.kind === 'video' && media.poster && <img className="rx-poster" src={media.poster} alt="" />}
          {active && media.kind === 'embed' && (
            <iframe
              src={`${media.src}${muted ? '&mute=1&muted=1' : ''}`}
              title={`Reel by ${nameOf(creator)}`}
              allow="autoplay; encrypted-media; fullscreen"
              allowFullScreen
              onLoad={() => { if (!playbackNotified.current) { playbackNotified.current = true; onPlaybackStarted() } }}
            />
          )}

          {media.kind === 'video' && <div className="rx-shade" aria-hidden="true" />}
          {media.kind === 'video' && !failed && <div className="rx-progress" aria-hidden="true"><i ref={progressBar} /></div>}

          {active && failed && (
            <div className="rx-error" role="alert">
              <CloudOff size={30} aria-hidden="true" />
              <strong>This video couldn’t be played</strong>
              <span>Check your connection and try again.</span>
              <button type="button" onClick={retry}><RotateCw size={14} aria-hidden="true" /> Retry</button>
            </div>
          )}
          {active && !failed && buffering && (
            <span className="rx-buffer" role="status" aria-label="Loading video"><Loader2 size={32} aria-hidden="true" /></span>
          )}
          {active && !failed && !playing && !buffering && (
            <button type="button" className="rx-center-play" aria-label="Play video" onClick={togglePlayback}>
              <Play size={30} fill="currentColor" aria-hidden="true" />
            </button>
          )}
          {media.kind === 'video' && !failed && (
            <button type="button" className="rx-mute" aria-label={muted ? 'Unmute video' : 'Mute video'} aria-pressed={!muted} onClick={() => onMutedChange(!muted)}>
              {muted ? <VolumeX size={19} aria-hidden="true" /> : <Volume2 size={19} aria-hidden="true" />}
            </button>
          )}

          <div className="rx-info">
            <div className="rx-creator">
              <a className="rx-avatar" href={href('u', creator?.username)} aria-label={`${nameOf(creator)} profile`}>
                <img src={avatarOf(creator)} alt="" />
              </a>
              <a className="rx-creator-name" href={href('u', creator?.username)}>@{creator?.username}</a>
              <PremiumBadge userId={post.user_id} />
              <FollowButton me={me} userId={post.user_id} />
            </div>
            {post.caption && (
              <>
                <p className={`rx-caption${expanded ? ' is-open' : ''}`}><RichText text={post.caption}/></p>
                {post.caption.length > 110 && (
                  <button type="button" className="rx-caption-toggle" onClick={() => setExpanded((value) => !value)}>
                    {expanded ? 'Show less' : 'Read more'}
                  </button>
                )}
              </>
            )}
            <div className="rx-meta">
              {post.views != null && <span>{short(post.views)} views</span>}
              <span>{timeAgo(post.created_at)}</span>
            </div>
          </div>
        </div>

        <aside className="rx-side" aria-label="Reel actions">
          <button type="button" className={`rx-side-btn rx-like${liked ? ' is-active' : ''}`} aria-label={liked ? 'Unlike' : 'Like'} aria-pressed={liked} onClick={() => void like()}>
            <span className="rx-side-icon"><Heart size={26} strokeWidth={1.9} fill={liked ? 'currentColor' : 'none'} /></span>
            <span className="count">{short(post.likes.length)}</span>
          </button>
          <button type="button" className="rx-side-btn" aria-label={`Comments (${comments})`} onClick={comment}>
            <span className="rx-side-icon"><MessageCircle size={26} strokeWidth={1.9} /></span>
            <span className="count">{short(comments)}</span>
          </button>
          <button type="button" className="rx-side-btn" aria-label="Share" onClick={() => void share()}>
            <span className="rx-side-icon"><Send size={25} strokeWidth={1.9} /></span>
            <span className="count">Share</span>
          </button>
          <button type="button" className={`rx-side-btn rx-save${saved ? ' is-active' : ''}`} aria-label={saved ? 'Remove from saved' : 'Save video'} aria-pressed={saved} disabled={!saveReady} onClick={() => void save()}>
            <span className="rx-side-icon"><Bookmark size={25} strokeWidth={1.9} fill={saved ? 'currentColor' : 'none'} /></span>
            <span className="count">{saved ? 'Saved' : 'Save'}</span>
          </button>
          <div className="rx-more">
            <button type="button" className="rx-side-btn" aria-haspopup="menu" aria-expanded={menu} aria-label="More options" onClick={() => setMenu((value) => !value)}>
              <span className="rx-side-icon"><MoreHorizontal size={25} strokeWidth={1.9} /></span>
              <span className="count">More</span>
            </button>
            {menu && (
              <div className="rx-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => void copyLink()}><Copy size={15} aria-hidden="true" /> Copy link</button>
                <a role="menuitem" href={href('p', post.id)}><ExternalLink size={15} aria-hidden="true" /> Open post</a>
                {post.user_id === me
                  ? <button type="button" role="menuitem" className="danger" onClick={() => void remove()}><Trash2 size={15} aria-hidden="true" /> Delete post</button>
                  : <button type="button" role="menuitem" onClick={() => { setMenu(false); setReportOpen(true) }}><Flag size={15} aria-hidden="true" /> Report post</button>}
              </div>
            )}
          </div>
        </aside>
      </div>

      {reportOpen && createPortal(
        <div className="rx-report-shade" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !reportBusy) setReportOpen(false) }}>
          <form className="rx-report" role="dialog" aria-modal="true" aria-label="Report post" onSubmit={(event) => void submitReport(event)}>
            <h2>Report post</h2>
            <p className="rx-report-note">Choose the reason that best describes the problem. Reports are private.</p>
            <label>Reason
              <select value={reportReason} onChange={(event) => setReportReason(event.target.value as ReportReason)}>
                <option value="spam">Spam</option><option value="harassment">Harassment or bullying</option>
                <option value="hate">Hate speech</option><option value="nudity">Nudity or sexual content</option>
                <option value="violence">Violence</option><option value="scam">Scam or fraud</option>
                <option value="impersonation">Impersonation</option><option value="other">Other</option>
              </select>
            </label>
            <label>Additional details (optional)
              <textarea rows={3} maxLength={1000} value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} placeholder="Tell us what happened…" />
            </label>
            <footer>
              <button type="button" disabled={reportBusy} onClick={() => setReportOpen(false)}>Cancel</button>
              <button type="submit" disabled={reportBusy}>{reportBusy ? 'Submitting…' : 'Submit report'}</button>
            </footer>
          </form>
        </div>, document.body)}
    </section>
  )
}
