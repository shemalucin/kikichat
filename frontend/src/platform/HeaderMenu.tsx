import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, LayoutDashboard, LogOut, Menu, Settings, X } from 'lucide-react'
import { ADMIN_PANEL_URL } from '../config'
import { go } from './route'

export function HeaderMenu({ onLogout, admin = false }: { onLogout: () => void; admin?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    const close = () => setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    window.addEventListener('hashchange', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
      window.removeEventListener('hashchange', close)
    }
  }, [open])

  return (
    <div className="header-menu" ref={ref}>
      <button className="icon-button" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X size={21} /> : <Menu size={21} />}</button>
      <div className={`header-drop ${open ? 'open' : ''}`}>
        <button onClick={() => { setOpen(false); go('settings') }}><Settings size={18} /> Settings</button>
        {admin && <button onClick={() => { setOpen(false); go(window.location.hash.includes('#/admin') ? 'home' : 'admin') }}>{window.location.hash.includes('#/admin') ? <ArrowLeft size={18}/> : <LayoutDashboard size={18}/>} {window.location.hash.includes('#/admin') ? 'Go to Website' : 'Admin Panel'}</button>}
        {admin && ADMIN_PANEL_URL && <a href={ADMIN_PANEL_URL} target="_blank" rel="noreferrer" onClick={() => setOpen(false)} style={{ display: 'flex', alignItems: 'center', gap: 10 }}><LayoutDashboard size={18} /> Open Admin Panel</a>}
        <button className="danger" onClick={onLogout}><LogOut size={18} /> Log out</button>
      </div>
    </div>
  )
}
