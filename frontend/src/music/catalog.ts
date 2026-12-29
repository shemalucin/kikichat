import { API_URL } from '../config'
const AUDIUS_API = 'https://api.audius.co/v1'
const DEEZER_API = 'https://api.deezer.com'
// Optional free key from https://api.audius.co/plans for higher rate limits.
const AUDIUS_KEY: string = import.meta.env.VITE_AUDIUS_API_KEY ?? ''

export const PAGE_SIZE = 25

export type MusicTrack = {
  id: string
  providerId: string
  source: 'audius' | 'deezer' | 'upload'
  title: string
  artist: string
  artworkUrl: string | null
  duration: number
  previewDuration: number
  previewUrl: string
  streamable: boolean
}
export type Source = 'all' | 'deezer' | 'audius'

/** `q` is what to search for; `genre` is Audius's own genre name, where it has one. */
const CATEGORIES = {
  'All Trending': {}, 'Rwandan': {},
  'Afrobeats': { q: 'afrobeats' }, 'Amapiano': { q: 'amapiano' }, 'Gospel': { q: 'gospel' },
  'Hip-Hop': { q: 'hip hop', genre: 'Hip-Hop/Rap' }, 'Trap': { q: 'trap' }, 'Drill': { q: 'drill' },
  'Pop': { q: 'pop', genre: 'Pop' }, 'K-Pop': { q: 'k-pop' }, 'R&B': { q: 'rnb', genre: 'R&B/Soul' },
  'Soul': { q: 'soul' }, 'Dancehall': { q: 'dancehall', genre: 'Dancehall' }, 'Reggae': { q: 'reggae' },
  'Latin': { q: 'latin', genre: 'Latin' }, 'Arabic': { q: 'arabic pop' }, 'Bongo Flava': { q: 'bongo flava' },
  'Electronic': { q: 'electronic', genre: 'Electronic' }, 'House': { q: 'house music' }, 'Techno': { q: 'techno' },
  'Afro House': { q: 'afro house' }, 'Lo-Fi': { q: 'lofi', genre: 'Lo-Fi' }, 'Rock': { q: 'rock', genre: 'Rock' },
  'Jazz': { q: 'jazz', genre: 'Jazz' }, 'Classical': { q: 'classical', genre: 'Classical' },
  'Acoustic': { q: 'acoustic', genre: 'Acoustic' }, 'Country': { q: 'country' }, 'Indie': { q: 'indie' },
  'Soundtracks': { q: 'soundtrack' }, 'Chill': { q: 'chill' },
} satisfies Record<string, { q?: string; genre?: string }>
export type MusicFilter = keyof typeof CATEGORIES
export const FILTERS = Object.keys(CATEGORIES) as MusicFilter[]
export type MusicSearchResult = { tracks: MusicTrack[]; warning: string; more: boolean }

function audiusStreamUrl(trackId: string) {
  const params = new URLSearchParams({ app_name: 'KikiChat', ...(AUDIUS_KEY ? { api_key: AUDIUS_KEY } : {}) })
  return `${AUDIUS_API}/tracks/${encodeURIComponent(trackId)}/stream?${params}`
}

