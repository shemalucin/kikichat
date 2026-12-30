import { useCallback, useEffect, useState } from 'react'
import { Cloud, CloudOff, ExternalLink, ShieldCheck } from 'lucide-react'
import { API_URL } from '../config'
import '../auth/DriveOnboarding.css'
import { supabase } from '../lib/supabase'

type DriveStatus = { connected: boolean; email?: string }
type GoogleDriveConnectionProps = {
  variant?: 'settings' | 'onboarding'
  onContinue?: () => void
  onSkip?: () => void
}

export function GoogleDriveConnection({ variant = 'settings', onContinue, onSkip }: GoogleDriveConnectionProps) {
  const [status, setStatus] = useState<DriveStatus>({ connected: false })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const request = useCallback(async (path: string, method = 'GET') => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) throw new Error('Please sign in again.')
    const response = await fetch(API_URL + path, {
      method,
      headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body.message || body.error || 'Google Drive request failed.')
    return body
  }, [])

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const body = await request('/api/google-drive/status')
      setStatus({ connected: Boolean(body.connected), email: body.email || undefined })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not check Google Drive status.')
    } finally {
      setLoading(false)
    }
  }, [request])

  useEffect(() => { void refresh() }, [refresh])

  const connect = async () => {
    setBusy(true)
    setError('')
    try {
      const body = await request('/api/google-drive/connect', 'POST')
      if (!body.url) throw new Error('Google did not return a connection link.')
      window.location.assign(body.url)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start Google Drive connection.')
      setBusy(false)
    }
  }

  const disconnect = async () => {
    if (!window.confirm('Disconnect Google Drive from this KikiChat account?')) return
    setBusy(true)
    setError('')
    try {
      await request('/api/google-drive/connection', 'DELETE')
      setStatus({ connected: false })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not disconnect Google Drive.')
    } finally {
      setBusy(false)
    }
  }

  if (variant === 'onboarding') return (
    <div className="au-drive-card">
      <div className="au-drive-card-top">
        <span className="au-drive-icon"><Cloud size={28} /></span>
        <div>
          <strong>{status.connected ? 'Google Drive connected' : 'Your Google Drive'}</strong>
          <p>{status.connected ? 'Your Google account is linked to KikiChat.' : 'Connect your Google account to enable personal Drive backup features when available.'}</p>
          {status.connected && <small className="au-drive-email">{status.email || 'Google account connected'}</small>}
        </div>
      </div>
      <div className="au-drive-actions">
        {loading ? <span className="au-drive-checking">Checking connection…</span> : status.connected ? (
          <button type="button" className="au-drive-continue" onClick={onContinue}><ShieldCheck size={17} /> Continue to KikiChat</button>
        ) : (
          <button type="button" className="au-drive-connect" disabled={busy} onClick={() => void connect()}>
            <Cloud size={17} /> {busy ? 'Opening Google…' : 'Connect Google Drive'} <ExternalLink size={15} />
          </button>
        )}
        <button type="button" className="au-drive-skip" disabled={busy} onClick={onSkip}>Skip for now</button>
      </div>
      <p className="au-drive-privacy"><ShieldCheck size={15} /> You choose whether to connect. Google will show the permission request before KikiChat can access the limited files you create or open with the app.</p>
      {error && <p className="auth-error" role="alert">{error}</p>}
    </div>
  )

  return <div className="setting-list drive-connect-panel">
    <div className="setting-row">
      <span><strong>KikiChat media storage</strong><small>Photos and videos you upload are saved automatically to KikiChat Storage and linked to your account. Google Drive is optional.</small></span>
      <strong className="drive-active"><ShieldCheck size={17} /> Active</strong>
    </div>
    <div className="drive-connect-card">
      <div className="drive-connect-icon"><Cloud size={27} /></div>
      <div className="drive-connect-copy">
        <strong>Google Drive</strong>
        <p className="muted">{status.connected ? 'Your Google account is connected to KikiChat.' : 'Connect your own Google account if you want to enable personal Drive backup features.'}</p>
        {status.connected && <span className="drive-connected-email">{status.email || 'Google account connected'}</span>}
      </div>
      {loading ? <span className="muted">Checking…</span> : status.connected
        ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void disconnect()}><CloudOff size={16} /> Disconnect</button>
        : <button type="button" className="primary-button" disabled={busy} onClick={() => void connect()}>{busy ? 'Connecting…' : 'Connect Google Drive'} <ExternalLink size={15} /></button>}
    </div>
    <p className="muted drive-privacy-note">You choose whether to connect. KikiChat cannot access your Drive until you approve Google's permission screen. We request limited access to files created or opened with KikiChat, not your entire Drive.</p>
    {error && <p className="auth-error" role="alert">{error}</p>}
  </div>
}
