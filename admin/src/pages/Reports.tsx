import { useState } from 'react'
import { Check, ShieldAlert, X } from 'lucide-react'
import { api } from '../api'
import { Badge, Empty, formatDateTime, Loading, Notice, number, PageHeader, Pagination, useLoad, useMutation } from '../ui'

type Report = {
  id: string; reporter_id: string; target_type: 'post' | 'comment' | 'story' | 'user'; target_id: string; reason: string; details: string
  status: string; created_at: string; reviewed_at: string | null
  reporter?: { id: string; username: string; full_name: string; avatar_url: string | null } | null
  target?: Record<string, unknown> | null
}
type AiRequest = { id: string; requester_id: string | null; target_user_id: string; action: string; recommendation: string; evidence: Record<string, unknown>; priority: string; created_at: string }

const statusTone = (status: string) => status === 'pending' ? 'warn' : status === 'actioned' ? 'good' : status === 'dismissed' ? 'neutral' : 'info'

function targetSummary(report: Report) {
  const target = report.target
  if (!target) return <span className="muted">The reported item no longer exists.</span>
  if (report.target_type === 'post') return <><span className="clamp-2" style={{ maxWidth: 420 }}>{String(target.caption || 'Untitled post')}</span><span className="sub">{String(target.media_type ?? 'post')} · {String(target.moderation_status ?? '')}</span></>
  if (report.target_type === 'comment') return <><span className="clamp-2" style={{ maxWidth: 420 }}>{String(target.body || '')}</span><span className="sub">comment · {String(target.moderation_status ?? '')}</span></>
  if (report.target_type === 'story') return <><span>{String(target.caption || 'Story')}</span><span className="sub">{String(target.media_type ?? '')} · {String(target.moderation_status ?? '')}</span></>
  return <><strong>{String(target.full_name || target.username || 'Member')}</strong><span className="sub">@{String(target.username ?? '')} · {String(target.account_status ?? '')}</span></>
}

