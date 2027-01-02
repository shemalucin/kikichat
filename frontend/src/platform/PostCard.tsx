import { RichText } from '../emoji/RichText'
import { AiAssist } from './AiAssist'
import { createPortal } from 'react-dom'
import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useRef, useState } from 'react'
import { Bookmark, ExternalLink, Heart, MessageCircle, MoreHorizontal, Play, Send } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { PremiumBadge } from './PremiumBadge'
import { supabase } from '../lib/supabase'
import { AutoplayVideo } from './AutoplayVideo'
import { Carousel, type GalleryItem } from './Carousel'
import { FeedVideo } from './FeedVideo'
import { PostAudioBadge } from './PostAudioBadge'
import './video-feed.css'
import './image-feed.css'
import { avatarOf, imagesOf, mediaOf, nameOf, notifyChange, recordView, timeAgo, type Post } from './data'
import { href, openPost } from './route'
import { FollowButton } from './ui'
import { saveItem, unsaveItem } from './SavedCollections'
import { LikesPeople } from './LikesPeople'
import { ProfileHoverCard } from './ProfileHoverCard'
import { submitContentReport } from '../lib/api'
import { VerifiedName } from './VerifiedBadge'

/** Like Instagram: the frame follows the media's shape, between 4:5 portrait and 1.91:1 landscape. */
const frameRatio = (width: number, height: number) => width > 0 && height > 0 ? width / height : 1

