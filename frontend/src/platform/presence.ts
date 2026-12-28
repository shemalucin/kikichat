import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'

let online = new Set<string>()
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
/** When each person was seen leaving, so their status is right before the database catches up. */
export const leftAt = new Map<string, number>()
export const useOnlineIds = () => useSyncExternalStore(subscribe, () => online)

/** Mounted once, app-wide: presence, last seen and delivery receipts. */
export function usePresence(me: string) {
  useEffect(() => {
    let room: ReturnType<typeof supabase.channel> | undefined
    let showActivity = false
    const startPresence = () => {
      if (room || !showActivity) return
      const next = supabase.channel('online', { config: { presence: { key: me } } })
      room = next
      next.on('presence', { event: 'sync' }, () => {
        const now = new Set(Object.keys(next.presenceState()))
        for (const id of online) if (!now.has(id)) leftAt.set(id, Date.now())
        online = now
        listeners.forEach((l) => l())
      }).subscribe((status) => { if (status === 'SUBSCRIBED' && showActivity) void next.track({}) })
    }
    const deliver = () => { void supabase.rpc('mark_delivered').then() }
    const touch = () => { if (showActivity) void supabase.rpc('touch_last_seen').then() }
    const join = window.setTimeout(() => {
      void supabase.from('user_settings').select('show_activity_status').eq('user_id', me).maybeSingle().then(({ data }) => {
        showActivity = data?.show_activity_status !== false
        startPresence()
        touch()
      })
    }, 0)
    const privacy = supabase.channel(`presence-privacy-${me}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'user_settings', filter: `user_id=eq.${me}` }, ({ new: settings }) => {
        const enabled = settings.show_activity_status !== false
        if (enabled === showActivity) return
        showActivity = enabled
        if (!enabled && room) {
          void supabase.removeChannel(room); room = undefined
          online = new Set([...online].filter((id) => id !== me))
          listeners.forEach((l) => l())
        } else if (enabled) startPresence()
        touch()
      }).subscribe()
    const inbox = supabase.channel(`inbox-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: m }) => { if (m.sender_id !== me) deliver() })
      .subscribe()
    deliver(); touch()
    const timer = window.setInterval(touch, 60000)
    document.addEventListener('visibilitychange', touch)
    return () => {
      window.clearInterval(timer); document.removeEventListener('visibilitychange', touch); touch()
      window.clearTimeout(join); if (room) void supabase.removeChannel(room)
      void supabase.removeChannel(privacy); void supabase.removeChannel(inbox)
    }
  }, [me])
}
