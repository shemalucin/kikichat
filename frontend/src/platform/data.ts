import { supabase } from '../lib/supabase'

export type Profile = {
  id: string
  username: string
  full_name: string
  biography: string | null
  avatar_url: string | null
  website?: string
}

export type Post = {
  id: string
  user_id: string
  caption: string
  media_url: string | null
  media_type: 'image' | 'video' | 'link' | 'text'
  wallpaper_id?: string | null
  thumbnail_url: string | null
  external_url: string | null
  media_urls: string[] | null
  audio_track_id: string | null
  audio_title: string | null
  audio_artist: string | null
  audio_artwork_url: string | null
  audio_stream_url: string | null
  audio_clip_start_time: number | null
  audio_clip_duration: number | null
  created_at: string
  profiles: Profile
  likes: { user_id: string }[]
  comments: { id: string }[]
  replies: { id: string }[]
  saved_posts: { user_id: string }[]
  views: number | null
}

export type TrendingPost = Post & { views: number | null }

// posts and profiles are linked several ways (author, likes, saves), so name the author key.
export const POST_FIELDS =
  '*, profiles!posts_user_id_fkey(*), likes(user_id), comments(id), replies(id), saved_posts(user_id)'

export const asPosts = (rows: unknown) => (rows ?? []) as Post[]

export const avatarOf = (person?: Pick<Profile, 'avatar_url' | 'username'> | null) =>
  person?.avatar_url ||
  `https://api.dicebear.com/9.x/notionists/svg?seed=${encodeURIComponent(person?.username || 'guest')}`

export const nameOf = (person?: Pick<Profile, 'full_name' | 'username'> | null) =>
  person?.full_name || person?.username || 'Member'

export function timeAgo(date: string) {
  const seconds = Math.max(0, (Date.now() - new Date(date).getTime()) / 1000)
  if (seconds < 60) return 'just now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`
  return new Date(date).toLocaleDateString()
}

/** Only web addresses may become links. */
export function safeUrl(value: string | null | undefined) {
  if (!value) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

/** The photos of an image post, in order. Posts made before multi-photo support have only media_url. */
export function imagesOf(post: Post): string[] {
  if (post.media_type !== 'image') return []
  if (post.media_urls?.length) return post.media_urls
  return post.media_url ? [post.media_url] : []
}

export type Media =
  | { kind: 'video'; src: string; poster: string | null }
  | { kind: 'embed'; src: string; poster: string | null }
  | { kind: 'image'; src: string }
  | { kind: 'link'; src: string }
  | { kind: 'none' }

export function mediaOf(post: Post): Media {
  if (post.media_type !== 'link') {
    if (!post.media_url) return { kind: 'none' }
    return post.media_type === 'video'
      ? { kind: 'video', src: post.media_url, poster: post.thumbnail_url }
      : { kind: 'image', src: post.media_url }
  }
  const url = safeUrl(post.external_url)
  if (!url) return { kind: 'none' }
  const host = url.hostname.replace(/^(www|m)\./, '')
  const youtube =
    host === 'youtu.be' ? url.pathname.slice(1)
    : host === 'youtube.com' ? url.searchParams.get('v') ?? url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1]
    : null
  if (youtube && /^[\w-]{6,20}$/.test(youtube)) {
    return {
      kind: 'embed',
      src: `https://www.youtube-nocookie.com/embed/${youtube}?autoplay=1`,
      poster: `https://i.ytimg.com/vi/${youtube}/hqdefault.jpg`,
    }
  }
  const vimeo = host === 'vimeo.com' ? url.pathname.match(/^\/(\d+)/)?.[1] : null
  if (vimeo) return { kind: 'embed', src: `https://player.vimeo.com/video/${vimeo}?autoplay=1`, poster: null }
  if (/\.(mp4|webm)$/i.test(url.pathname)) return { kind: 'video', src: url.href, poster: post.thumbnail_url }
  return { kind: 'link', src: url.href }
}

export const isVideo = (post: Post) => ['video', 'embed'].includes(mediaOf(post).kind)

/* ---------- Change events: keeps separate panels in step, with or without Supabase Realtime ---------- */

const CHANGED = 'lucin:changed'
export const notifyChange = () => window.dispatchEvent(new Event(CHANGED))
export function onChange(listener: () => void) {
  window.addEventListener(CHANGED, listener)
  return () => window.removeEventListener(CHANGED, listener)
}

/* ---------- Queries ---------- */

/** True when the search/trending migration has not been run yet. */
const missingFunction = (error: { code?: string } | null) => error?.code === 'PGRST202' || error?.code === '42883'

/** Makes typed text literal inside a LIKE pattern. PostgREST reads * as a wildcard, so it is removed. */
const likeText = (word: string) => word.replace(/\*/g, '').replace(/[\\%_]/g, '\\$&')

export const searchWords = (query: string) =>
  query.trim().replace(/^@/, '').split(/\s+/).filter((word) => word.replace(/\*/g, '')).slice(0, 6)

export async function searchPeople(query: string, limit: number): Promise<Profile[]> {
  const { data, error } = await supabase.rpc('search_profiles', { p_query: query, p_limit: limit })
  if (!error) return data as Profile[]
  if (!missingFunction(error)) throw error

  let request = supabase.from('profiles').select('*').limit(limit)
  for (const word of searchWords(query)) {
    const quoted = `"%${likeText(word).replace(/["\\]/g, '\\$&')}%"`
    request = request.or(`username.ilike.${quoted},full_name.ilike.${quoted}`)
  }
  const fallback = await request
  if (fallback.error) throw fallback.error
  return fallback.data as Profile[]
}

