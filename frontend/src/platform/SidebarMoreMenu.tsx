import { useEffect, useRef, useState } from 'react'
import { Activity, Bookmark, CalendarClock, ChevronRight, CircleHelp, Globe2, Keyboard, LockKeyhole, LogOut, Menu, Moon, Palette, Settings, ShieldCheck, Sun, UserRoundPlus, BellRing, Flag } from 'lucide-react'
import { go } from './route'
import { getPrefs, setPrefs, usePrefs } from './prefs'

type Props = { onLogout: () => void }

export function SidebarMoreMenu({ onLogout }: Props) {
  const [open, setOpen] = useState(false)
  const [shortcuts, setShortcuts] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const prefs = usePrefs()
  const dark = prefs.theme !== 'light'

  useEffect(() => {
    if (!open && !shortcuts) return
    const outside = (event: PointerEvent) => {
      if (open && !ref.current?.contains(event.target as Node)) setOpen(false)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); setShortcuts(false) }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
    }
  }, [open, shortcuts])

  const visit = (page: string, arg = '') => { setOpen(false); go(page, arg) }
  const toggleTheme = () => setPrefs({ ...getPrefs(), theme: dark ? 'light' : 'dark' })

  return (
    <>
      <div className="sidebar-more" ref={ref}>
        {open && <div className="sidebar-more-popover" role="menu" aria-label="More options">
          <div className="sidebar-more-scroll">
            <div className="sidebar-more-heading">YOUR KIKICHAT</div>
            <button role="menuitem" onClick={() => visit('settings')}><Settings/> <span>Settings</span></button>
            <button role="menuitem" onClick={() => visit('profile', 'Liked')}><Activity/> <span>Your activity</span></button>
            <button role="menuitem" onClick={() => visit('profile', 'Saved')}><Bookmark/> <span>Saved</span></button>
            <div className="sidebar-more-theme">
              <span className="sidebar-more-label"><Palette/> Switch appearance</span>
              <button className="sidebar-theme-switch" role="switch" aria-checked={dark} aria-label="Switch dark or light appearance" onClick={toggleTheme}>
                {dark ? <Moon size={14}/> : <Sun size={14}/>}<span>{dark ? 'Dark' : 'Light'}</span><i/>
              </button>
            </div>
            <button role="menuitem" onClick={() => visit('drafts')}><CalendarClock/> <span>Scheduled content</span></button>
            <button role="menuitem" onClick={() => visit('settings', 'Help Center')}><Flag/> <span>Report a problem</span></button>
            <div className="sidebar-more-divider"/>
            <div className="sidebar-more-heading">PREFERENCES & SUPPORT</div>
            <button role="menuitem" onClick={() => visit('settings', 'Security')}><ShieldCheck/> <span>Privacy & Security Center</span><small>Account protection · 2FA</small></button>
            <button role="menuitem" onClick={() => visit('settings', 'Language')}><Globe2/> <span>Language / Region</span></button>
            <button role="menuitem" onClick={() => { setOpen(false); setShortcuts(true) }}><Keyboard/> <span>Keyboard shortcuts</span></button>
            <button role="menuitem" onClick={() => visit('settings', 'Notifications')}><BellRing/> <span>Notifications preferences</span></button>
            <button role="menuitem" onClick={() => visit('settings', 'Help Center')}><CircleHelp/> <span>Help Center & Updates</span></button>
            <div className="sidebar-more-divider"/>
            <button role="menuitem" onClick={() => { setOpen(false); onLogout() }}><UserRoundPlus/> <span>Switch accounts</span></button>
            <button role="menuitem" className="sidebar-more-logout" onClick={() => { setOpen(false); onLogout() }}><LogOut/> <span>Log out</span><ChevronRight className="sidebar-more-trailing"/></button>
          </div>
        </div>}
        <button className={`sidebar-more-trigger ${open ? 'is-open' : ''}`} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(value => !value)}>
          <Menu size={22}/><span>More</span>
        </button>
      </div>
      {shortcuts && <div className="sidebar-shortcuts-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShortcuts(false) }}>
        <section className="sidebar-shortcuts-modal" role="dialog" aria-modal="true" aria-labelledby="sidebar-shortcuts-title">
          <button className="sidebar-shortcuts-close" aria-label="Close shortcuts" onClick={() => setShortcuts(false)}>×</button>
          <h2 id="sidebar-shortcuts-title">Keyboard shortcuts</h2>
          <p>Quick ways to move around KikiChat.</p>
          <div><span>Go to Home</span><kbd>G</kbd><kbd>H</kbd></div>
          <div><span>Open Search</span><kbd>/</kbd></div>
          <div><span>Create a post</span><kbd>C</kbd></div>
          <div><span>Close menus and dialogs</span><kbd>Esc</kbd></div>
          <small>Shortcuts are a reference; navigation shortcuts can be enabled in a future update.</small>
        </section>
      </div>}
    </>
  )
}
