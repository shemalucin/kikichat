import { useCallback, useEffect, useState } from 'react'
import { Cloud, CloudOff, ExternalLink, ShieldCheck } from 'lucide-react'
import { API_URL } from '../config'
import '../auth/DriveOnboarding.css'
import { supabase } from '../lib/supabase'

type DriveStatus = { connected: boolean; email?: string; failedBackups?: number; pendingBackups?: number }
type GoogleDriveConnectionProps = {
  variant?: 'settings' | 'onboarding'
  onContinue?: () => void
  onSkip?: () => void
}

export function GoogleDriveConnection({ variant = 'settings', onContinue, onSkip }: GoogleDriveConnectionProps) {
  const [status, setStatus] = useState<DriveStatus>({ connected: false })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [backfilling, setBackfilling] = useState(false)
  const [error, setError] = useState('')

  const request = useCallback(async (path: string, method = 'GET', payload?: unknown) => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) throw new Error('Please sign in again.')
    const response = await fetch(API_URL + path, {
      method,
      headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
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
      setStatus({ connected: Boolean(body.connected), email: body.email || undefined, failedBackups: Number(body.failedBackups || 0), pendingBackups: Number(body.pendingBackups || 0) })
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

  const retryFailedBackups = async () => {
    if (retrying || !status.connected) return
    setRetrying(true)
    setError('')
    try {
      const body = await request('/api/google-drive/backups/failed')
      const files = Array.isArray(body.files) ? body.files : []
      let failed = 0
      for (const file of files) {
        try { await request('/api/google-drive/backup', 'POST', file) }
        catch { failed++ }
      }
      await refresh()
      if (failed) setError(`${failed} backup(s) still could not be uploaded. Your originals remain in KikiChat Storage.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not retry the failed backups.')
    } finally {
      setRetrying(false)
    }
  }

  const backfillExistingMedia = async () => {
    if (backfilling || !status.connected) return
    if (!window.confirm('Queue existing media owned by this KikiChat account for backup to your connected Google Drive? This does not move or delete the originals.')) return
    setBackfilling(true)
    setError('')
    try {
      const result = await request('/api/google-drive/backups/backfill', 'POST', {})
      await refresh()
      window.alert(`Scanned ${Number(result.scanned || 0)} storage entries and queued ${Number(result.queued || 0)} new backup(s). They will upload in the background.${result.truncated ? ' The scan reached its safety limit; contact support to continue a larger archive.' : ''}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not queue existing media.')
    } finally {
      setBackfilling(false)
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
          <p>{status.connected ? 'New photos and videos will also be copied to your Google Drive. KikiChat Storage remains the primary copy.' : 'Connect your Google account to keep a second copy of new KikiChat uploads in your own Drive.'}</p>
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
      <p className="au-drive-privacy"><ShieldCheck size={15} /> You choose whether to connect. Google will show the permission request first. Without Drive, your uploads continue to save in KikiChat Storage.</p>
      {error && <p className="auth-error" role="alert">{error}</p>}
    </div>
  )

  return <div className="setting-list drive-connect-panel">
    <div className="setting-row">
      <span><strong>KikiChat media storage</strong><small>Supabase is the primary storage for every user. When Google Drive is connected, KikiChat also copies new uploads to the user's Drive.</small></span>
      <strong className="drive-active"><ShieldCheck size={17} /> Active</strong>
    </div>
    <div className="drive-connect-card">
      <div className="drive-connect-icon"><Cloud size={27} /></div>
      <div className="drive-connect-copy">
        <strong>Google Drive</strong>
        <p className="muted">{status.connected ? 'New uploads are copied to this Google Drive as a second backup.' : 'Connect your own Google account to back up new uploads. Your KikiChat Storage remains active either way.'}</p>
        {status.connected && <span className="drive-connected-email">{status.email || 'Google account connected'}</span>}
      </div>
      {loading ? <span className="muted">Checking…</span> : status.connected
        ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void disconnect()}><CloudOff size={16} /> Disconnect</button>
        : <button type="button" className="primary-button" disabled={busy} onClick={() => void connect()}>{busy ? 'Connecting…' : 'Connect Google Drive'} <ExternalLink size={15} /></button>}
    </div>
    {status.connected && <button type="button" className="secondary-button" disabled={busy || backfilling} onClick={() => void backfillExistingMedia()}>{backfilling ? 'Scanning existing media…' : 'Back up existing media'}</button>}
    {status.connected && Boolean(status.failedBackups) && <button type="button" className="secondary-button" disabled={busy || retrying} onClick={() => void retryFailedBackups()}>{retrying ? 'Retrying backups…' : `Retry ${status.failedBackups} failed backup(s)`}</button>}
    {status.connected && Boolean(status.pendingBackups) && <p className="muted">{status.pendingBackups} media file(s) are waiting for backup or retry. The original files remain available in KikiChat Storage.</p>}
    <p className="muted drive-privacy-note">You choose whether to connect. KikiChat cannot access your Drive until you approve Google's permission screen. We request limited access to files created or opened with KikiChat, not your entire Drive. Disconnecting stops future backups but does not delete copies already saved in your Drive. Deleting media from KikiChat also leaves its Drive backup as an independent recovery copy.</p>
    {error && <p className="auth-error" role="alert">{error}</p>}
  </div>
}