/** Photos and videos a post can show in its gallery. Video posts keep one clip unless media_urls lists more. */
function galleryOf(post: Post): GalleryItem[] {
  if (post.media_type === 'image') return imagesOf(post).map((src) => ({ type: 'image', src }))
  if (post.media_type !== 'video') return []
  const urls = post.media_urls?.length ? post.media_urls : post.media_url ? [post.media_url] : []
  return urls.map((src, index) => /\.(mp4|webm)(\?|#|$)/i.test(src)
    ? { type: 'video', src, poster: index === 0 ? post.thumbnail_url : null }
    : { type: 'image', src })
}

async function likeFromMedia(post: Post, me?: string) {
  if (!me || post.likes?.some((row) => row.user_id === me)) return
  const { error } = await supabase.from('likes').insert({ post_id: post.id, user_id: me })
  if (error && error.code !== '23505') return
  notifyChange()
}

export function PostMedia({ post, inModal, me }: { post: Post; inModal?: boolean; me?: string }) {
  const openTimer = useRef<ReturnType<typeof window.setTimeout> | null>(null)
  const lastTouch = useRef(0)
  const suppressClick = useRef(false)
  const like = () => { void likeFromMedia(post, me) }
  const mediaClick = (event: React.MouseEvent) => {
    if (suppressClick.current) { suppressClick.current = false; return }
    if (event.detail >= 2) {
      if (openTimer.current) window.clearTimeout(openTimer.current)
      event.preventDefault(); event.stopPropagation(); like(); return
    }
    if (inModal) return
    if (openTimer.current) window.clearTimeout(openTimer.current)
    openTimer.current = window.setTimeout(() => openPost(post.id), 240)
  }
  const mediaTouchEnd = (event: React.TouchEvent) => {
    if (!me) return
    const now = Date.now()
    if (now - lastTouch.current < 320) {
      if (openTimer.current) window.clearTimeout(openTimer.current)
      suppressClick.current = true
      event.preventDefault(); event.stopPropagation(); like()
    }
    lastTouch.current = now
  }
  useEffect(() => () => { if (openTimer.current) window.clearTimeout(openTimer.current) }, [])
  const media = mediaOf(post)
  const [ratio, setRatio] = useState(media.kind === 'embed' ? 16 / 9 : media.kind === 'video' ? 4 / 5 : 1)
  const [playing, setPlaying] = useState(false)
  // Feed cards stay between 4:5 and 1.91:1; the post viewer keeps the original shape.
  const feedRatio = (width: number, height: number) => inModal ? frameRatio(width, height) : Math.min(1.91, Math.max(0.8, frameRatio(width, height)))
  if (media.kind === 'none') return null
  const gallery = galleryOf(post)
  if (gallery.length > 1) {
    return <div className="post-media-gesture" onDoubleClick={(e) => { e.preventDefault(); e.stopPropagation(); like() }} onTouchEnd={mediaTouchEnd}>
      <Carousel key={post.id} id={post.id} items={gallery} alt={post.caption} keyboard={inModal}
        onOpen={inModal ? undefined : () => openPost(post.id)} />
    </div>
  }
  if (media.kind === 'link') {
    return (
      <a className="link-preview" href={media.src} target="_blank" rel="noreferrer" onClick={() => recordView(post.id)}>
        <ExternalLink size={30} />
        <strong>{new URL(media.src).hostname.replace(/^www\./, '')}</strong>
        <span>{media.src}</span>
      </a>
    )
  }
  const videoProps = {
    poster: media.kind === 'video' ? media.poster ?? undefined : undefined,
    preload: media.kind === 'video' && media.poster ? 'none' : 'metadata',
    onLoadedMetadata: (event: React.SyntheticEvent<HTMLVideoElement>) =>
      setRatio(feedRatio(event.currentTarget.videoWidth, event.currentTarget.videoHeight)),
    // Counted after three seconds, or at the end of a shorter clip.
    onTimeUpdate: (event: React.SyntheticEvent<HTMLVideoElement>) => {
      const { currentTime, duration } = event.currentTarget
      if (currentTime >= Math.min(3, duration * 0.9)) recordView(post.id)
    },
  }
  return (
    <div className="media-frame" style={{ aspectRatio: ratio }} onDoubleClick={(e) => { e.preventDefault(); e.stopPropagation(); like() }} onTouchEnd={mediaTouchEnd}>
      {media.kind === 'image' ? (
        <img src={media.src} alt={post.caption} loading="lazy" onClick={inModal ? undefined : mediaClick}
          onLoad={(event) => setRatio(feedRatio(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight))} />
      ) : media.kind === 'video' ? (
        inModal
          ? <video src={media.src} controls autoPlay playsInline onError={(e) => console.error('Video error:', media.src, e)} {...videoProps} />
          : <AutoplayVideo src={media.src} {...videoProps} />
      ) : playing ? (
        <iframe src={media.src} title={post.caption || 'Video'} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
      ) : (
        <button className="embed-poster" aria-label="Play video" onClick={() => { setPlaying(true); recordView(post.id) }}>
          {media.poster && <img src={media.poster} alt="" loading="lazy" />}
          <span><Play size={30} fill="currentColor" /></span>
        </button>
      )}
    </div>
  )
}

export function PostHeader({ post, me, onDeleted }: { post: Post; me: string; onDeleted?: () => void }) {
  const toast = useToast()
  const [menu, setMenu] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState<'spam'|'harassment'|'hate'|'nudity'|'violence'|'scam'|'impersonation'|'other'>('spam')
  const [reportDetails, setReportDetails] = useState('')
  const [reportBusy, setReportBusy] = useState(false)

  const reportPost = async (event: React.FormEvent) => {
    event.preventDefault()
    if (reportBusy) return
    setReportBusy(true)
    try {
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token
      if (!token) throw new Error('Your session has ended. Sign in again.')
      await submitContentReport(token, { targetType: 'post', targetId: post.id, reason: reportReason, details: reportDetails.trim() })
      setReportOpen(false); setReportDetails('')
      toast('success', 'Report submitted. Our moderation team will review it.')
    } catch (error) {
      toast('error', error instanceof Error ? error.message : 'Could not submit your report.')
    } finally { setReportBusy(false) }
  }

  const blockAuthor = async () => {
    setMenu(false)
    if (post.user_id === me || !window.confirm('Block this account? Their profile and content will be hidden from you.')) return
    const { error } = await supabase.from('blocks').upsert({ blocker_id: me, blocked_id: post.user_id }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true })
    if (error) return toast('error', 'Could not block this account.')
    toast('success', 'Account blocked.')
    notifyChange()
  }

  /** The caption being edited, or null when the dialog is closed. */
  const [draft, setDraft] = useState<string | null>(null)
  const edit = async (caption: string) => {
    const { error } = await supabase.from('posts').update({ caption: caption.trim().slice(0, 2000) }).eq('id', post.id)
    if (error) return toast('error', 'Could not update the post.')
    setDraft(null)
    toast('success', 'Caption updated.')
    notifyChange()
  }

  const remove = async () => {
    setMenu(false)
    if (!window.confirm('Delete this post?')) return
    const { error } = await supabase.from('posts').delete().eq('id', post.id)
    if (error) return toast('error', 'Could not delete the post.')
    toast('success', 'Post deleted.')
    onDeleted?.()
    notifyChange()
  }

  return (
    <header className="post-header">
      {post.media_type === 'image' || post.media_type === 'video'
        ? <ProfileHoverCard me={me} profile={post.profiles}>{<a href={href('u', post.profiles?.username)}>
        <img src={avatarOf(post.profiles)} alt="" />
        <span><strong><VerifiedName userId={post.user_id}>{nameOf(post.profiles)}</VerifiedName> <PremiumBadge userId={post.user_id} /></strong><small>@{post.profiles?.username}</small></span>
      </a>}</ProfileHoverCard>
        : <a href={href('u', post.profiles?.username)}>
        <img src={avatarOf(post.profiles)} alt="" />
        <span><strong><VerifiedName userId={post.user_id}>{nameOf(post.profiles)}</VerifiedName> <PremiumBadge userId={post.user_id} /></strong><small>@{post.profiles?.username}</small></span>
      </a>}
      <FollowButton me={me} userId={post.user_id} />
      <div className="more-wrap">
        <button className="icon-button" aria-label="Post options" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={20} /></button>
        {menu && (
          <div className="popover">
            <button onClick={() => { setMenu(false); copyPostLink(post.id, toast) }}>Copy link</button>
            {post.user_id === me && <button onClick={() => { setMenu(false); setDraft(post.caption) }}>Edit caption</button>}
            {post.user_id !== me && <button onClick={() => { setMenu(false); setReportOpen(true) }}>Report post</button>}
            {post.user_id !== me && <button className="danger" onClick={() => void blockAuthor()}>Block account</button>}
            {post.user_id === me && <button className="danger" onClick={remove}>Delete post</button>}
          </div>
        )}
      </div>
      {reportOpen && createPortal(
        <div className="cap-shade" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !reportBusy) setReportOpen(false) }}>
          <form className="cap" role="dialog" aria-modal="true" aria-label="Report post" onSubmit={(e) => void reportPost(e)}>
            <h2>Report post</h2>
            <p className="muted">Choose the reason that best describes the problem. Reports are private.</p>
            <label>Reason
              <select className="field" value={reportReason} onChange={(e) => setReportReason(e.target.value as typeof reportReason)}>
                <option value="spam">Spam</option><option value="harassment">Harassment or bullying</option>
                <option value="hate">Hate speech</option><option value="nudity">Nudity or sexual content</option>
                <option value="violence">Violence</option><option value="scam">Scam or fraud</option>
                <option value="impersonation">Impersonation</option><option value="other">Other</option>
              </select>
            </label>
            <label>Additional details (optional)
              <EmojiField><textarea className="field" rows={3} maxLength={1000} value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} placeholder="Tell us what happened..." /></EmojiField>
            </label>
            <footer>
              <button type="button" disabled={reportBusy} onClick={() => setReportOpen(false)}>Cancel</button>
              <button type="submit" disabled={reportBusy}>{reportBusy ? 'Submitting…' : 'Submit report'}</button>
            </footer>
          </form>
        </div>, document.body)}
      {draft !== null && createPortal(
        <div className="cap-shade" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setDraft(null) }}>
          <form className="cap" role="dialog" aria-modal="true" aria-label="Edit caption" onSubmit={(e) => { e.preventDefault(); void edit(draft) }}>
            <h2>Edit caption</h2>
            <EmojiField><textarea autoFocus rows={4} maxLength={2000} aria-label="Caption" value={draft} onChange={(e) => setDraft(e.target.value)} /></EmojiField>
