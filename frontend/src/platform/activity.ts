import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'

let count = 0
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
/** Mark only the supplied notification rows as read and update the global badge immediately. */
export async function markActivityIdsRead(me: string, ids: string[]) {
  const unique = [...new Set(ids)]
  if (!unique.length) return true
  const { data, error } = await supabase.from('notifications').update({ read: true })
    .eq('recipient_id', me).eq('read', false).in('id', unique).select('id')
  if (error) return false
  const changed = data?.length ?? 0
  if (changed > 0) {
    latest++ // invalidate any older count request that could restore the previous badge
    count = Math.max(0, count - changed)
    paint()
    changes.forEach((listener) => listener())
  }
  return true
}

/** Mark every unread notification as read and clear the global badge immediately. */
export async function markAllActivityRead(me: string) {
  const { data, error } = await supabase.from('notifications').update({ read: true })
    .eq('recipient_id', me).eq('read', false).select('id')
  if (error) return false
  if ((data?.length ?? 0) > 0) {
    latest++
    count = 0
    paint()
    changes.forEach((listener) => listener())
  }
  return true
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
    window.addEventListener('pageshow', shown)
    void load()
    return () => {
      live = false; count = 0; known.clear(); paint()
      window.clearTimeout(wait); window.clearInterval(timer)
      document.removeEventListener('visibilitychange', shown)
      window.removeEventListener('pageshow', shown)
      void supabase.removeChannel(channel)
    }
  }, [me])
  return useSyncExternalStore(subscribe, () => count)
}
