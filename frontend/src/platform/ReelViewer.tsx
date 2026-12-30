import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bookmark, ChevronDown, ChevronUp, Heart, MessageCircle, Play, Send, Volume2, VolumeX, X, ArrowUp, ArrowDown, Hand } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { suspendAutoplay } from './AutoplayVideo'
import { ReelComments } from './ReelComments'
import { avatarOf, mediaOf, POST_FIELDS, recordView, type Post } from './data'
import { suspendPostAudioAutoplay } from './postAudioAutoplay'
import { postUrl } from './PostCard'
import { href } from './route'
import { FollowButton } from './ui'
import type { useReels } from './reels'

type Reels = ReturnType<typeof useReels>

export function ReelViewer({ reels, start, me, close, showScrollGuide = false }: { reels: Reels; start: string; me: string; close: () => void; showScrollGuide?: boolean }) {
  const { posts, more, state, load, update } = reels
  const [order, setOrder] = useState(() => posts.map((p) => p.id))
  const [active, setActive] = useState(start)
  const [muted, setMuted] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [guideStatus, setGuideStatus] = useState<'checking' | 'new' | 'seen'>('checking')
  const [guideVisible, setGuideVisible] = useState(false)
  const guidePlaybackPending = useRef(false)
  const box = useRef<HTMLDivElement>(null)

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

  const go = (step: number) => box.current?.children[index + step]?.scrollIntoView({ behavior: 'smooth' })

  useEffect(() => {
    box.current?.querySelector(`[data-id="${start}"]`)?.scrollIntoView()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    suspendAutoplay(true)
    suspendPostAudioAutoplay(true)
    return () => { document.body.style.overflow = overflow; suspendAutoplay(false); suspendPostAudioAutoplay(false) }
  }, [start])

  useEffect(() => {
    const watcher = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { setActive((e.target as HTMLElement).dataset.id!) }
    }, { root: box.current, threshold: 0.6 })
    for (const child of box.current!.children) watcher.observe(child)
    return () => watcher.disconnect()
  }, [order.length])

  useEffect(() => { if (more && state === 'ready' && index >= list.length - 3) void load() }, [index, list.length, more, state, load])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (guideVisible) dismissScrollGuide(); else if (sheet) setSheet(false); else close() }
      if ((e.target as Element).matches('input:not([type=range]), textarea')) return
      if (guideVisible && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); return }
      if (e.key === 'ArrowDown') { e.preventDefault(); go(1) }
      if (e.key === 'ArrowUp') { e.preventDefault(); go(-1) }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  return createPortal(
    <div className={`rv ${sheet ? 'chat' : ''}`} role="dialog" aria-modal="true" aria-label="Reels" onClick={(e) => { if ((e.target as Element).closest('a')) close() }}>
      <div className="rv-scroll" ref={box}>
        {list.map((p, i) => <Slide key={p.id} post={p} me={me} active={p.id === active} near={Math.abs(i - index) <= 1} ahead={i === index + 1} muted={muted} setMuted={setMuted}
          next={() => go(1)} chat={sheet} comment={() => setSheet(true)} update={update} onPlaybackStarted={playbackStarted} />)}
      </div>
      {guideVisible && showScrollGuide && <div className="rv-tutorial-layer" role="presentation" onClick={(event) => event.stopPropagation()}>
        <section className="rv-scroll-guide" role="dialog" aria-modal="true" aria-labelledby="rv-scroll-guide-title">
          <button type="button" className="rv-scroll-guide-close" aria-label="Dismiss guide" onClick={dismissScrollGuide}><X size={18}/></button>
          <span className="rv-scroll-guide-icon"><Hand size={27}/></span>
          <span className="rv-scroll-guide-kicker">QUICK SPOTLIGHT GUIDE</span>
          <h2 id="rv-scroll-guide-title">Keep discovering</h2>
          <p>Move vertically through videos to find your next favourite.</p>
          <div className="rv-scroll-guide-directions">
            <div><span className="rv-guide-arrow"><ArrowUp size={19}/></span><span><b>Swipe up</b><small>or scroll down for the next video</small></span></div>
            <div><span className="rv-guide-arrow"><ArrowDown size={19}/></span><span><b>Swipe down</b><small>or scroll up to go back</small></span></div>
          </div>
          <div className="rv-guide-hint"><span className="rv-guide-motion"><i/><i/><i/></span>One video at a time. Enjoy the scroll.</div>
          <button type="button" className="rv-guide-okay" onClick={dismissScrollGuide}>Got it <ChevronDown size={16}/></button>
        </section>
      </div>}
      <button className="rv-close" aria-label="Close" onClick={close}><X /></button>
      <button className="rv-mute" aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => setMuted(!muted)}>{muted ? <VolumeX /> : <Volume2 />}</button>
      <nav><button aria-label="Previous Reel" disabled={index <= 0} onClick={() => go(-1)}><ChevronUp /></button><button aria-label="Next Reel" disabled={index >= list.length - 1} onClick={() => go(1)}><ChevronDown /></button></nav>
      {sheet && list[index] && <ReelComments key={active} post={list[index]} me={me} close={() => setSheet(false)} update={update} />}
    </div>, document.body)
}

type SlideProps = { post: Post; me: string; active: boolean; near: boolean; ahead: boolean; muted: boolean; setMuted: (m: boolean) => void; next: () => void; chat: boolean; comment: () => void; update: Reels['update']; onPlaybackStarted: () => void }

