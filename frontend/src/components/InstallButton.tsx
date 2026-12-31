import { useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Download } from 'lucide-react'
import { canPrompt, installed, promptInstall, subscribe } from '../pwa'
import './install.css'

function steps() {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)) return 'Tap the Share button, then “Add to Home Screen”.'
  if (/Android/.test(ua)) return 'Open the browser menu (⋮), then tap “Install app” or “Add to Home screen”.'
  if (/Edg|Chrome/.test(ua)) return 'Click the install icon in the address bar, or open the browser menu and choose to install KikiChat.'
  if (/Safari/.test(ua) && ua.includes('Macintosh')) return 'In the File menu, choose “Add to Dock”.'
  return 'This browser cannot install apps. Open KikiChat in Chrome or Edge.'
}

export function InstallButton() {
  const ready = useSyncExternalStore(subscribe, canPrompt)
  const [help, setHelp] = useState(false)
  if (installed()) return null
  return (
    <>
      <button type="button" className="install-btn" aria-label="Download App" onClick={() => (ready ? void promptInstall() : setHelp(true))}>
        <Download size={18} /><span>Download App</span>
      </button>
      {help && createPortal(
        <div className="install-help" role="dialog" aria-modal="true" aria-label="Install KikiChat" onClick={() => setHelp(false)}>
          <div><img src="/icon-192.png" alt="" width="72" height="72" /><b>Install KikiChat</b><p>{steps()}</p><button type="button">Got it</button></div>
        </div>, document.body)}
    </>
  )
}
