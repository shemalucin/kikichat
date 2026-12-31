export type MusicTrack = {
  id: string
  providerId: string
  source: 'audius' | 'deezer'
  title: string
  artist: string
  artworkUrl: string | null
  duration: number
  previewDuration: number
  previewUrl: string
  streamable: boolean
}

export type MusicFilter = 'All Trending' | 'Rwandan' | 'Mainstream (Deezer)' | 'Full Tracks & Remixes (Audius)' | 'Afrobeats' | 'Hip-Hop'
export type MusicSearchResult = { tracks: MusicTrack[]; warning: string }

const AUDIUS_API = 'https://api.audius.co/v1'
const DEEZER_API = 'https://api.deezer.com'

function audiusStreamUrl(trackId: string) {
  const params = new URLSearchParams({ app_name: 'KikiChat' })
  return `${AUDIUS_API}/tracks/${encodeURIComponent(trackId)}/stream?${params}`
}

function fetchDeezerJsonp(path: string, signal: AbortSignal): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Request aborted.', 'AbortError'))
    const callbackName = `kikichatDeezer_${crypto.randomUUID().replace(/-/g, '')}`
    const script = document.createElement('script')
    const params = new URLSearchParams({ output: 'jsonp', callback: callbackName })
    const cleanup = () => {
      window.clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
      script.remove()
      Reflect.deleteProperty(window, callbackName)
    }
    const abort = () => {
      cleanup()
      reject(new DOMException('Request aborted.', 'AbortError'))
    }
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error('Deezer request timed out.'))
    }, 12000)
    Object.defineProperty(window, callbackName, {
      configurable: true,
      value: (payload: unknown) => {
        cleanup()
        resolve(payload)
      },
    })
    script.onerror = () => {
      cleanup()
      reject(new Error('Could not connect to Deezer.'))
    }
    signal.addEventListener('abort', abort, { once: true })
    script.src = `${DEEZER_API}/${path}${path.includes('?') ? '&' : '?'}${params}`
    document.head.appendChild(script)
  })
}

async function fetchDeezerTracks(query: string, signal: AbortSignal): Promise<MusicTrack[]> {
  const params = new URLSearchParams({ limit: '20' })
  // "artist:Name" is used by the Rwandan feed.
  const endpoint = query.trim() ? 'search' : 'chart/0/tracks'
  if (query.trim()) params.set('q', query.trim())
  const payload = await fetchDeezerJsonp(`${endpoint}?${params}`, signal)
  if (!payload || typeof payload !== 'object' || !('data' in payload) || !Array.isArray(payload.data)) {
    throw new Error('Deezer returned an unexpected response.')
  }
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
      id: `deezer:${providerId}`,
      providerId,
      source: 'deezer',
      title: title.trim(),
      artist: typeof artist.name === 'string' && artist.name.trim() ? artist.name.trim() : 'Unknown artist',
      artworkUrl: typeof album.cover_medium === 'string' && /^https:\/\//i.test(album.cover_medium) ? album.cover_medium : null,
      duration: Number.isFinite(duration) && duration > 0 ? duration : 30,
      previewDuration: 30,
      previewUrl: preview,
      streamable: true,
    }]
  })
}

async function fetchAudiusTracks(query: string, genre: string, signal: AbortSignal): Promise<MusicTrack[]> {
  const params = new URLSearchParams({ app_name: 'KikiChat', limit: '15' })
  if (query.trim()) {
    params.set('query', query.trim())
    if (genre !== 'Trending') params.set('genre', genre)
  } else if (genre !== 'Trending') {
    params.set('genre', genre)
  }
  const endpoint = query.trim() ? 'tracks/search' : 'tracks/trending'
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

const RWANDAN_ARTISTS = ['Meddy', 'The Ben', 'Chriss Eazy', 'Element Eleeh', 'Bruce Melodie']
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Round-robin, so every source shows up near the top. */
function interleave(lists: MusicTrack[][]) {
  const mixed: MusicTrack[] = []
  for (let i = 0; lists.some((list) => i < list.length); i++) for (const list of lists) if (list[i]) mixed.push(list[i])
  return mixed
}

async function fetchRwandanTracks(signal: AbortSignal) {
  const results = await Promise.allSettled(RWANDAN_ARTISTS.map(async (name) =>
    // Name searches also match other artists, so keep only this one.
    (await fetchDeezerTracks(`artist:"${name}"`, signal)).filter((t) => plain(t.artist).startsWith(plain(name))).slice(0, 5)))
  const found = results.flatMap((r) => r.status === 'fulfilled' ? [r.value] : [])
  if (!found.length) throw new Error('Could not load Rwandan tracks.')
  return interleave(found)
}

export async function fetchMusicTracks(query: string, filter: MusicFilter, signal: AbortSignal): Promise<MusicSearchResult> {
  const genre = filter === 'Afrobeats' || filter === 'Hip-Hop' ? filter : 'Trending'
  const search = query.trim()
  const tasks: Promise<MusicTrack[]>[] = []
  if (!search && (filter === 'All Trending' || filter === 'Rwandan')) tasks.push(fetchRwandanTracks(signal))
  if (filter !== 'Full Tracks & Remixes (Audius)' && (search || filter !== 'Rwandan')) tasks.push(fetchDeezerTracks(search || (genre !== 'Trending' ? genre : ''), signal))
  if (filter !== 'Mainstream (Deezer)' && (search || filter !== 'Rwandan')) tasks.push(fetchAudiusTracks(search, genre, signal))
  const results = await Promise.allSettled(tasks)
  if (signal.aborted) throw new DOMException('Request aborted.', 'AbortError')
  const failures = results.flatMap((r) => r.status === 'rejected' ? [r.reason instanceof Error ? r.reason.message : 'A music provider is unavailable.'] : [])
  if (failures.length === results.length) throw new Error(failures.join(' '))
  const unique = new Map<string, MusicTrack>()
  for (const track of interleave(results.flatMap((r) => r.status === 'fulfilled' ? [r.value] : []))) {
    const key = `${plain(track.title)}|${plain(track.artist)}`
    if (!unique.has(key)) unique.set(key, track)
  }
  return { tracks: [...unique.values()], warning: failures.join(' ') }
}

/** Deezer preview links expire, so published posts ask for a new one. */
export async function freshAudioUrl(trackId: string, stored: string, signal: AbortSignal): Promise<string> {
  if (!trackId.startsWith('deezer:')) return stored
  try {
    const data = await fetchDeezerJsonp(`track/${encodeURIComponent(trackId.slice(7))}`, signal) as { preview?: string }
    return data.preview?.startsWith('https://') ? data.preview : stored
  } catch { return stored }
}
