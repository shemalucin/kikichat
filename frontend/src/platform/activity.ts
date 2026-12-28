import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'

let count = 0
let viewing = false
let latest = 0
const badge = new Set<() => void>()
const changes = new Set<() => void>()
/** Ids on screen or behind the badge. Delete events carry nothing but an id and cannot be filtered. */
const known = new Set<string>()

const subscribe = (l: () => void) => { badge.add(l); return () => { badge.delete(l) } }
const paint = () => badge.forEach((l) => l())
export const rememberActivity = (ids: string[]) => ids.forEach((id) => known.add(id))
/** Called whenever the notification list may have changed. */
export function onActivity(listener: () => void) {
  changes.add(listener)
  return () => { changes.delete(listener) }
}
/** While the Notifications page is in view, what arrives is being read and never counts. */
export function setViewingActivity(on: boolean) { viewing = on; paint() }

/** Clears the badge at once, then saves. Only marks what is as old as the newest row shown. */
export async function markActivityRead(me: string, upTo: string) {
  latest++ // a count requested before this must not bring the badge back
  count = 0
  paint()
  const { error } = await supabase.from('notifications').update({ read: true })
    .eq('recipient_id', me).eq('read', false).lte('created_at', upTo)
  return !error
}

/** Unread count for the Heart icon. Mounted once, app-wide: it owns the only live connection. */
export function useActivityBadge(me: string) {
  useEffect(() => {
    let live = true, wait = 0
    const load = async () => {
      const request = ++latest
      const { data, count: total, error } = await supabase.from('notifications')
        .select('id', { count: 'exact' }).eq('recipient_id', me).eq('read', false).limit(100)
      if (!live || request !== latest || error) return
      rememberActivity(data.map((row) => row.id as string))
      count = total ?? data.length
      paint()
    }
    // Several events usually arrive together (mark all read, a burst of likes).
    const soon = () => {
      window.clearTimeout(wait)
      wait = window.setTimeout(() => { void load(); changes.forEach((l) => l()) }, 200)
    }
    const mine = { schema: 'public', table: 'notifications', filter: `recipient_id=eq.${me}` }
    const channel = supabase.channel(`activity-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', ...mine }, soon)
      .on('postgres_changes', { event: 'UPDATE', ...mine }, soon)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'notifications' },
        ({ old }) => { if (known.has((old as { id: string }).id)) soon() })
      // Catches anything that happened while the connection was being made or was down.
      .subscribe((status) => { if (status === 'SUBSCRIBED') soon() })
    // Backup for networks that block the live connection.
    const timer = window.setInterval(() => { if (!document.hidden) soon() }, 30000)
    const shown = () => { paint(); if (!document.hidden) soon() }
    document.addEventListener('visibilitychange', shown)
    void load()
    return () => {
      live = false; count = 0; known.clear(); paint()
      window.clearTimeout(wait); window.clearInterval(timer)
      document.removeEventListener('visibilitychange', shown)
      void supabase.removeChannel(channel)
    }
  }, [me])
  return useSyncExternalStore(subscribe, () => (viewing && !document.hidden ? 0 : count))
}
