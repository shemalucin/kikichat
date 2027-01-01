import useSWR from 'swr'
import { BarChart3 } from 'lucide-react'
import { adminFetcher } from '../api'
import type { AdminRole, Overview } from '../types'
import { EmptyState, ErrorBanner, LoadingState, PageTitle } from './shared'

export function AnalyticsPage({ token }: { token: string; role: AdminRole }) {
  const key = ['/admin/overview', token] as const
  const result = useSWR<Overview>(key, adminFetcher<Overview>, { revalidateOnFocus: false })
  return <>
    <PageTitle title="Analytics" description="The existing backend exposes aggregate counts only. Historical series, retention cohorts and downloadable reports are not fabricated here." />
    <ErrorBanner error={result.error} onRetry={() => void result.mutate()} />
    {result.isLoading && !result.data ? <LoadingState /> : !Object.keys(result.data ?? {}).length ? <section className="panel"><EmptyState title="Aggregate metrics unavailable" detail="The admin overview API did not return any metric rows." icon={BarChart3} /></section> : <section className="metric-grid">{Object.entries(result.data ?? {}).map(([label, value]) => <article className="metric-card" key={label}><div className="metric-top"><span>{label}</span><span className="metric-icon"><BarChart3 size={15} /></span></div><strong>{Number(value).toLocaleString()}</strong><small>Current aggregate · no historical series available</small></article>)}</section>}
    <section className="panel"><h2>Historical analytics unavailable</h2><p className="panel-description">The current API does not expose time-series, retention, creator performance or export endpoints. This page only displays the live aggregate values above.</p></section>
  </>
}
