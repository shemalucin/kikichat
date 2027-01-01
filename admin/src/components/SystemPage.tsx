import useSWR from 'swr'
import { Activity, Database, Server } from 'lucide-react'
import { readHealth } from '../api'
import { ErrorBanner, LoadingState, PageTitle, StatusPill } from './shared'

export function SystemPage() {
  const health = useSWR('admin-system-health', readHealth, { revalidateOnFocus: false, refreshInterval: 60_000 })
  return <>
    <PageTitle title="System health" description="Signals from the current public backend health contract. The screen does not inspect or expose database secrets." />
    <ErrorBanner error={health.error} onRetry={() => void health.mutate()} />
    {health.isLoading && <LoadingState label="Checking health endpoints…" />}
    {health.data && <section className="content-grid">
      <article className="panel"><div className="panel-head"><div><h2>Backend process</h2><p>Health route response</p></div><StatusPill value={health.data.status} /></div><div className="health-row"><span className={health.data.ok ? 'health-state' : 'health-state is-bad'}><Server size={15} /></span><div><strong>HTTP {health.data.httpStatus || 'unreachable'}</strong><p>{health.data.message}</p></div></div></article>
      <article className="panel"><div className="panel-head"><div><h2>Database / auth</h2><p>Included by the backend health check</p></div><span className={health.data.ok ? 'health-state' : 'health-state is-bad'}><Database size={15} /></span></div><p className="panel-description">{health.data.ok ? 'The backend health check reports its configured dependencies as available.' : 'At least one dependency check is degraded. The service response is shown above; no direct SQL console or secret-bearing diagnostics are exposed.'}</p></article>
    </section>}
    <section className="panel"><div className="panel-head"><div><h2>Telemetry coverage</h2><p>Only signals the current API actually provides.</p></div><Activity size={16} color="var(--accent)" /></div><div className="mini-list"><div className="mini-row"><span>Backend health endpoint</span><strong>Available</strong></div><div className="mini-row"><span>Deployment version / recent errors</span><strong>Not exposed by API</strong></div><div className="mini-row"><span>Storage capacity / backup status</span><strong>Not exposed by API</strong></div><div className="mini-row"><span>AI latency / token usage</span><strong>Not exposed by API</strong></div></div></section>
  </>
}
