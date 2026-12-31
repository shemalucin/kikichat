// Isolated UI harness for the dashboard, profile Songs section and Create page.
// Every network response is a local fixture; nothing here ships in the production build.
import { createRoot } from 'react-dom/client'
import { ToastProvider } from '../src/components/Toast'
import { CreatorInsights } from '../src/platform/CreatorInsights'
import { ProfilePage } from '../src/platform/ProfilePage'
import { CreatePost } from '../src/platform/CreatePost'
import '../src/index.css'
import '../src/App.css'
import '../src/platform/platform.css'
import '../src/platform/refined-ui.css'
import '../src/platform/black-orange.css'

const ME = '00000000-0000-4000-8000-000000000001'
const svg = (bg: string, label: string, w = 480, h = 480) =>
  'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="${bg}"/><text x="50%" y="55%" font-family="sans-serif" font-size="${Math.round(w / 11)}" fill="#fff" text-anchor="middle">${label}</text></svg>`,
  )
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString()
const day = (daysAgo: number) => iso(daysAgo).slice(0, 10)

const profile = { id: ME, username: 'kiki_creator', full_name: 'Kiki Creator', avatar_url: svg('#FF8000', 'KC', 96, 96), biography: 'Creator on KikiChat', website: null }
const cover = svg('#7c3aed', 'Song cover', 320, 320)
const cover2 = svg('#7c3aed', 'Song cover 2', 320, 320)
const photo1 = svg('#0ea5e9', 'Photo 1', 480, 480)
const photo2 = svg('#16a34a', 'Photo 2', 480, 480)
const still1 = svg('#334155', 'Video still', 480, 480)
const still2 = svg('#b45309', 'Video still 2', 480, 480)

const basePost = { profiles: profile, likes: [{ user_id: 'u2' }], comments: [{ id: 'c1' }], replies: [], saved_posts: [], external_url: null, wallpaper_id: 'black', media_urls: null, audio_track_id: null, audio_title: null, audio_artist: null, audio_artwork_url: null, audio_stream_url: null, audio_clip_start_time: null, audio_clip_duration: null }
const posts = [
  { ...basePost, id: 'post-image', user_id: ME, caption: 'Sunset over Kigali', media_type: 'image', media_url: photo1, thumbnail_url: null, created_at: iso(6) },
  { ...basePost, id: 'post-video', user_id: ME, caption: 'Behind the scenes', media_type: 'video', media_url: 'https://media.test/clip.mp4', thumbnail_url: still1, created_at: iso(5) },
  { ...basePost, id: 'post-song', user_id: ME, caption: 'Golden Hour vibes', media_type: 'image', media_url: photo2, thumbnail_url: null, audio_track_id: 'deezer:1', audio_title: 'Golden Hour', audio_artist: 'Kiki Sound', audio_artwork_url: cover, audio_stream_url: 'https://media.test/song-1.mp3', audio_clip_start_time: 0, audio_clip_duration: 15, created_at: iso(2) },
  { ...basePost, id: 'post-song-video', user_id: ME, caption: 'Sunset with music', media_type: 'video', media_url: 'https://media.test/clip2.mp4', thumbnail_url: still2, audio_track_id: 'deezer:2', audio_title: 'Rwanda Nights', audio_artist: 'Kiki Beats', audio_artwork_url: cover2, audio_stream_url: 'https://media.test/song-2.mp3', audio_clip_start_time: 0, audio_clip_duration: 15, created_at: iso(1) },
]

const contentList = [
  { id: 'story-1', content_type: 'story', kind: 'story', media_type: 'image', caption: 'Morning story', created_at: iso(0.4), thumbnail_url: svg('#0d9488', 'Story photo', 300, 400), artwork_url: cover, views: 9, reach: 7, period_views: 9, period_reach: 7, likes: 2, comments: 1, shares: 0, saves: 0 },
  { id: 'post-video', content_type: 'post', kind: 'video', media_type: 'video', caption: 'Behind the scenes', created_at: iso(5), thumbnail_url: still1, artwork_url: null, views: 18, reach: 12, period_views: 11, period_reach: 8, likes: 4, comments: 2, shares: 1, saves: 1 },
  { id: 'post-image', content_type: 'post', kind: 'image', media_type: 'image', caption: 'Sunset over Kigali', created_at: iso(6), thumbnail_url: photo1, artwork_url: null, views: 40, reach: 25, period_views: 22, period_reach: 15, likes: 9, comments: 3, shares: 2, saves: 4 },
  { id: 'post-song', content_type: 'post', kind: 'song', media_type: 'image', caption: 'Golden Hour vibes', created_at: iso(2), thumbnail_url: photo2, artwork_url: cover, views: 31, reach: 20, period_views: 31, period_reach: 20, likes: 7, comments: 2, shares: 1, saves: 3 },
  { id: 'post-song-video', content_type: 'post', kind: 'song', media_type: 'video', caption: 'Sunset with music', created_at: iso(1), thumbnail_url: still2, artwork_url: cover2, views: 12, reach: 10, period_views: 12, period_reach: 10, likes: 2, comments: 0, shares: 0, saves: 1 },
]

