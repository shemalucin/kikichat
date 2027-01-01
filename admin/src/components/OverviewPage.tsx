import useSWR from 'swr'
import { Activity, FileImage, MessageSquare, RefreshCw, Users } from 'lucide-react'
import { adminFetcher, readHealth } from '../api'
import type { AdminRole, Overview } from '../types'
import { EmptyState, ErrorBanner, LoadingState, PageTitle, StatusPill } from './shared'

const metricIcons = [Users, FileImage, MessageSquare, Activity]

export function OverviewPage({ token }: { token: string; role: AdminRole }) {
  const statsKey = ['/admin/overview', token] as const
  const stats = useSWR<Overview>(statsKey, adminFetcher<Overview>, { revalidateOnFocus: false })
  const health = useSWR('admin-backend-health', readHealth, { revalidateOnFocus: false, refreshInterval: 60_000 })
  const entries = Object.entries(stats.data ?? {})
  return (
    <>
      <PageTitle title="Platform overview" description="Live counts from the existing KikiChat administrative API. Values are not synthesized." action={<button className="button button-small button-ghost" onClick={() => { void stats.mutate(); void health.mutate() }}><RefreshCw size={13} /> Refresh</button>} />
      <ErrorBanner error={stats.error} onRetry={() => void stats.mutate()} />
      {stats.isLoading && <LoadingState />}
      {!stats.isLoading && !stats.error && entries.length === 0 && <EmptyState title="No overview metrics returned" detail="The backend returned an empty metrics response." />}
      {entries.length > 0 && <section className="metric-grid" aria-label="Platform metrics">
        {entries.map(([label, value], index) => {
          const Icon = metricIcons[index % metricIcons.length]
          return <article className="metric-card" key={label}><div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon size={15} /></span></div><strong>{Number(value).toLocaleString()}</strong><small>Source: live admin API</small></article>
        })}
      </section>}
      <section className="content-grid">
        <article className="panel">
          <div className="panel-head"><div><h2>Operational signals</h2><p>Checked against the existing backend health endpoint.</p></div><StatusPill value={health.data?.status ?? 'checking'} /></div>
          {health.isLoading && <LoadingState label="Checking backend health…" />}
          {health.error && <ErrorBanner error={health.error} onRetry={() => void health.mutate()} />}
          {health.data && <div className="health-row"><span className={health.data.ok ? 'health-state' : 'health-state is-bad'}><Activity size={15} /></span><div><strong>Backend health · HTTP {health.data.httpStatus || 'unreachable'}</strong><p>{health.data.message}</p></div></div>}
        </article>
        <article className="panel">
          <div className="panel-head"><div><h2>Scope notes</h2><p>What this console can safely do today.</p></div></div>
          <div className="mini-list"><div className="mini-row"><span>Role enforcement</span><strong>Server-side</strong></div><div className="mini-row"><span>Admin data source</span><strong>Existing API</strong></div><div className="mini-row"><span>Database scripts run</span><strong>No</strong></div></div>
        </article>
      </section>
    </>
  )
}
