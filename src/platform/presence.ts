import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'

let online = new Set<string>()
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useOnlineIds = () => useSyncExternalStore(subscribe, () => online)

/** Mounted once, app-wide: presence, last seen and delivery receipts. */
export function usePresence(me: string) {
  useEffect(() => {
    let room: ReturnType<typeof supabase.channel> | undefined
    const join = window.setTimeout(() => {
      const next = supabase.channel('online', { config: { presence: { key: me } } })
      room = next
      next.on('presence', { event: 'sync' }, () => { online = new Set(Object.keys(next.presenceState())); listeners.forEach((l) => l()) })
      .subscribe((status) => { if (status === 'SUBSCRIBED') void next.track({}) })
    }, 0)
    const deliver = () => { void supabase.rpc('mark_delivered').then() }
    const touch = () => { void supabase.rpc('touch_last_seen').then() }
    const inbox = supabase.channel(`inbox-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: m }) => { if (m.sender_id !== me) deliver() })
      .subscribe()
    deliver(); touch()
    const timer = window.setInterval(touch, 60000)
    document.addEventListener('visibilitychange', touch)
    return () => {
      window.clearInterval(timer); document.removeEventListener('visibilitychange', touch); touch()
      window.clearTimeout(join); if (room) void supabase.removeChannel(room); void supabase.removeChannel(inbox)
    }
  }, [me])
}
