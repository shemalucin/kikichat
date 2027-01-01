import useSWR from 'swr'
import { ScrollText } from 'lucide-react'
import { adminFetcher } from '../api'
import type { AdminRole, AuditLog } from '../types'
import { EmptyState, ErrorBanner, LoadingState, PageTitle } from './shared'

export function ActivityPage({ token }: { token: string; role: AdminRole }) {
  const key = ['/admin/logs', token] as const
  const logs = useSWR<AuditLog[]>(key, adminFetcher<AuditLog[]>, { revalidateOnFocus: false })
  return <>
    <PageTitle title="Audit trail" description="Recent administrative actions returned by the append-oriented audit table. Entries are read-only in this console." />
    <ErrorBanner error={logs.error} onRetry={() => void logs.mutate()} />
    <section className="panel">
      {logs.isLoading && !logs.data ? <LoadingState /> : !logs.data?.length ? <EmptyState title="No audit entries returned" detail="No rows were returned by the existing audit endpoint." icon={ScrollText} /> : <div className="table-wrap"><table><thead><tr><th>Action</th><th>Target</th><th>Administrator</th><th>Time</th></tr></thead><tbody>{logs.data.map((entry) => <tr key={entry.id}><td><strong>{entry.action.replaceAll('_', ' ')}</strong></td><td>{entry.target || '—'}</td><td><span className="cell-muted">{entry.admin_id || 'System / removed account'}</span></td><td>{new Date(entry.created_at).toLocaleString()}</td></tr>)}</tbody></table></div>}
    </section>
  </>
}
