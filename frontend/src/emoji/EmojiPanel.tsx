import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { Search, X } from 'lucide-react'
import { GifPanel } from './GifPanel'
import { CATEGORIES, findName, search, type Emoji } from './data'

const RECENT = 'kiki-emoji-recent'
const readRecent = (): string[] => { try { const v = JSON.parse(localStorage.getItem(RECENT) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
// Events from the picker must not reach the screen behind it (React passes them through portals).
const stop = (e: SyntheticEvent) => e.stopPropagation()

export default function EmojiPanel({ anchor, preview, note, onPick, onClose, onGif, inline = false }: {
  anchor: HTMLElement; preview: string; note: string; onPick: (char: string) => void; onClose: (refocus: boolean) => void; onGif?: (url:string)=>void; inline?:boolean
}) {
  const [mode,setMode]=useState<'emoji'|'gif'>('emoji')
  const [query, setQuery] = useState('')
  const [active, setActive] = useState('')
  const [hover, setHover] = useState<Emoji | null>(null)
  const [recent] = useState(() => readRecent().map((char) => ({ char, name: findName(char) })))
  const [place, setPlace] = useState<{ sheet: boolean; style: React.CSSProperties }>({ sheet: false, style: { visibility: 'hidden' } })
  const panel = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches)

  const sections = useMemo(() => {
    if (query.trim()) return [{ label: 'Results', icon: '', items: search(query) }]
    return recent.length ? [{ label: 'Recently used', icon: '🕘', items: recent }, ...CATEGORIES] : CATEGORIES
  }, [query, recent])

  useLayoutEffect(() => {
    const move = () => {
      const view = window.visualViewport
      if (window.innerWidth <= 600 && !inline) {
        // A bottom sheet that stays above the on-screen keyboard.
        const keyboard = view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0
        return setPlace({ sheet: true, style: { bottom: keyboard, maxHeight: (view?.height ?? window.innerHeight) - 24 } })
      }
      const r = anchor.getBoundingClientRect(), w = Math.min(360, window.innerWidth - 16), h = Math.min(360, (view?.height ?? window.innerHeight) - 16)
      const above = r.top - h - 8, below = r.bottom + 8
      const top = above >= 8 ? above : below + h <= window.innerHeight - 8 ? below : Math.max(8, window.innerHeight - h - 8)
      // Beside the button when there is no room above or below, so the field stays visible.
      const beside = above < 8 && below + h > window.innerHeight - 8
      let left = beside ? r.left - w - 8 : r.right - w
      if (left < 8) left = beside ? r.right + 8 : 8
      setPlace({ sheet: false, style: { top, left: Math.min(left, window.innerWidth - w - 8), width: w, height: h } })
    }
    move()
    window.addEventListener('resize', move); window.addEventListener('scroll', move, true)
    window.visualViewport?.addEventListener('resize', move)
    return () => { window.removeEventListener('resize', move); window.removeEventListener('scroll', move, true); window.visualViewport?.removeEventListener('resize', move) }
  }, [anchor, inline])

  const closer = useRef(onClose)
  closer.current = onClose
  useEffect(() => {
    const outside = (e: Event) => { const t = e.target as Node; if (!panel.current?.contains(t) && !anchor.contains(t)) closer.current(false) }
    const escape = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closer.current(true) } }
    // On phones the dimmed backdrop handles outside taps, so nothing behind gets pressed.
    if (!place.sheet) document.addEventListener('pointerdown', outside, true)
    window.addEventListener('keydown', escape, true)
    return () => { document.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', escape, true) }
  }, [anchor, place.sheet])

  const ready = place.style.visibility !== 'hidden'
  // No automatic focus on touch screens: it would open the keyboard over the emojis.
  useEffect(() => { if (ready && !touch) input.current?.focus() }, [ready, touch])

  const pick = (char: string) => {
    onPick(char)
    try { localStorage.setItem(RECENT, JSON.stringify([char, ...readRecent().filter((c) => c !== char)].slice(0, 24))) } catch { /* private browsing */ }
  }
  const jump = (label: string) => {
    setQuery(''); setActive(label)
    requestAnimationFrame(() => { const el = list.current?.querySelector<HTMLElement>(`[data-section="${label}"]`); if (el) list.current!.scrollTop = el.offsetTop })
  }
  const scrolled = () => {
    const top = list.current!.scrollTop + 8
    const current = [...list.current!.querySelectorAll<HTMLElement>('[data-section]')].filter((s) => s.offsetTop <= top).at(-1)
    if (current) setActive(current.dataset.section!)
  }
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation()
    if(mode==='gif')return
    const target = e.target as HTMLElement
    const buttons = [...list.current!.querySelectorAll<HTMLButtonElement>('button')]
    if (target === input.current) {
      if (e.key === 'ArrowDown') { e.preventDefault(); buttons[0]?.focus() }
      if (e.key === 'Enter') { e.preventDefault(); if (query.trim() && sections[0].items[0]) pick(sections[0].items[0].char) }
      return
    }
    const i = buttons.indexOf(target as HTMLButtonElement)
    const columns = Math.max(1, Math.floor((list.current!.clientWidth - 8) / buttons[0]?.offsetWidth || 1))
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[e.key]
    if (i < 0 || !step) return
    e.preventDefault()
    if (i + step < 0) input.current?.focus(); else buttons[Math.min(buttons.length - 1, i + step)].focus()
  }

  const found = sections.some((s) => s.items.length)
  return createPortal(
    <div className="ep-root" onClick={stop} onMouseDown={stop} onMouseUp={stop} onPointerDown={stop} onPointerUp={stop} onPointerMove={stop} onTouchStart={stop} onTouchEnd={stop}
      onKeyUp={stop} onFocus={stop} onBlur={stop} onSubmit={stop} onDragOver={stop} onDrop={stop} onChange={stop}>
      {place.sheet && <div className="ep-shade" onClick={() => onClose(false)} />}
      <div ref={panel} className={`ep ${place.sheet ? 'sheet' : ''}`} style={place.style} role="dialog" aria-label="GIF and emoji picker" onKeyDown={keys}>
        {place.sheet && <div className="ep-preview"><span>{preview || 'Your text appears here'}</span><button type="button" onClick={() => onClose(false)}>Done</button></div>}
        {onGif&&<nav className="ep-mode" aria-label="Picker type"><button type="button" aria-pressed={mode==='emoji'} onClick={()=>setMode('emoji')}>Emoji</button><button type="button" aria-pressed={mode==='gif'} onClick={()=>setMode('gif')}>GIFs</button><button type="button" aria-label="Close picker" onClick={()=>onClose(true)}><X size={18}/></button></nav>}
        {mode==='gif'&&onGif?<GifPanel onPick={gif=>onGif(gif.url)}/>:<>
        <div className="ep-search">
          <Search size={16} />
          <input ref={input} type="text" value={query} placeholder="Search emojis" aria-label="Search emojis" enterKeyHint="search" autoComplete="off"
            onChange={(e) => { setQuery(e.target.value); list.current!.scrollTop = 0 }} />
          {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); input.current?.focus() }}><X size={15} /></button>}
          {!place.sheet && <button type="button" aria-label="Close emoji picker" onClick={() => onClose(true)}><X size={17} /></button>}
        </div>
        <nav className="ep-tabs" aria-label="Emoji categories">
          {(recent.length ? [{ label: 'Recently used', icon: '🕘' }, ...CATEGORIES] : CATEGORIES).map((c) =>
            <button type="button" key={c.label} title={c.label} aria-label={c.label} aria-pressed={!query && (active || sections[0].label) === c.label} onClick={() => jump(c.label)}>{c.icon}</button>)}
        </nav>
        <div className="ep-list" ref={list} onScroll={scrolled}>
          {!found && <p>No emojis match “{query}”.</p>}
          {sections.map((s) => s.items.length > 0 && <section key={s.label} data-section={s.label}>
            <h4>{s.label}</h4>
            <div>{s.items.map((e) => <button type="button" key={e.char} aria-label={e.name || e.char} title={e.name}
              // Keeps focus where it is, so the phone keyboard does not flicker.
              onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => setHover(e)} onFocus={() => setHover(e)} onClick={() => pick(e.char)}>{e.char}</button>)}</div>
          </section>)}
        </div>
        </>}
        <footer role="status">{note || (hover ? <><b>{hover.char}</b> {hover.name}</> : 'Pick as many as you like')}</footer>
      </div>
    </div>, document.body)
}
