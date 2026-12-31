import { useEffect, useRef, useState } from 'react'
import { CalendarClock, Check, ChevronLeft, ChevronRight, LogOut, Menu, Monitor, Moon, Palette, Settings, Sun, UserRoundPlus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { go } from './route'
import { getPrefs, setPrefs, usePrefs, type Prefs } from './prefs'

type Props = { onLogout: () => void }
const THEMES = [['dark', 'Dark', Moon], ['light', 'Light', Sun], ['system', 'Device', Monitor]] as const

export function SidebarMoreMenu({ onLogout }: Props) {
  const [open, setOpen] = useState(false)
  const [appearance, setAppearance] = useState(false)
  const [error, setError] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const prefs = usePrefs()
  const close = () => { setOpen(false); setAppearance(false); setError('') }

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key) }
  }, [open])

  const choose = async (theme: Prefs['theme']) => {
    setError('')
    setPrefs({ ...getPrefs(), theme })
    const { data } = await supabase.auth.getSession()
    if (!data.session) return
    const { error } = await supabase.from('user_settings').upsert({ user_id: data.session.user.id, theme })
    if (error) setError('Applied here, but not saved to your account.')
  }
  const visit = (page: string) => { close(); go(page) }
  const leave = () => { close(); onLogout() }

  return (
    <div className="sidebar-more" ref={ref}>
      {open && <div className="km-menu" role="dialog" aria-label="Menu">
        {appearance ? <>
          <button className="km-item km-back" onClick={() => setAppearance(false)}><ChevronLeft /> Appearance</button>
          <div className="km-themes" role="radiogroup" aria-label="Appearance">
            {THEMES.map(([value, label, Icon]) => (
              <button key={value} role="radio" aria-checked={prefs.theme === value} className="km-theme" onClick={() => void choose(value)}>
                <span className={`km-swatch ${value}`} />
                <Icon /> <span>{label}</span> {prefs.theme === value && <Check className="km-end" />}
              </button>
            ))}
          </div>
          {error && <p role="alert">{error}</p>}
        </> : <>
          <button className="km-item" onClick={() => visit('settings')}><Settings /> Settings</button>
          <button className="km-item" onClick={() => setAppearance(true)}><Palette /> Switch appearance <ChevronRight className="km-end" /></button>
          <button className="km-item" onClick={() => visit('drafts')}><CalendarClock /> Schedule content</button>
          <hr />
          <button className="km-item" onClick={leave}><UserRoundPlus /> Switch account</button>
          <button className="km-item" onClick={leave}><LogOut /> Log out</button>
        </>}
      </div>}
      <button className={`sidebar-more-trigger ${open ? 'is-open' : ''}`} aria-label="More options" aria-expanded={open} aria-haspopup="dialog" onClick={() => open ? close() : setOpen(true)}>
        <Menu size={22} /><span>More</span>
      </button>
    </div>
  )
}
