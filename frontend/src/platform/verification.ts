import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'

export type BadgeTier = 'blue' | 'white'

// Names appear many times per screen, so lookups are cached and batched into one query.
const STALE_MS = 60_000
const cache = new Map<string, { tier: BadgeTier | null; at: number }>()
const pending = new Set<string>()
const queued = new Set<string>()
const mounted = new Map<string, number>()
const listeners = new Set<() => void>()
let scheduled = false

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
const emit = () => listeners.forEach((listener) => listener())

function request(userId: string) {
  if (pending.has(userId)) return
  pending.add(userId)
  queued.add(userId)
  if (scheduled) return
  scheduled = true
  setTimeout(flush, 20)
}

async function flush() {
  scheduled = false
  const ids = [...queued]
  queued.clear()
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100)
    const { data, error } = await supabase.from('verified_badges').select('user_id,kind')
      .in('user_id', chunk).in('kind', ['blue', 'white'])
    chunk.forEach((id) => pending.delete(id))
    // On failure keep whatever we knew; the next mount or focus retries.
    if (error) continue
    chunk.forEach((id) => cache.set(id, { tier: (data?.find((row) => row.user_id === id)?.kind as BadgeTier) ?? null, at: Date.now() }))
    emit()
  }
}

/** Call after changing someone's badge so every copy on screen updates. */
export function setCachedBadge(userId: string, tier: BadgeTier | null) {
  cache.set(userId, { tier, at: Date.now() })
  emit()
}

if (typeof window !== 'undefined') {
  window.addEventListener('focus', () => {
    mounted.forEach((_, id) => { if (Date.now() - (cache.get(id)?.at ?? 0) > STALE_MS) request(id) })
  })
}

export function useBadge(userId?: string | null): BadgeTier | null {
  const tier = useSyncExternalStore(subscribe, () => (userId ? cache.get(userId)?.tier ?? null : null), () => null)
  useEffect(() => {
    if (!userId) return
    mounted.set(userId, (mounted.get(userId) ?? 0) + 1)
    if (Date.now() - (cache.get(userId)?.at ?? 0) > STALE_MS) request(userId)
    return () => {
      const left = (mounted.get(userId) ?? 1) - 1
      if (left) mounted.set(userId, left)
      else mounted.delete(userId)
    }
  }, [userId])
  return tier
}