<AiAssist value={draft} onChange={setDraft} context="caption" limit={2000} />
            <footer>
              <button type="button" onClick={() => setDraft(null)}>Cancel</button>
              <button type="submit">Save caption</button>
            </footer>
          </form>
        </div>, document.body)}
    </header>
  )
}

export const postUrl = (id: string) => `${window.location.origin}${window.location.pathname}${href('p', id)}`

async function copyPostLink(id: string, toast: ReturnType<typeof useToast>) {
  try {
    await navigator.clipboard.writeText(postUrl(id))
    toast('success', 'Link copied.')
  } catch {
    toast('error', 'Could not copy the link.')
  }
}

export function PostActions({ post, me, onComment }: { post: Post; me: string; onComment: () => void }) {
  const toast = useToast()
  const mine = (rows: { user_id: string }[] | undefined) => Boolean(rows?.some((row) => row.user_id === me))
  const [liked, setLiked] = useState(mine(post.likes))
  const [saved, setSaved] = useState(mine(post.saved_posts))
  const [saveReady, setSaveReady] = useState(false)
  const wasLiked = mine(post.likes)
  const wasSaved = mine(post.saved_posts)
  useEffect(() => { setLiked(wasLiked) }, [wasLiked])
  useEffect(() => { setSaved(wasSaved) }, [wasSaved])
  useEffect(() => { let live = true; void supabase.from('saved_items').select('id').eq('user_id', me).eq('item_type', post.media_type === 'video' ? 'video' : 'post').eq('item_id', post.id).maybeSingle().then(({data}) => { if (live) { setSaved(Boolean(data)); setSaveReady(true) } }); return () => { live = false } }, [me, post.id, post.media_type])
  const likes = (post.likes?.length || 0) + Number(liked) - Number(wasLiked)

  /** Shows the change at once, and undoes it if the database refuses. */
  const toggleLike = async () => {
    const on = liked; setLiked(!on)
    const { error } = on ? await supabase.from('likes').delete().eq('post_id', post.id).eq('user_id', me) : await supabase.from('likes').insert({ post_id: post.id, user_id: me })
    if (error) { setLiked(on); toast('error', 'Could not update your like.') } else notifyChange()
  }
  const toggleSave = async () => {
    if (!saveReady) return
    const on = saved; setSaved(!on)
    const type = post.media_type === 'video' ? 'video' : 'post'
    const result = on ? await unsaveItem(me, type, post.id) : await saveItem(me, type, post.id, { caption: post.caption || '', media_type: post.media_type })
    if (result.error) { setSaved(on); toast('error', 'Could not update your saved items.') } else notifyChange()
  }

  const share = async () => {
    if (!navigator.share) {
      await copyPostLink(post.id, toast)
      void supabase.rpc('record_creator_share', { p_post_id: post.id })
      return
    }
    // Only count a share when the native share sheet resolves successfully.
    try { await navigator.share({ title: 'KikiChat', text: post.caption, url: postUrl(post.id) }); void supabase.rpc('record_creator_share', { p_post_id: post.id }) }
    catch { /* The share sheet was dismissed. */ }
  }

  return (
    <>
      <div className="post-actions" aria-label="Post actions">
        <button type="button" className={`action-button action-like ${liked ? 'liked' : ''}`} aria-label={liked ? 'Unlike' : 'Like'} title={liked ? 'Unlike' : 'Like'} aria-pressed={liked} onClick={() => void toggleLike()}>
          <Heart size={23} strokeWidth={1.9} fill={liked ? 'currentColor' : 'none'} />
        </button>
        <button type="button" className="action-button action-comment" aria-label="Comment" title="Comment" onClick={onComment}>
          <MessageCircle size={23} strokeWidth={1.9} />
        </button>
        <button type="button" className="action-button action-share" aria-label="Share" title="Share" onClick={share}>
          <Send size={22} strokeWidth={1.9} />
        </button>
        <button type="button" className={`action-button action-save ${saved ? 'saved' : ''}`} aria-label={saved ? 'Remove saved post' : 'Save post'} title={saved ? 'Remove saved post' : 'Save post'} aria-pressed={saved} disabled={!saveReady} onClick={() => void toggleSave()}>
          <Bookmark size={23} strokeWidth={1.9} fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="post-stats">
        <p className="like-count">{likes} {likes === 1 ? 'like' : 'likes'}</p>
        {(post.media_type === 'image' || post.media_type === 'video') && <LikesPeople postId={post.id} me={me} count={likes} />}
      </div>
    </>
  )
}

