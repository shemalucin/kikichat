import { useState } from 'react'
import { BadgeCheck, Search } from 'lucide-react'
import { api, currentAdmin } from '../api'
import { Badge, Empty, Field, formatDate, Loading, Modal, Notice, PageHeader, Pagination, useLoad, useMutation } from '../ui'
import { VerificationReview } from './VerificationReview'

type Request = {
  id: string; user_id: string; kind: string; reason: string; status: string; review_note: string; reviewed_by: string | null
  reviewed_at: string | null; created_at: string; badges: string[]
  profiles?: { id: string; username: string; full_name: string; avatar_url: string | null } | null
}
type Users = { users: { id: string; username: string; full_name: string; badges: string[]; email?: string | null }[]; total: number; page: number; limit: number }

const statusTone = (status: string) => status === 'approved' ? 'good' : status === 'rejected' ? 'bad' : status === 'pending' ? 'warn' : 'neutral'

export function VerificationPage() {
  const [status, setStatus] = useState('pending')
  const [page, setPage] = useState(1)
  const { data, loading, error, reload } = useLoad(() => api<{ requests: Request[]; total: number; page: number; limit: number }>(`/api/admin/panel/verification?status=${status}&page=${page}&limit=20`), [status, page])
  const [decision, setDecision] = useState<{ request: Request; outcome: 'approved' | 'rejected' } | null>(null)
  const [reviewing, setReviewing] = useState<string | null>(null)
  const canReview = Boolean(currentAdmin()?.permissions.includes('verification:review'))
  const [note, setNote] = useState('')
  const mutation = useMutation()

  const [draft, setDraft] = useState('')
  const [found, setFound] = useState<Users['users']>([])
  const [person, setPerson] = useState<Users['users'][number] | null>(null)
  const [kind, setKind] = useState<'verified' | 'premium'>('verified')

  const search = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft.trim()) return
    try {
      const result = await api<Users>(`/api/admin/panel/users?limit=8&query=${encodeURIComponent(draft.trim())}`)
      setFound(result.users); setPerson(null)
      if (!result.users.length) mutation.setNotice('')
    } catch (caught) { mutation.setError(caught instanceof Error ? caught.message : 'Search failed.') }
  }

  const decide = async () => {
    if (!decision) return
    const ok = await mutation.run('decide', () => api(`/api/admin/panel/verification/${decision.request.id}`, { method: 'PATCH', body: { status: decision.outcome, note } }), `Request ${decision.outcome}.`)
    if (ok) { setDecision(null); setNote(''); await reload() }
  }

  const grant = async (action: 'grant' | 'revoke') => {
    if (!person) return
    const ok = await mutation.run('badge', () => api('/api/admin/panel/verification/badges', { method: 'POST', body: { user_id: person.id, kind, action } }), `${kind} badge ${action === 'grant' ? 'granted' : 'revoked'} for @${person.username}.`)
    if (ok) { setPerson(null); setFound([]); setDraft('') }
  }

  return (
    <div className="page">
      <PageHeader title="Verification Management" subtitle="Review verification applications and grant or revoke the blue verified badge and the orange KikiChat Premium badge." />
      {error && <Notice tone="bad">{error}</Notice>}
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}

      <section className="card">
        <div className="card-head">
          <div><h2>Verification requests</h2><p>Requests submitted by members from their account settings.</p></div>
          <div className="tabs" role="tablist" aria-label="Request status">
            {['pending', 'approved', 'rejected', 'all'].map((value) => (
              <button key={value} role="tab" aria-selected={status === value} className={`tab ${status === value ? 'active' : ''}`} onClick={() => { setStatus(value); setPage(1) }}>{value}</button>
            ))}
          </div>
        </div>
        {loading && !data ? <Loading /> : !data?.requests.length ? <Empty title="No verification requests" text="New applications will appear here for review." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Applicant</th><th>Badge</th><th>Reason</th><th>Requested</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.requests.map((request) => (
                  <tr key={request.id}>
                    <td>
                      <div className="cell-main">
                        {request.profiles?.avatar_url ? <img className="avatar" src={request.profiles.avatar_url} alt="" /> : <span className="avatar avatar-fallback">{(request.profiles?.full_name || request.profiles?.username || '?').slice(0, 1).toUpperCase()}</span>}
                        <div><strong>{request.profiles?.full_name || 'Member'}</strong><span className="sub">@{request.profiles?.username ?? request.user_id}</span></div>
                      </div>
                    </td>
                    <td><Badge tone={request.kind === 'premium' ? 'accent' : 'info'}>{request.kind}</Badge></td>
                    <td><span className="clamp-2" style={{ maxWidth: 320 }}>{request.reason}</span>{request.review_note && <span className="sub">Note: {request.review_note}</span>}</td>
                    <td className="nowrap muted">{formatDate(request.created_at)}</td>
                    <td><Badge tone={statusTone(request.status)}>{request.status}</Badge></td>
                    <td className="right nowrap">
                      <span className="inline-actions" style={{ justifyContent: 'flex-end' }}>
                        <button type="button" className="btn small" onClick={() => setReviewing(request.id)}>Review</button>
                        {request.status === 'pending' && canReview && (
                          <>
                            <button type="button" className="btn small good" onClick={() => setDecision({ request, outcome: 'approved' })}><BadgeCheck size={13} aria-hidden="true" /> Approve</button>
                            <button type="button" className="btn small danger" onClick={() => setDecision({ request, outcome: 'rejected' })}>Reject</button>
                          </>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={page} total={data.total} limit={data.limit} onPage={setPage} />}
      </section>

      <section className="card">
        <div className="card-head"><div><h2>Grant or revoke a badge directly</h2><p>Useful for trusted accounts that do not need to apply.</p></div></div>
        <div className="card-body stack">
          <form className="row" onSubmit={(event) => void search(event)}>
            <label className="row" style={{ flex: 1, minWidth: 220, gap: 6 }}><Search size={15} aria-hidden="true" className="muted" /><input className="input" placeholder="Username, name or email" aria-label="Find an account" value={draft} onChange={(event) => setDraft(event.target.value)} /></label>
            <select className="input" aria-label="Badge kind" value={kind} onChange={(event) => setKind(event.target.value as 'verified' | 'premium')}><option value="verified">Blue verified</option><option value="premium">Orange premium</option></select>
            <button className="btn" type="submit">Find</button>
          </form>
          {found.length > 0 && !person && <div className="inline-actions">{found.map((user) => <button key={user.id} type="button" className="btn small" onClick={() => setPerson(user)}>@{user.username} · {user.full_name || 'Member'}</button>)}</div>}
          {person && (
            <div className="spread">
              <div><strong>{person.full_name || person.username}</strong> <span className="muted">@{person.username}</span> <span className="muted small">{person.badges.length ? `current: ${person.badges.join(', ')}` : 'no badges yet'}</span></div>
              <div className="inline-actions">
                <button type="button" className="btn small good" disabled={Boolean(mutation.busy)} onClick={() => void grant('grant')}>Grant {kind}</button>
                <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void grant('revoke')}>Revoke {kind}</button>
              </div>
            </div>
          )}
        </div>
      </section>

      {reviewing && <VerificationReview id={reviewing} canReview={canReview} onClose={() => setReviewing(null)} onDecided={() => { mutation.setNotice('Decision saved and the applicant was notified.'); void reload() }} />}

      {decision && (
        <Modal title={decision.outcome === 'approved' ? 'Approve verification' : 'Reject verification'} onClose={() => setDecision(null)} footer={<><button className="btn" onClick={() => setDecision(null)}>Cancel</button><button className={`btn ${decision.outcome === 'approved' ? 'primary' : 'danger'}`} disabled={mutation.busy === 'decide'} onClick={() => void decide()}>{mutation.busy === 'decide' ? 'Saving…' : decision.outcome === 'approved' ? 'Approve & grant badge' : 'Reject request'}</button></>}>
          <p className="muted small">@{decision.request.profiles?.username} requested the <strong>{decision.request.kind}</strong> badge. {decision.outcome === 'approved' ? 'Approving adds the badge to their profile immediately.' : 'Rejecting leaves the account unchanged; the applicant is notified.'}</p>
          <Field label="Note for the applicant (optional)"><textarea className="input" maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Explain the decision…" /></Field>
        </Modal>
      )}
    </div>
  )
}