/** Posts whose caption has every word, followed by posts from the people who matched. */
export async function searchPosts(query: string, people: Profile[], limit: number): Promise<Post[]> {
  const words = searchWords(query)
  if (!words.length) return []
  let byCaption = supabase.from('posts').select(POST_FIELDS).order('created_at', { ascending: false }).limit(limit)
  for (const word of words) byCaption = byCaption.ilike('caption', `%${likeText(word)}%`)
  const byAuthor = people.length
    ? supabase.from('posts').select(POST_FIELDS).in('user_id', people.map((person) => person.id))
        .order('created_at', { ascending: false }).limit(limit)
    : null
  const results = await Promise.all([byCaption, byAuthor])
  const found = new Map<string, Post>()
  for (const result of results) {
    if (result?.error) throw result.error
    for (const post of asPosts(result?.data)) found.set(post.id, post)
  }
  return [...found.values()]
}

export async function fetchTrending(limit: number, videosOnly: boolean): Promise<TrendingPost[]> {
  const { data, error } = await supabase.rpc('trending_posts', { p_limit: limit, p_videos_only: videosOnly })
  if (error && !missingFunction(error)) throw error

  if (!error) {
    const ranked = data as { post_id: string; views: number }[]
    if (!ranked.length) return []
    const posts = await supabase.from('posts').select(POST_FIELDS).in('id', ranked.map((row) => row.post_id))
    if (posts.error) throw posts.error
    const byId = new Map(asPosts(posts.data).map((post) => [post.id, post]))
    return ranked.flatMap((row) => {
      const post = byId.get(row.post_id)
      return post ? [{ ...post, views: row.views }] : []
    })
  }

  // Before the migration is run: rank recent posts by likes and comments, discounted by age.
  const recent = await supabase.from('posts').select(POST_FIELDS).order('created_at', { ascending: false }).limit(100)
  if (recent.error) throw recent.error
  const score = (post: Post) =>
    (1 + 3 * post.likes.length + 4 * (post.comments.length + post.replies.length)) /
    ((Date.now() - new Date(post.created_at).getTime()) / 86_400_000 + 1) ** 0.8
  return asPosts(recent.data)
    .filter((post) => mediaOf(post).kind !== 'none' && (!videosOnly || isVideo(post)))
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit)
    .map((post) => ({ ...post, views: null }))
}

export type ViewContentType = 'post' | 'story'
export type ViewSource = 'feed' | 'reel' | 'post' | 'profile' | 'story' | 'search' | 'spotlight' | 'link' | 'chat' | 'share' | 'app'

/** Mirrors the database cooldown so one device does not send repeat view requests. */
export const VIEW_COOLDOWN_MS = 30 * 60 * 1000
const viewedAt = new Map<string, number>()

/**
 * Records one qualified view in the unified view ledger. The database applies the same
 * 30-minute cooldown atomically across tabs and devices, ignores self-views, and keeps
 * every dashboard total on this single definition.
 */
function recordContentView(contentType: ViewContentType, contentId: string, source: ViewSource, legacy: () => PromiseLike<unknown>) {
  const key = `${contentType}:${contentId}`
  const now = Date.now()
  if (now - (viewedAt.get(key) || 0) < VIEW_COOLDOWN_MS) return
  viewedAt.set(key, now)
  void Promise.resolve(supabase.rpc('record_content_view', { p_content_type: contentType, p_content_id: contentId, p_source: source })).then(({ error }) => {
    if (!error) return
    // A database that has not run the unified views migration yet keeps working.
    if (missingFunction(error)) {
      void Promise.resolve(legacy()).catch(() => viewedAt.delete(key))
      return
    }
    viewedAt.delete(key)
  }).catch(() => viewedAt.delete(key))
}

export function recordView(postId: string, source: ViewSource = 'app') {
  recordContentView('post', postId, source, () => Promise.all([
    supabase.rpc('record_view', { p_post_id: postId }),
    supabase.rpc('record_creator_view', { p_post_id: postId }),
  ]))
}

export function recordStoryView(storyId: string, viewerId: string) {
  recordContentView('story', storyId, 'story', () =>
    supabase.from('story_views').upsert({ story_id: storyId, viewer_id: viewerId }, { onConflict: 'story_id,viewer_id', ignoreDuplicates: true }))
}

/** A still frame from a video file, used as its thumbnail. Returns null if the browser cannot decode it. */
export function videoThumbnail(file: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    const done = (blob: Blob | null) => {
      window.clearTimeout(timer)
      URL.revokeObjectURL(url)
      resolve(blob)
    }
    const timer = window.setTimeout(() => done(null), 8000)
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.onloadeddata = () => { video.currentTime = Math.min(1, (video.duration || 0) / 4) }
    video.onseeked = () => {
      const scale = Math.min(1, 720 / video.videoWidth)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(video.videoWidth * scale)
      canvas.height = Math.round(video.videoHeight * scale)
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
      canvas.toBlob(done, 'image/jpeg', 0.82)
    }
    video.onerror = () => done(null)
    video.src = url
  })
}