async function fetchDeezerTracks(query: string, signal: AbortSignal, page = 0): Promise<MusicTrack[]> {
  const params = new URLSearchParams({ index: String(page * PAGE_SIZE) })
  if (query.trim()) params.set('q', query.trim())
  const response = await fetch(`${API_URL}/api/music/search?${params}`, { signal, headers: { Accept: 'application/json' } })
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { message?: string }
    throw new Error(body.message || `Deezer search failed (${response.status}).`)
  }
  const payload = await response.json() as { data?: unknown[]; error?: { message?: string } }
  if (payload.error || !Array.isArray(payload.data)) throw new Error(payload.error?.message || 'Deezer returned an unexpected response.')
  return payload.data.flatMap((value): MusicTrack[] => {
    if (!value || typeof value !== 'object') return []
    const track = value as Record<string, unknown>
    const artist = track.artist && typeof track.artist === 'object' ? track.artist as Record<string, unknown> : {}
    const album = track.album && typeof track.album === 'object' ? track.album as Record<string, unknown> : {}
    const id = track.id
    const title = track.title
    const preview = track.preview
    const duration = Number(track.duration)
    if ((typeof id !== 'string' && typeof id !== 'number') || typeof title !== 'string' || !title.trim() || typeof preview !== 'string' || !/^https:\/\//i.test(preview)) return []
    const providerId = String(id)
    return [{
      id: `deezer:${providerId}`, providerId, source: 'deezer',
      title: title.trim(),
      artist: typeof artist.name === 'string' && artist.name.trim() ? artist.name.trim() : 'Unknown artist',
      artworkUrl: typeof album.cover_medium === 'string' && /^https:\/\//i.test(album.cover_medium) ? album.cover_medium : null,
      duration: Number.isFinite(duration) && duration > 0 ? duration : 30,
      previewDuration: 30, previewUrl: preview, streamable: true,
    }]
  })
}

