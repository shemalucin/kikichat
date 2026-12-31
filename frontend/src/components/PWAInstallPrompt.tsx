import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'
import { canPrompt, installed, promptInstall, subscribe } from '../pwa'
import './PWAInstallPrompt.css'

export function PWAInstallPrompt() {
  const [available, setAvailable] = useState(() => canPrompt() && !installed())
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    return subscribe(() => setAvailable(canPrompt() && !installed()))
  }, [])

  const install = async () => {
    try {
      // promptInstall calls the browser prompt immediately from this user action.
      await promptInstall()
    } catch {
      setDismissed(true)
    } finally {
      setAvailable(false)
    }
  }

  if (!available || dismissed || installed()) return null

  return (
    <aside className="pwa-install-banner" aria-label="Install KikiChat" role="region">
      <span className="pwa-install-icon"><Download size={21} /></span>
      <div className="pwa-install-copy">
        <strong>Install KikiChat</strong>
        <p>Add KikiChat to your device for quick access and a more app-like experience.</p>
        <button className="pwa-install-action" type="button" onClick={() => { void install() }}>
          Install app
        </button>
      </div>
      <button
        className="pwa-install-dismiss"
        type="button"
        aria-label="Dismiss install message"
        onClick={() => setDismissed(true)}
      >
        <X size={17} />
      </button>
    </aside>
  )
}