export function ReportsPage() {
  const [tab, setTab] = useState<'reports' | 'ai'>('reports')
  const [status, setStatus] = useState('pending')
  const [page, setPage] = useState(1)
  const reports = useLoad(() => api<{ reports: Report[]; total: number; page: number; limit: number }>(`/api/admin/panel/reports?status=${status}&page=${page}&limit=20`), [status, page])
  const requests = useLoad(() => api<AiRequest[]>('/api/admin/panel/requests'), [])
  const mutation = useMutation()

  const decideReport = async (report: Report, next: 'reviewed' | 'dismissed' | 'actioned', action?: string) => {
    if (next === 'actioned' && !window.confirm(`Apply the moderation action to this reported ${report.target_type}?`)) return
    const ok = await mutation.run(`r-${report.id}`, () => api(`/api/admin/panel/reports/${report.id}`, { method: 'PATCH', body: { status: next, ...(action ? { action } : {}) } }), `Report #${report.id.slice(0, 8)} marked ${next}.`)
    if (ok) await reports.reload()
  }
  const decideRequest = async (request: AiRequest, decision: 'approve' | 'reject') => {
    if (decision === 'approve' && !window.confirm(`Approve the recommended action "${request.action}" for this account?`)) return
    const ok = await mutation.run(`q-${request.id}`, () => api(`/api/admin/panel/requests/${request.id}/${decision}`, { method: 'POST' }), `AI request ${decision === 'approve' ? 'approved and applied' : 'rejected'}.`)
    if (ok) await requests.reload()
  }

  return (
    <div className="page">
      <PageHeader title="Reports & Flagged Content" subtitle="Review what the KikiChat community reported — spam, harassment, impersonation and inappropriate content — and decide what happens next." />
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}
      <div className="tabs" role="tablist" aria-label="Reports sections">
        <button role="tab" aria-selected={tab === 'reports'} className={`tab ${tab === 'reports' ? 'active' : ''}`} onClick={() => setTab('reports')}>Community reports</button>
        <button role="tab" aria-selected={tab === 'ai'} className={`tab ${tab === 'ai' ? 'active' : ''}`} onClick={() => setTab('ai')}>AI action requests {requests.data?.length ? `(${requests.data.length})` : ''}</button>
      </div>

      {tab === 'reports' && (
        <section className="card">
          <div className="card-head">
            <div><h2>Community reports</h2><p>{reports.data ? number(reports.data.total) : '…'} reports for this filter</p></div>
            <div className="tabs" role="tablist" aria-label="Report status">
              {['pending', 'reviewed', 'actioned', 'dismissed', 'all'].map((value) => <button key={value} role="tab" aria-selected={status === value} className={`tab ${status === value ? 'active' : ''}`} onClick={() => { setStatus(value); setPage(1) }}>{value}</button>)}
            </div>
          </div>
          {reports.error && <div className="card-body"><Notice tone="bad">{reports.error}</Notice></div>}
          {reports.loading && !reports.data ? <Loading /> : !reports.data?.reports.length ? <Empty title="No reports here" text="Switch the filter to see other reports." /> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Reported item</th><th>Reason</th><th>Reported by</th><th>Submitted</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {reports.data.reports.map((report) => (
                    <tr key={report.id}>
                      <td><Badge tone="neutral">{report.target_type}</Badge> {targetSummary(report)}</td>
                      <td><strong style={{ textTransform: 'capitalize' }}>{report.reason}</strong>{report.details && <span className="sub clamp-2" style={{ maxWidth: 260 }}>{report.details}</span>}</td>
                      <td className="nowrap">@{report.reporter?.username ?? 'unknown'}</td>
                      <td className="nowrap muted">{formatDateTime(report.created_at)}</td>
                      <td><Badge tone={statusTone(report.status)}>{report.status}</Badge></td>
                      <td className="right nowrap">
                        {report.status === 'pending' && (
                          <span className="inline-actions" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" className="btn small" disabled={Boolean(mutation.busy)} onClick={() => void decideReport(report, 'reviewed')}>Reviewed</button>
                            {report.target_type === 'user' && <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void decideReport(report, 'actioned', 'suspend_user')}><ShieldAlert size={13} aria-hidden="true" /> Suspend</button>}
                            {report.target_type === 'user' && <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void decideReport(report, 'actioned', 'ban_user')}>Ban</button>}
                            {report.target_type !== 'user' && <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void decideReport(report, 'actioned', 'remove')}><ShieldAlert size={13} aria-hidden="true" /> Take action</button>}
                            <button type="button" className="btn small ghost" disabled={Boolean(mutation.busy)} onClick={() => void decideReport(report, 'dismissed')}>Dismiss</button>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {reports.data && <Pagination page={page} total={reports.data.total} limit={reports.data.limit} onPage={setPage} />}
        </section>
      )}

      {tab === 'ai' && (
        <section className="card">
          <div className="card-head"><div><h2>AI action requests</h2><p>Critical recommendations from automated moderation stay pending until a human approves them.</p></div></div>
          {requests.error && <div className="card-body"><Notice tone="bad">{requests.error}</Notice></div>}
          {requests.loading && !requests.data ? <Loading /> : !requests.data?.length ? <Empty title="No pending AI requests" /> : (
            <div className="card-body stack">
              {requests.data.map((request) => (
                <article className="card" key={request.id} style={{ background: 'var(--panel-2)' }}>
                  <div className="card-body stack">
                    <div className="spread">
                      <div className="row"><Badge tone={request.priority === 'high' ? 'bad' : 'neutral'}>{request.priority} priority</Badge><strong style={{ textTransform: 'uppercase', fontSize: 13 }}>{request.action}</strong><span className="muted small">target {request.target_user_id}</span></div>
                      <span className="muted small">{formatDateTime(request.created_at)}</span>
                    </div>
                    <p style={{ fontSize: 13, lineHeight: 1.55 }}>{request.recommendation}</p>
                    <details><summary className="muted small" style={{ cursor: 'pointer' }}>Review submitted evidence</summary><pre className="code" style={{ marginTop: 8 }}>{JSON.stringify(request.evidence, null, 2)}</pre></details>
                    <div className="inline-actions">
                      <button type="button" className="btn small good" disabled={Boolean(mutation.busy)} onClick={() => void decideRequest(request, 'approve')}><Check size={13} aria-hidden="true" /> Approve &amp; apply</button>
                      <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void decideRequest(request, 'reject')}><X size={13} aria-hidden="true" /> Reject</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
