import { useState } from 'react'
import useSWR from 'swr'
import { Check, ShieldCheck, X } from 'lucide-react'
import { adminFetcher, request } from '../api'
import type { AdminRole } from '../types'
import { EmptyState, ErrorBanner, LoadingState, PageTitle, StatusPill } from './shared'

type ActionRequest = { id: string; action: string; recommendation: string; priority: string; evidence: Record<string, unknown>; target_user_id: string; created_at: string }

export function RequestsPage({ token }: { token: string; role: AdminRole }) {
  const [notice, setNotice] = useState('')
  const key = ['/admin/requests', token] as const
  const result = useSWR<ActionRequest[]>(key, adminFetcher<ActionRequest[]>, { revalidateOnFocus: false })

  const decide = async (item: ActionRequest, decision: 'approve' | 'reject') => {
    const label = decision === 'approve' ? 'apply the recommended account action' : 'reject this request'
    if (!window.confirm(`Confirm you want to ${label}?`)) return
    try {
      await request(`/admin/requests/${item.id}/${decision}`, token, { method: 'POST' })
      setNotice(decision === 'approve' ? 'Request approved and recorded.' : 'Request rejected and recorded.')
      await result.mutate()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The decision was not saved.')
    }
  }

  return <>
    <PageTitle title="AI action requests" description="AI suggestions are inert until a Super Administrator reviews and approves each request. Approval is audited by the backend." />
    <ErrorBanner error={result.error} onRetry={() => void result.mutate()} />
    {notice && <p className="notice-line is-accent" role="status">{notice}</p>}
    <section className="panel">
      {result.isLoading && !result.data ? <LoadingState /> : !result.data?.length ? <EmptyState title="No pending recommendations" detail="There are no AI account-action requests awaiting review." icon={ShieldCheck} /> : result.data.map((item) => (
        <article className="request-card" key={item.id}>
          <div className="panel-head"><StatusPill value={item.priority} /><span className="cell-muted">{new Date(item.created_at).toLocaleString()}</span></div>
          <h3>{item.action.replaceAll('_', ' ')} · {item.target_user_id}</h3>
          <p>{item.recommendation}</p>
          <details><summary>Review submitted evidence</summary><pre>{JSON.stringify(item.evidence, null, 2)}</pre></details>
          <div className="button-row"><button className="button button-small button-accent" onClick={() => void decide(item, 'approve')}><Check size={13} /> Approve action</button><button className="button button-small button-ghost" onClick={() => void decide(item, 'reject')}><X size={13} /> Reject</button></div>
        </article>
      ))}
    </section>
  </>
}
