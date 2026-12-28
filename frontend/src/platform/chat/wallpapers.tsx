import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, X } from 'lucide-react'
import { useToast } from '../../components/toast-context'
import { supabase } from '../../lib/supabase'
import './wallpapers.css'

export const WALLPAPERS = [
  ['black', 'Default black'], ['graphite', 'Graphite'], ['midnight', 'Midnight'], ['forest', 'Deep forest'],
  ['plum', 'Plum dusk'], ['ember', 'Ember'], ['obsidian', 'Obsidian'], ['grid', 'Fine grid'],
  ['stars', 'Cosmic glow'], ['aurora', 'Aurora'], ['glass', 'Soft glass'], ['arcs', 'Quiet arcs'], ['dunes', 'Night dunes'],
] as const
const nameOf = (id: string) => WALLPAPERS.find((w) => w[0] === id)?.[1]

/** Saved choices: "all" is the default, a person's id overrides it for that chat. */
type Choices = Record<string, string>

export function useWallpaper(me: string, peer: string) {
  const toast = useToast()
  const key = `kikichat.wallpapers.${me}`
  const [choices, setChoices] = useState<Choices>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? '{}') as Choices } catch { return {} }
  })
  const keep = useCallback((next: Choices) => {
    setChoices(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* storage full or blocked */ }
  }, [key])

  // The database wins, so another device's choice shows up here.
  useEffect(() => {
    const load = async () => {
      if (document.hidden) return
      const { data, error } = await supabase.from('chat_wallpapers').select('scope,wallpaper').eq('user_id', me)
      if (!error) keep(Object.fromEntries(data.map((r) => [r.scope, r.wallpaper])))
    }
    void load()
    document.addEventListener('visibilitychange', load)
    return () => document.removeEventListener('visibilitychange', load)
  }, [me, peer, keep])

  const apply = async (wallpaper: string, everywhere: boolean) => {
    const scope = everywhere ? 'all' : peer
    keep(everywhere ? { all: wallpaper } : { ...choices, [peer]: wallpaper })
    let { error } = await supabase.from('chat_wallpapers').upsert({ user_id: me, scope, wallpaper })
    // "All chats" also clears the per-chat choices, so it really is every chat.
    if (!error && everywhere) error = (await supabase.from('chat_wallpapers').delete().eq('user_id', me).neq('scope', 'all')).error
    if (error) toast('error', 'Saved on this device, but it could not sync.')
    else toast('success', everywhere ? 'Applied to all chats.' : 'Applied to this chat.')
  }
  return { current: choices[peer] ?? choices.all ?? 'black', apply }
}

export function WallpaperPicker({ current, onApply, onClose }: { current: string; onApply: (id: string, everywhere: boolean) => void; onClose: () => void }) {
  const [picked, setPicked] = useState(current)
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  const finish = (everywhere: boolean) => { onApply(picked, everywhere); onClose() }
  return createPortal(
    <div className="wp-shade" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="wp" role="dialog" aria-modal="true" aria-label="Chat theme and wallpaper">
        <header><h2>Chat theme / wallpaper</h2><button autoFocus aria-label="Close" onClick={onClose}><X size={20} /></button></header>
        <div className={`wp-preview wp-${picked}`} aria-label={`Preview of ${nameOf(picked)}`}>
          <span>Have you seen the new wallpapers?</span>
          <span className="mine">Yes, trying this one now ✨</span>
          <small>{nameOf(picked)}</small>
        </div>
        <div className="wp-grid">
          {WALLPAPERS.map(([id, name]) => (
            <button key={id} aria-pressed={picked === id} onClick={() => { setPicked(id); setAsking(false) }}>
              <i className={`wp-${id}`}>{picked === id && <Check size={18} />}</i>{name}
            </button>
          ))}
        </div>
        <footer>
          {asking ? <>
            <button className="wp-main" onClick={() => finish(false)}>Apply to this chat only</button>
            <button className="wp-main" onClick={() => finish(true)}>Apply to all chats</button>
          </> : <>
            <button onClick={() => { setPicked('black'); setAsking(true) }}>Reset to default</button>
            <button className="wp-main" onClick={() => setAsking(true)}>Apply</button>
          </>}
        </footer>
      </div>
    </div>, document.body)
}