export type TrackLyrics = { available: boolean; plainLyrics: string | null; syncedLyrics: string | null; instrumental?: boolean }
export async function fetchTrackLyrics(track: MusicTrack, signal: AbortSignal): Promise<TrackLyrics> {
  if (track.source === 'upload') return { available: false, plainLyrics: null, syncedLyrics: null }
  const params = new URLSearchParams({ title: track.title, artist: track.artist, duration: String(track.duration) })
  const response = await fetch(`${API_URL}/api/music/lyrics?${params}`, { signal, headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error(response.status === 429 ? 'Lyrics are temporarily rate-limited.' : 'Lyrics could not be loaded right now.')
  return await response.json() as TrackLyrics
}
async function fetchAudiusTracks(query: string, genre: string | undefined, signal: AbortSignal, page: number): Promise<MusicTrack[]> {
  const params = new URLSearchParams({ app_name: 'KikiChat', limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) })
  if (AUDIUS_KEY) params.set('api_key', AUDIUS_KEY)
  if (query) params.set('query', query)
  if (genre) params.set('genre', genre)
  const endpoint = query ? 'tracks/search' : 'tracks/trending'
  const response = await fetch(`${AUDIUS_API}/${endpoint}?${params}`, { signal })
  if (!response.ok) throw new Error(`Audius request failed (${response.status}).`)
  const payload: unknown = await response.json()
  if (!payload || typeof payload !== 'object' || !('data' in payload)) {
    throw new Error('Audius returned an unexpected response.')
  }
  const data = payload.data
  if (!Array.isArray(data)) throw new Error('Audius returned an unexpected response.')
  return data.flatMap((value): MusicTrack[] => {
    if (!value || typeof value !== 'object') return []
    const track = value as Record<string, unknown>
    const user = track.user && typeof track.user === 'object' ? track.user as Record<string, unknown> : {}
    const artwork = track.artwork && typeof track.artwork === 'object' ? track.artwork as Record<string, unknown> : {}
    const id = track.id
    const title = track.title
    const duration = Number(track.duration)
    if ((typeof id !== 'string' && typeof id !== 'number') || typeof title !== 'string' || !title.trim() || !Number.isFinite(duration) || duration < 15) return []
    const trackId = String(id)
    const streamUrl = audiusStreamUrl(trackId)
    if (track.is_streamable === false) return []
    return [{
      id: `audius:${trackId}`,
      providerId: trackId,
      source: 'audius',
      title: title.trim(),
      artist: typeof user.name === 'string' && user.name.trim() ? user.name.trim() : 'Unknown artist',
      artworkUrl: typeof artwork['150x150'] === 'string' && /^https:\/\//i.test(artwork['150x150']) ? artwork['150x150'] : null,
      duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
      previewDuration: Number.isFinite(duration) && duration > 0 ? duration : 0,
      previewUrl: streamUrl,
      streamable: true,
    }]
  })
}

const RWANDAN_ARTISTS = ['Meddy', 'The Ben', 'Chriss Eazy', 'Element Eleeh', 'Bruce Melodie', 'Alyn Sano', 'Kenny Sol', 'Ish Kevin', 'Juno Kizigenza', 'Dany Nanone', 'King James', 'Davis D', 'Knowless', 'Yvan Buravan', 'Riderman']
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Round-robin, so every source shows up near the top. */
function interleave(lists: MusicTrack[][]) {
  const mixed: MusicTrack[] = []
  for (let i = 0; lists.some((list) => i < list.length); i++) for (const list of lists) if (list[i]) mixed.push(list[i])
  return mixed
}

async function fetchRwandanTracks(signal: AbortSignal, page: number) {
  const results = await Promise.allSettled(RWANDAN_ARTISTS.map(async (name) =>
    // Name searches also match other artists, so keep only this one.
    (await fetchDeezerTracks(`artist:"${name}"`, signal, page)).filter((t) => plain(t.artist).startsWith(plain(name)))))
  const found = results.flatMap((r) => r.status === 'fulfilled' ? [r.value] : [])
  if (!found.length) throw new Error('Could not load Rwandan tracks.')
  return interleave(found)
}

export async function fetchMusicTracks(query: string, filter: MusicFilter, signal: AbortSignal, page = 0, source: Source = 'all'): Promise<MusicSearchResult> {
  const category: { q?: string; genre?: string } = CATEGORIES[filter]
  const search = query.trim()
  const tasks: Promise<MusicTrack[]>[] = []
  if (!search && filter === 'Rwandan') tasks.push(fetchRwandanTracks(signal, page))
  else {
    if (source !== 'audius') tasks.push(fetchDeezerTracks(search || category.q || '', signal, page))
    // Without a search, Audius lists what is trending in the genre; categories it lacks are searched for.
    if (source !== 'deezer') tasks.push(fetchAudiusTracks(search || (category.genre ? '' : category.q ?? ''), search ? undefined : category.genre, signal, page))
  }
  const results = await Promise.allSettled(tasks)
  if (signal.aborted) throw new DOMException('Request aborted.', 'AbortError')
  const failures = results.flatMap((r) => r.status === 'rejected' ? [r.reason instanceof Error ? r.reason.message : 'A music provider is unavailable.'] : [])
  if (failures.length === results.length) throw new Error(failures.join(' '))
  const lists = results.flatMap((r) => r.status === 'fulfilled' ? [r.value] : [])
  const unique = new Map<string, MusicTrack>()
  for (const track of interleave(lists)) {
    const key = `${plain(track.title)}|${plain(track.artist)}`
    if (!unique.has(key)) unique.set(key, track)
  }
  // Filtering can leave a page short, so keep offering more while anything comes back.
  return { tracks: [...unique.values()], warning: failures.join(' '), more: lists.some((l) => l.length > 0) }
}

/** The audio itself, for the waveform and for mixing into a video. */
export async function fetchTrackBlob(track: MusicTrack, signal: AbortSignal): Promise<Blob> {
  const url = track.source === 'deezer' ? await freshAudioUrl(track.id, track.previewUrl, signal) : track.previewUrl
  const read = async (from: string) => {
    const response = await fetch(from, { signal })
    if (!response.ok) throw new Error('download failed')
    return response.blob()
  }
  try { return await read(url) } catch (error) {
    // Some preview hosts refuse direct downloads; our server fetches Deezer previews instead.
    if (signal.aborted || track.source !== 'deezer') throw error
    return read(`${API_URL}/api/music/preview/${encodeURIComponent(track.providerId)}`)
  }
}

/** Deezer preview links expire, so published posts ask for a new one. */
export async function freshAudioUrl(trackId: string, stored: string, signal: AbortSignal): Promise<string> {
  if (!trackId.startsWith('deezer:')) return stored
  try {
    const data = await fetchDeezerJsonp(`track/${encodeURIComponent(trackId.slice(7))}`, signal) as { preview?: string }
    return data.preview?.startsWith('https://') ? data.preview : stored
  } catch { return stored }
}