function Slide({ post, me, active, near, ahead, muted, setMuted, next, chat, comment, update, onPlaybackStarted }: SlideProps) {
  const toast = useToast()
  const media = mediaOf(post)
  const video = useRef<HTMLVideoElement>(null)
  const [paused, setPaused] = useState(false)
  const [buffering, setBuffering] = useState(false)
  const playbackNotified = useRef(false)
  const viewRecorded = useRef(false)
  const liked = post.likes.some((l) => l.user_id === me)
  const saved = Boolean(post.saved_posts?.some((item) => item.user_id === me))

  useEffect(() => {
    const v = video.current
    if (!active) { if (v) { v.pause(); v.currentTime = 0 } return }
    if (media.kind === 'embed') recordView(post.id)
    // Never autoplay while the viewer is being scrolled. Playback starts only after a user tap.
  }, [active, near, media.kind, post.id, setMuted])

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

  const like = async () => {
    const flip = (on: boolean) => update(post.id, (p) => ({ ...p, likes: [...p.likes.filter((l) => l.user_id !== me), ...(on ? [{ user_id: me }] : [])] }))
    flip(!liked)
    const { error } = liked ? await supabase.from('likes').delete().match({ post_id: post.id, user_id: me }) : await supabase.from('likes').insert({ post_id: post.id, user_id: me })
    if (error) { flip(liked); toast('error', 'Could not save your like.') }
  }
  const save = async () => {
    const { error } = saved
      ? await supabase.from('saved_posts').delete().match({ post_id: post.id, user_id: me })
      : await supabase.from('saved_posts').insert({ post_id: post.id, user_id: me })
    if (error) return toast('error', 'Could not update your saved posts.')
    update(post.id, (p) => ({ ...p, saved_posts: [...(p.saved_posts ?? []).filter((item) => item.user_id !== me), ...(!saved ? [{ user_id: me }] : [])] }))
    toast('success', saved ? 'Removed from saved posts.' : 'Saved for later.')
  }
  const share = async () => {
    const url = postUrl(post.id)
    if (navigator.share) {
      try { await navigator.share({ title: 'KikiChat', url }); void supabase.rpc('record_creator_share', { p_post_id: post.id }) }
      catch { /* The share sheet was dismissed. */ }
    } else {
      await navigator.clipboard.writeText(url).then(() => { toast('success', 'Link copied.'); void supabase.rpc('record_creator_share', { p_post_id: post.id }) }, () => toast('error', 'Could not copy the link.'))
    }
  }

  return (
    <section className="rv-slide" data-id={post.id}>
      <div className="rv-stage">
        {near && media.kind === 'video' && <video ref={video} src={media.src} poster={media.poster ?? undefined} muted={muted} playsInline preload={active || ahead ? 'auto' : 'metadata'} onWaiting={() => setBuffering(true)} onCanPlay={() => setBuffering(false)} onEnded={(e) => { if (chat) void e.currentTarget.play(); else next() }}
          onClick={(e) => { const v = e.currentTarget; if (v.paused) void v.play(); else v.pause() }}
          onPlay={() => setPaused(false)} onPause={() => setPaused(active)} onTimeUpdate={e => { const v = e.currentTarget; if (!viewRecorded.current && Number.isFinite(v.duration) && v.duration > 0 && v.currentTime >= Math.min(3, v.duration * 0.9)) { viewRecorded.current = true; recordView(post.id) } }} onPlaying={() => { setBuffering(false); if (active && !playbackNotified.current) { playbackNotified.current = true; onPlaybackStarted() } }} />}
        {active && media.kind === 'embed' && <iframe src={`${media.src}${muted ? '&mute=1&muted=1' : ''}`} title="Reel" allow="autoplay; encrypted-media; fullscreen" allowFullScreen onLoad={() => { if (!playbackNotified.current) { playbackNotified.current = true; onPlaybackStarted() } }} />}
        {buffering && active && !paused && <span className="rv-buffer" role="status" aria-label="Loading video" />}
        {paused && active && <span className="sp-play"><Play fill="currentColor" /></span>}
        <div className="rv-side">
          <a href={href('u', post.profiles.username)} aria-label="Creator profile"><img src={avatarOf(post.profiles)} alt="" /></a>
          <FollowButton me={me} userId={post.user_id} />
          <button className={`rv-action rv-like ${liked ? 'is-active' : ''}`} aria-label={liked ? 'Unlike' : 'Like'} aria-pressed={liked} onClick={() => void like()}><Heart size={27} strokeWidth={1.9} fill={liked ? 'currentColor' : 'none'} /><span>{post.likes.length}</span></button>
          <button className="rv-action rv-comment" aria-label="Comments" onClick={comment}><MessageCircle size={27} strokeWidth={1.9} /><span>{post.comments.length + post.replies.length}</span></button>
          <button className="rv-action rv-share" aria-label="Share" onClick={() => void share()}><Send size={26} strokeWidth={1.9} /><span>Share</span></button>
          <button className={`rv-action rv-save ${saved ? 'is-active' : ''}`} aria-label={saved ? 'Remove saved post' : 'Save post'} aria-pressed={saved} onClick={() => void save()}><Bookmark size={26} strokeWidth={1.9} fill={saved ? 'currentColor' : 'none'} /><span>{saved ? 'Saved' : 'Save'}</span></button>
        </div>
        <div className="rv-info"><a href={href('u', post.profiles.username)}>@{post.profiles.username}</a><p>{post.caption}</p></div>
      </div>
    </section>
  )
}
