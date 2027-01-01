import { useState } from 'react'
import useSWR from 'swr'
import { Flag } from 'lucide-react'
import { adminFetcher, request } from '../api'
import type { AdminRole, ReportRow } from '../types'
import { EmptyState, ErrorBanner, LoadingState, PageTitle, StatusPill } from './shared'

export function ReportsPage({ token }: { token: string; role: AdminRole }) {
  const [filter, setFilter] = useState('pending')
  const [notice, setNotice] = useState('')
  const key = ['/admin/reports', token] as const
  const reports = useSWR<ReportRow[]>(key, adminFetcher<ReportRow[]>, { revalidateOnFocus: false })
  const rows = (reports.data ?? []).filter((report) => filter === 'all' || report.status === filter)

  const review = async (report: ReportRow, status: 'reviewed' | 'actioned' | 'dismissed') => {
    if (status === 'actioned' && !window.confirm(`Apply the existing moderation action to this ${report.target_type}?`)) return
    try {
      await request(`/admin/reports/${report.id}`, token, { method: 'PATCH', body: JSON.stringify({ status }) })
      setNotice(`Report ${report.id} marked ${status}.`)
      await reports.mutate()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The report decision could not be saved.')
    }
  }

  return <>
    <PageTitle title="Reports & flags" description="Review member-submitted reports. Actioned reports use the backend’s existing moderation behavior and keep an audit record." action={<select className="select-field" aria-label="Filter reports" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="pending">Pending</option><option value="reviewed">Reviewed</option><option value="actioned">Actioned</option><option value="dismissed">Dismissed</option><option value="all">All</option></select>} />
    <ErrorBanner error={reports.error} onRetry={() => void reports.mutate()} />
    {notice && <p className="notice-line is-accent" role="status">{notice}</p>}
    <section className="panel">
      {reports.isLoading && !reports.data ? <LoadingState /> : rows.length === 0 ? <EmptyState title="No reports in this view" detail="There are no returned reports with the selected status." icon={Flag} /> : (
        <div className="table-wrap"><table><thead><tr><th>Target</th><th>Reason / details</th><th>Reporter</th><th>Status</th><th>Submitted</th><th>Decision</th></tr></thead><tbody>
          {rows.map((report) => <tr key={report.id}><td><strong>{report.target_type}</strong><small>{report.target_id}</small></td><td><strong>{report.reason}</strong>{report.details && <small>{report.details}</small>}</td><td><span className="cell-muted">{report.reporter_id}</span></td><td><StatusPill value={report.status} /></td><td>{new Date(report.created_at).toLocaleString()}</td><td>{report.status === 'pending' ? <div className="button-row"><button className="button button-small button-ghost" onClick={() => void review(report, 'reviewed')}>Mark reviewed</button><button className="button button-small button-accent" onClick={() => void review(report, 'actioned')}>Take action</button><button className="button button-small button-danger" onClick={() => void review(report, 'dismissed')}>Dismiss</button></div> : <span className="cell-muted">Decision recorded</span>}</td></tr>)}
        </tbody></table></div>
      )}
    </section>
  </>
}
