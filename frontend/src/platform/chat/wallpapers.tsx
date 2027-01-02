import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, X } from 'lucide-react'
import { useToast } from '../../components/toast-context'
import { supabase } from '../../lib/supabase'
import './wallpapers.css'
import { WALLPAPERS, wallpaperName } from '../wallpaperLibrary'
export { WALLPAPERS } from '../wallpaperLibrary'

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
    let live = true
    const load = async () => {
      if (document.hidden) return
      const { data, error } = await supabase.from('chat_wallpapers').select('scope,wallpaper').eq('user_id', me)
      if (!error && live) keep(Object.fromEntries((data ?? []).map((r) => [r.scope, r.wallpaper])))
    }
    void load()
    document.addEventListener('visibilitychange', load)
    return () => { live = false; document.removeEventListener('visibilitychange', load) }
  }, [me, keep])

  const apply = async (wallpaper: string, everywhere: boolean) => {
    const scope = everywhere ? 'all' : peer
    const next = everywhere ? { all: wallpaper } : { ...choices, [peer]: wallpaper }
    const { error: saveError } = await supabase.from('chat_wallpapers').upsert({ user_id: me, scope, wallpaper })
    if (saveError) {
      toast('error', 'Wallpaper was not saved. Please try again.')
      throw saveError
    }

    // "All chats" also clears per-chat overrides in the database. Only update
    // local state after both database operations have succeeded.
    if (everywhere) {
      const { error: clearError } = await supabase.from('chat_wallpapers').delete().eq('user_id', me).neq('scope', 'all')
      if (clearError) {
        toast('error', 'Wallpaper was applied, but some chat-specific overrides could not be cleared.')
        throw clearError
      }
    }
    keep(next)
    toast('success', everywhere ? 'Applied to all chats.' : 'Applied to this chat.')
  }
  return { current: choices[peer] ?? choices.all ?? 'black', apply }
}

export function WallpaperPicker({ current, onApply, onClose }: { current: string; onApply: (id: string, everywhere: boolean) => Promise<void>; onClose: () => void }) {
  const [picked, setPicked] = useState(current)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setPicked(current) }, [current])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  const finish = async (everywhere: boolean) => {
    if (busy) return
    setBusy(true)
    try { await onApply(picked, everywhere); onClose() }
    catch { setBusy(false) }
  }
  return createPortal(
    <div className="wp-shade" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="wp" role="dialog" aria-modal="true" aria-label="Chat theme and wallpaper">
        <header><h2>Chat theme / wallpaper</h2><button autoFocus aria-label="Close" onClick={onClose} disabled={busy}><X size={20} /></button></header>
        <div className={`wp-preview wp-${picked}`} aria-label={`Preview of ${wallpaperName(picked)}`}>
          <span>Have you seen the new wallpapers?</span>
          <span className="mine">Yes, trying this one now ✨</span>
          <small>{wallpaperName(picked)}</small>
        </div>
        <div className="wp-grid">
          {WALLPAPERS.map(([id, name]) => (
            <button key={id} type="button" aria-pressed={picked === id} disabled={busy} onClick={() => { setPicked(id); setAsking(false) }}>
              <i className={`wp-${id}`}>{picked === id && <Check size={18} />}</i>{name}
            </button>
          ))}
        </div>
        <footer>
          {asking ? <>
            <button className="wp-main" disabled={busy} onClick={() => void finish(false)}>{busy ? 'Saving…' : 'Apply to this chat only'}</button>
            <button className="wp-main" disabled={busy} onClick={() => void finish(true)}>{busy ? 'Saving…' : 'Apply to all chats'}</button>
          </> : <>
            <button type="button" disabled={busy} onClick={() => { setPicked('black'); setAsking(true) }}>Reset to default</button>
            <button className="wp-main" disabled={busy} onClick={() => setAsking(true)}>Apply</button>
          </>}
        </footer>
      </div>
    </div>, document.body)
}
