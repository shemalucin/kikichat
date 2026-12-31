import { useEffect, useState } from 'react'
import { freshAudioUrl } from '../music/catalog'
import type { Post } from './data'

export function useAudioUrl({ audio_track_id: id, audio_stream_url: stored }: Post) {
  const [found, setFound] = useState({ id: '', url: '' })
  useEffect(() => {
    if (!id || !stored) return
    const controller = new AbortController()
    void freshAudioUrl(id, stored, controller.signal).then((url) => { if (!controller.signal.aborted) setFound({ id, url }) })
    return () => controller.abort()
  }, [id, stored])
  return found.id === id ? found.url : ''
}
