import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'
import { onChange } from './data'

let counts: { person_id: string; unread: number }[] = []
let openPeer = ''
let total = 0
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** The conversation on screen never counts: its messages are being read right now. */
function recount() {
  total = counts.reduce((n, c) => n + (c.person_id === openPeer && !document.hidden ? 0 : Number(c.unread)), 0)
  listeners.forEach((l) => l())
}
export const setOpenChat = (peer: string) => { openPeer = peer; recount() }

/** Total unread messages for the Chat icon. Mounted once, app-wide. */
export function useUnreadTotal(me: string) {
  useEffect(() => {
    let live = true, wait = 0, latest = 0
    const load = async () => {
      const request = ++latest
      const { data } = await supabase.rpc('chat_inbox')
      // An older answer arriving late must not bring a cleared badge back.
      if (!live || request !== latest || !data) return
      counts = data as typeof counts
      recount()
    }
    const soon = () => { window.clearTimeout(wait); wait = window.setTimeout(() => void load(), 150) }
    const channel = supabase.channel(`unread-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, soon)
      .subscribe()
    const off = onChange(soon)
    // Backup for networks that block the live connection.
    const timer = window.setInterval(() => { if (!document.hidden) soon() }, 10000)
    document.addEventListener('visibilitychange', soon)
    window.addEventListener('pageshow', soon)
    void load()
    return () => {
      live = false; counts = []; recount(); off(); window.clearTimeout(wait); window.clearInterval(timer)
      document.removeEventListener('visibilitychange', soon); window.removeEventListener('pageshow', soon); void supabase.removeChannel(channel)
    }
  }, [me])
  return useSyncExternalStore(subscribe, () => total)
}