const daily = Array.from({ length: 30 }, (_, i) => ({ day: day(29 - i), views: i === 29 ? 21 : (i % 6) * (i % 4), reach: Math.ceil(((i % 6) * (i % 4)) / 2) }))
// keep the daily sum aligned with the period total (85)
const dailySum = daily.reduce((sum, d) => sum + d.views, 0)
daily[29].views += 85 - dailySum

const summary = {
  period_days: 30,
  since: iso(29),
  totals: { views: 85, reach: 43, likes: 18, comments: 9, shares: 4, saves: 8, published: 5 },
  all_time: { views: 110, reach: 54, likes: 24, comments: 10, shares: 5, saves: 9, published: 5 },
  previous: { views: 61, reach: 33, likes: 12, comments: 5, shares: 2, saves: 4 },
  daily,
  by_kind: [
    { kind: 'story', content: 1, views: 9, reach: 7, all_time_views: 9, likes: 2, comments: 1, shares: 0, saves: 0 },
    { kind: 'video', content: 1, views: 11, reach: 8, all_time_views: 18, likes: 4, comments: 2, shares: 1, saves: 1 },
    { kind: 'image', content: 1, views: 22, reach: 15, all_time_views: 40, likes: 9, comments: 3, shares: 2, saves: 4 },
    { kind: 'song', content: 2, views: 43, reach: 30, all_time_views: 43, likes: 9, comments: 2, shares: 1, saves: 4 },
  ],
}

const detailFor = (id: string) => {
  const item = contentList.find((row) => row.id === id) ?? contentList[0]
  const totals = item.views
  const days = Array.from({ length: 30 }, (_, i) => ({ day: day(29 - i), views: i === 29 ? totals : 0 }))
  return { ...item, content_id: item.id, daily_views: days }
}

const musicPayload = {
  data: [
    { id: '101', title: 'Golden Hour', duration: 200, preview: 'https://media.test/preview-1.mp3', artist: { name: 'Kiki Sound' }, album: { cover_medium: cover } },
    { id: '102', title: 'Rwanda Nights', duration: 180, preview: 'https://media.test/preview-2.mp3', artist: { name: 'Kiki Beats' }, album: { cover_medium: cover2 } },
  ],
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } })

const realFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const url = new URL(raw, location.href)
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (url.hostname === 'api.audius.co') return json({ data: [] })
  if (url.pathname === '/api/music/search') return json(musicPayload)
  if (url.pathname === '/api/music/lyrics') return json({ available: false, plainLyrics: null, syncedLyrics: null })
  if (url.hostname !== 'test.supabase.invalid') {
    if (url.hostname === 'media.test') return new Response(svg('#111827', 'Media'), { status: 200, headers: { 'content-type': 'image/svg+xml' } })
    return realFetch(input, init)
  }
  const headers = new Headers(init?.headers as HeadersInit | undefined)
  const accept = headers.get('accept') ?? ''
  if (url.pathname.startsWith('/auth/v1/user')) {
    try { const stored = JSON.parse(sessionStorage.getItem('sb-test-auth-token') ?? 'null'); if (stored?.user) return json(stored.user) } catch { /* fall through */ }
    return json({ message: 'no session' }, 401)
  }
  if (url.pathname.startsWith('/storage/v1/object/public/')) {
    const label = url.pathname.includes('story-photo') ? 'Story photo' : 'Media'
    return new Response(svg('#0d9488', label, 300, 400), { status: 200, headers: { 'content-type': 'image/svg+xml' } })
  }
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    const fn = url.pathname.split('/').pop()
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, string> : {}
    if (fn === 'creator_views_summary') return json(summary)
    if (fn === 'creator_content_list') return json(contentList)
    if (fn === 'creator_content_detail') return json(detailFor(body.p_content_id))
    if (fn === 'record_content_view') return json(true)
    return json([])
  }
  if (url.pathname.startsWith('/rest/v1/')) {
    const table = url.pathname.split('/')[3]
    if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': '0-1/2' } })
    const single = accept.includes('pgrst.object')
    if (table === 'profiles') return json(single ? profile : [profile])
    if (table === 'posts') return json(single ? posts[0] : posts)
    if (table === 'likes' || table === 'comments' || table === 'follows' || table === 'saved_items' || table === 'saved_posts') return json([])
    return json([])
  }
  return json([])
}

function Harness() {
  const screen = new URLSearchParams(location.search).get('screen') ?? 'insights'
  return (
    <div className="platform">
      <main className="main-content">
        {screen === 'profile' ? <ProfilePage me={ME} onChanged={async () => {}} />
          : screen === 'create' ? <CreatePost me={ME} initial="" />
            : <CreatorInsights />}
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <ToastProvider><Harness /></ToastProvider>,
)
