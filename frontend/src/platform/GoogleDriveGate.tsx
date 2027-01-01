import { useEffect, useState } from 'react'
import { CheckCircle2, Cloud, ExternalLink, LoaderCircle, ShieldCheck, X } from 'lucide-react'
import { getGoogleDriveConnectUrl, getGoogleDriveStatus, type GoogleDriveStatus } from './driveMedia'
import './drive-media.css'

/**
 * Blocks media creation until this signed-in KikiChat account has connected
 * the Google account with the exact same verified email address.
 */
export function GoogleDriveGate({ enabled, onCancel }: { enabled: boolean; onCancel: () => void }) {
  const [status, setStatus] = useState<GoogleDriveStatus | null>(null)
  const [checking, setChecking] = useState(true)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState('')
  const [callbackMessage, setCallbackMessage] = useState('')

  useEffect(() => {
    if (!enabled) return
    let live = true
    const url = new URL(window.location.href)
    const callback = url.searchParams.get('drive')
    if (callback) {
      if (callback === 'account_mismatch') {
        setCallbackMessage('That Google email does not match the email used for your KikiChat account. Choose the same email and try again.')
      } else if (callback === 'cancelled') {
        setCallbackMessage('Google Drive was not connected. Connect it to continue uploading media.')
      } else if (callback === 'error') {
        setCallbackMessage('Google Drive could not finish connecting. Please try again.')
      } else if (callback === 'connected') {
        setCallbackMessage('Google Drive connected. Checking your account…')
      }
      url.searchParams.delete('drive')
      window.history.replaceState(window.history.state, '', url.toString())
    }
    setChecking(true)
    setError('')
    void getGoogleDriveStatus()
      .then((next) => { if (live) setStatus(next) })
      .catch((caught) => { if (live) setError((caught as Error).message || 'Could not check Google Drive.') })
      .finally(() => { if (live) setChecking(false) })
    return () => { live = false }
  }, [enabled])

  if (!enabled || status?.connected) return null

  const connect = async () => {
    setConnecting(true)
    setError('')
    try {
      const url = await getGoogleDriveConnectUrl(window.location.hash || '#/home')
      window.location.assign(url)
    } catch (caught) {
      setError((caught as Error).message || 'Could not open Google Drive.')
      setConnecting(false)
    }
  }

  const unavailable = !checking && status?.configured === false

  return (
    <div className="drive-gate-backdrop" role="presentation">
      <section className="drive-gate" role="dialog" aria-modal="true" aria-labelledby="drive-gate-title">
        <button type="button" className="drive-gate-close" aria-label="Cancel media creation" onClick={onCancel}><X size={19} /></button>
        <span className="drive-gate-icon"><Cloud size={30} /></span>
        <span className="drive-gate-kicker">KIKICHAT MEDIA STORAGE</span>
        <h2 id="drive-gate-title">{checking ? 'Checking Google Drive…' : unavailable ? 'Google Drive is not configured' : 'Connect Google Drive first'}</h2>
        <p className="drive-gate-copy">
          {checking
            ? 'Checking the Google Drive connection for your signed-in account.'
            : unavailable
              ? 'The site administrator must finish the Google Drive connection setup before photo and video uploads can be used.'
              : 'Before you upload a photo or video for a post or story, connect the Google account that uses the same email address as your KikiChat login.'}
        </p>
        {status?.accountEmail && (
          <div className="drive-gate-account">
            <span>KikiChat login email</span>
            <strong>{status.accountEmail}</strong>
          </div>
        )}
        {callbackMessage && <p className="drive-gate-notice" role="status">{callbackMessage}</p>}
        {error && <p className="drive-gate-error" role="alert">{error}</p>}
        {!checking && !unavailable && status?.accountEmail && (
          <div className="drive-gate-security">
            <ShieldCheck size={17} />
            <span>Choose <strong>{status.accountEmail}</strong> on Google. Other Google accounts will be rejected.</span>
          </div>
        )}
        {!checking && unavailable && (
          <div className="drive-gate-security">
            <CheckCircle2 size={17} />
            <span>Your media will be stored in Google Drive, not sent as an email attachment. Email is only used to verify account ownership.</span>
          </div>
        )}
        <div className="drive-gate-actions">
          <button type="button" className="drive-gate-secondary" onClick={onCancel}>Not now</button>
          <button type="button" className="drive-gate-primary" disabled={checking || unavailable || connecting} onClick={() => void connect()}>
            {connecting ? <LoaderCircle size={17} className="drive-gate-spin" /> : <ExternalLink size={17} />}
            {connecting ? 'Opening Google…' : 'Connect Google Drive'}
          </button>
        </div>
        <p className="drive-gate-footnote">New post and story media is saved to a private <strong>KikiChat Media</strong> folder in your Drive. Public visibility is handled by KikiChat when you publish.</p>
      </section>
    </div>
  )
}