/**
 * Instagram-style video post: creator row, immersive rounded video on the black canvas,
 * count row, liked-by line, caption and comments link. Nothing is static — every count
 * and control reads from and writes to the database.
 */
function VideoPostCard({ post, me }: { post: Post; me: string }) {
  const toast = useToast()
  const cardRef = useRef<HTMLElement | null>(null)
  const mine = (rows?: { user_id: string }[]) => Boolean(rows?.some((row) => row.user_id === me))
  const wasLiked = mine(post.likes)
  const [liked, setLiked] = useState(wasLiked)
  const [ratio, setRatio] = useState(4 / 5)
  useEffect(() => { setLiked(wasLiked) }, [wasLiked])


  const comments = (post.comments?.length || 0) + (post.replies?.length || 0)
  const media = mediaOf(post)
  const gallery = galleryOf(post)

  /** Double-tap / double-click only ever adds a like. */
  const like = async () => {
    if (liked) return
    setLiked(true)
    const { error } = await supabase.from('likes').insert({ post_id: post.id, user_id: me })
    if (error && error.code !== '23505') { setLiked(false); toast('error', 'Could not update your like.') } else notifyChange()
  }
  return (
    <article ref={cardRef} data-post-id={post.id} className="post-card post-card--image post-card--video">
      <PostHeader post={post} me={me} />

      {gallery.length > 1 ? (
        <div className="vp-media vp-media--gallery">
          <Carousel key={post.id} id={post.id} items={gallery} alt={post.caption} onOpen={() => openPost(post.id)} />
          <PostAudioBadge post={post} />
        </div>
      ) : (
        <div className="vp-media" style={{ aspectRatio: ratio }}>
          {media.kind === 'video' && (
            <FeedVideo
              src={media.src}
              poster={media.poster}
              alt={post.caption || `Video by ${nameOf(post.profiles)}`}
              onLike={() => void like()}
              onRatio={(value) => setRatio(Math.min(1.91, Math.max(0.8, value)))}
              onWatched={() => recordView(post.id)}
            />
          )}
          <PostAudioBadge post={post} />
        </div>
      )}

      <PostActions post={post} me={me} onComment={() => openPost(post.id)} />
      {post.caption && <p className="post-caption"><ProfileHoverCard me={me} profile={post.profiles}><a href={href('u', post.profiles?.username)}><VerifiedName userId={post.user_id}>{post.profiles?.username}</VerifiedName></a></ProfileHoverCard> <RichText text={post.caption}/></p>}
      <footer className="post-foot">
        <button type="button" onClick={() => openPost(post.id)}>{comments ? `View all ${comments} comment${comments === 1 ? '' : 's'}` : 'Add a comment'}</button>
        <time dateTime={post.created_at}>{timeAgo(post.created_at)}</time>
      </footer>
    </article>
  )
}

