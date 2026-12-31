import { useState } from 'react'
import { History } from 'lucide-react'
import { api } from '../api'
import { Badge, Empty, Field, formatDateTime, Loading, Modal, Notice, number, Pagination, useLoad, useMutation } from '../ui'
import type { UserRow } from './AccountSafety'

type Appeal = {
  id: string; reference: string; user_id: string; email: string; account_status: string; message: string; status: string
  admin_response: string; reviewed_at: string | null; created_at: string
  profile: (UserRow & { suspended_until?: string | null }) | null
}

const tone = (status: string) => status === 'approved' ? 'good' : status === 'rejected' ? 'bad' : status === 'more_info' ? 'info' : 'warn'

export function AppealsPanel({ canWrite, onChanged, onHistory }: { canWrite: boolean; onChanged: () => void; onHistory: (user: UserRow) => void }) {
  const [status, setStatus] = useState('open')
  const [page, setPage] = useState(1)
  const { data, loading, error, reload } = useLoad(() => api<{ appeals: Appeal[]; total: number; limit: number }>(`/api/admin/panel/appeals?status=${status}&page=${page}&limit=20`), [status, page])
  const [deciding, setDeciding] = useState<Appeal | null>(null)
  const [notice, setNotice] = useState('')

  return (
    <section className="card">
      <div className="card-head">
        <div><h2>Account appeals</h2><p>Submitted from the public appeal page by members who cannot sign in. {data ? `${number(data.total)} for this filter.` : ''}</p></div>
        <select className="input" aria-label="Filter appeals" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
          <option value="open">Open</option><option value="pending">Pending</option><option value="more_info">More info requested</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All</option>
        </select>
      </div>
      {error && <div className="card-body"><Notice tone="bad">{error}</Notice></div>}
      {notice && <div className="card-body"><Notice tone="good">{notice}</Notice></div>}
      {loading && !data ? <Loading /> : !data?.appeals.length ? <Empty title="No appeals" text="Appeals from restricted members appear here." /> : (
        <div className="card-body stack">
          {data.appeals.map((appeal) => (
            <article key={appeal.id} className="card" style={{ background: 'var(--panel-2)' }}>
              <div className="card-body stack">
                <div className="spread">
                  <div className="inline-actions">
                    <strong>{appeal.reference}</strong>
                    <Badge tone={tone(appeal.status)}>{appeal.status.replace('_', ' ')}</Badge>
                    <span className="muted small">@{appeal.profile?.username ?? 'deleted'} · {appeal.email} · was {appeal.account_status.replace('_', ' ')}</span>
                  </div>
                  <span className="muted small">{formatDateTime(appeal.created_at)}</span>
                </div>
                {appeal.profile && <p className="muted small">Restriction reason: {appeal.profile.moderation_note || appeal.profile.shadow_ban_reason || 'none recorded'} · current status: {appeal.profile.account_status}{appeal.profile.shadow_banned ? ', shadowbanned' : ''}</p>}
                <p style={{ fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{appeal.message}</p>
                {appeal.admin_response && <Notice>Response sent: {appeal.admin_response}</Notice>}
                <div className="inline-actions">
                  {appeal.profile && <button type="button" className="btn small" onClick={() => onHistory(appeal.profile!)}><History size={13} aria-hidden="true" /> Moderation history</button>}
                  {canWrite && ['pending', 'more_info'].includes(appeal.status) && <button type="button" className="btn small primary" onClick={() => setDeciding(appeal)}>Decide</button>}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {data && <Pagination page={page} total={data.total} limit={data.limit} onPage={setPage} />}
      {deciding && <DecisionModal appeal={deciding} onClose={() => setDeciding(null)} onDone={(text) => { setNotice(text); void reload(); onChanged() }} />}
    </section>
  )
}

function DecisionModal({ appeal, onClose, onDone }: { appeal: Appeal; onClose: () => void; onDone: (notice: string) => void }) {
  const mutation = useMutation()
  const [status, setStatus] = useState<'approved' | 'rejected' | 'more_info'>('approved')
  const [response, setResponse] = useState('')
  const [restore, setRestore] = useState(true)

  const save = async () => {
    let result: { restored: boolean; emailed: boolean } | null = null
    const ok = await mutation.run('decide', async () => { result = await api(`/api/admin/panel/appeals/${appeal.id}`, { method: 'PATCH', body: { status, response, restore } }) })
    if (!ok || !result) return
    const { restored, emailed } = result as { restored: boolean; emailed: boolean }
    onDone(`Appeal ${appeal.reference} ${status.replace('_', ' ')}${restored ? ' and the account was restored' : ''}. ${emailed ? 'The member was emailed.' : 'The email could not be sent; the member can still track the appeal.'}`)
    onClose()
  }

  return (
    <Modal title={`Decide appeal ${appeal.reference}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className={`btn ${status === 'rejected' ? 'danger' : 'primary'}`} disabled={Boolean(mutation.busy) || (status !== 'approved' && !response.trim())} onClick={() => void save()}>{mutation.busy ? 'Saving…' : 'Save decision'}</button></>}>
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      <Field label="Decision">
        <select className="input" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
          <option value="approved">Approve appeal</option><option value="more_info">Ask for more information</option><option value="rejected">Reject appeal</option>
        </select>
      </Field>
      {status === 'approved' && (
        <label className="switch"><input type="checkbox" checked={restore} onChange={(event) => setRestore(event.target.checked)} /><span className="track" aria-hidden="true" />Restore the account (lift suspension, ban and shadowban)</label>
      )}
      <Field label={status === 'approved' ? 'Message to the member (optional)' : 'Message to the member (required)'} hint="Emailed to the member and shown on the appeal tracking page.">
        <textarea className="input" maxLength={2000} value={response} onChange={(event) => setResponse(event.target.value)} placeholder="Explain the decision or what you need from them…" />
      </Field>
    </Modal>
  )
}
