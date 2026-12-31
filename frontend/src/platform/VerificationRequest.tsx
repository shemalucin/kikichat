import { useCallback, useEffect, useState } from 'react'
import { API_URL } from '../config'
import { supabase } from '../lib/supabase'

type RequestRow = { id: string; kind: string; reason: string; status: 'pending' | 'approved' | 'rejected'; review_note: string; created_at: string }

export function VerificationRequest() {
  const [badges, setBadges] = useState<string[]>([])
  const [requests, setRequests] = useState<RequestRow[]>([])
  const [available, setAvailable] = useState(true)
  const [note, setNote] = useState('')
  const [category, setCategory] = useState('creator')
  const [knownAs, setKnownAs] = useState('')
  const [links, setLinks] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const call = useCallback(async (path: string, init?: RequestInit) => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) throw new Error('Please sign in again.')
    const response = await fetch(API_URL + '/api/verification' + path, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token, ...(init?.headers ?? {}) },
    })
    const body = await response.json().catch(() => null)
    if (!response.ok) throw new Error((body as { error?: { message?: string } } | null)?.error?.message || 'Verification is unavailable right now.')
    return body
  }, [])

  const load = useCallback(async () => {
    try {
      const result = await call('/me') as { badges?: string[]; requests?: RequestRow[]; available?: boolean }
      setBadges(result.badges ?? [])
      setRequests(result.requests ?? [])
      setAvailable(result.available !== false)
    } catch { setAvailable(false) }
  }, [call])
  useEffect(() => { void load() }, [load])

  const pending = requests.find((request) => request.status === 'pending')
  const submit = async () => {
    if (busy || note.trim().length < 10) return
    setBusy(true); setError(''); setNotice('')
    try {
      const linkList = links.split(/\s+/).map((link) => link.trim()).filter(Boolean).slice(0, 5)
      await call('/request', { method: 'POST', body: JSON.stringify({ kind: 'verified', reason: note.trim(), category, known_as: knownAs.trim(), links: linkList }) })
      setNote(''); setKnownAs(''); setLinks(''); setNotice('Your verification request was sent for review.')
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Your request could not be sent.')
    } finally { setBusy(false) }
  }

  if (!available) return null
  return (
    <div className="st-card st-form">
      <div className="st-card-copy">
        <strong>Verification</strong>
        <p className="muted">Request a blue verified badge. KikiChat reviews every application; approved badges appear on your profile and posts.</p>
      </div>
      {badges.length > 0 && (
        <div className="setting-row">
          <span>Your badges</span>
          <strong>{badges.map((kind) => kind === 'premium' ? 'KikiChat Premium' : kind === 'verified' ? 'Verified' : kind).join(' · ')}</strong>
        </div>
      )}
      {pending && <p className="muted" role="status">Your verification request is pending review. You&apos;ll get a notification when a moderator decides.</p>}
      {notice && <p className="muted" role="status">{notice}</p>}
      {error && <p className="st-error" role="alert">{error}</p>}
      {!pending && !badges.includes('verified') && (
        <>
          <label className="st-field">
            <span>Account category</span>
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="creator">Creator</option>
              <option value="public_figure">Public figure</option>
              <option value="brand">Brand or business</option>
              <option value="organization">Organization</option>
              <option value="journalist">Journalist or media</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="st-field">
            <span>Name you are known by (optional)</span>
            <input maxLength={120} value={knownAs} onChange={(event) => setKnownAs(event.target.value)} placeholder="Public or brand name" />
          </label>
          <label className="st-field">
            <span>Links that show who you are (optional, up to 5)</span>
            <textarea rows={2} maxLength={1500} value={links} onChange={(event) => setLinks(event.target.value)} placeholder="https://… one per line (official website, press, other profiles)" />
          </label>
          <label className="st-field">
            <span>Why should your account be verified?</span>
            <textarea rows={3} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Tell us who you are and why your account is notable (at least 10 characters)." />
          </label>
          <div className="st-form-foot">
            <button type="button" className="st-btn st-btn--primary" disabled={busy || note.trim().length < 10} onClick={() => void submit()}>{busy ? 'Sending…' : 'Request verification'}</button>
          </div>
        </>
      )}
      {requests.some((request) => request.status === 'rejected') && (
        <div className="setting-row">
          <span>Last decision</span>
          <strong>{(() => { const last = requests.find((request) => request.status === 'rejected'); return last ? `${new Date(last.created_at).toLocaleDateString()}${last.review_note ? ` · ${last.review_note}` : ''}` : '' })()}</strong>
        </div>
      )}
    </div>
  )
}