export function PostCard({ post, me }: { post: Post; me: string }) {
  if (post.media_type === 'video' && mediaOf(post).kind === 'video') return <VideoPostCard post={post} me={me} />
  return <StandardPostCard post={post} me={me} />
}

function StandardPostCard({ post, me }: { post: Post; me: string }) {
  const cardRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const node = cardRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    let timer: ReturnType<typeof window.setTimeout> | undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
        timer = window.setTimeout(() => recordView(post.id), 1000)
      } else if (timer) {
        window.clearTimeout(timer)
        timer = undefined
      }
    }, { threshold: [0, 0.6] })
    observer.observe(node)
    return () => { observer.disconnect(); if (timer) window.clearTimeout(timer) }
  }, [post.id])
  const comments = (post.comments?.length || 0) + (post.replies?.length || 0)
  return (
    <article ref={cardRef} data-post-id={post.id} className={post.media_type === 'image' ? "post-card post-card--image" : "post-card wallpaper-surface wp-" + (post.wallpaper_id || "black")}>
      <PostHeader post={post} me={me} />
      <div className="post-media-audio-stage">
        <PostMedia post={post} me={me} />
        <PostAudioBadge post={post} />
      </div>
      <PostActions post={post} me={me} onComment={() => openPost(post.id)} />
      {post.caption && <p className="post-caption">{post.media_type === 'image' || post.media_type === 'video'
        ? <ProfileHoverCard me={me} profile={post.profiles}><a href={href('u', post.profiles?.username)}><VerifiedName userId={post.user_id}>{post.profiles?.username}</VerifiedName></a></ProfileHoverCard>
        : <a href={href('u', post.profiles?.username)}><VerifiedName userId={post.user_id}>{post.profiles?.username}</VerifiedName></a>} <RichText text={post.caption}/></p>}
      <footer className="post-foot">
        <button onClick={() => openPost(post.id)}>{comments ? `View all ${comments} comment${comments === 1 ? '' : 's'}` : 'Add a comment'}</button>
        <time dateTime={post.created_at}>{timeAgo(post.created_at)}</time>
      </footer>
    </article>
  )
}
