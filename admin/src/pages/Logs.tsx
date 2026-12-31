import { useState } from 'react'
import { Search } from 'lucide-react'
import { api } from '../api'
import { Badge, Empty, formatDateTime, Loading, Notice, number, PageHeader, Pagination, useLoad } from '../ui'

type LogRow = { id: number; admin_id: string | null; action: string; target: string | null; details: Record<string, unknown>; ip: string | null; created_at: string; admin?: { email?: string | null; username?: string; full_name?: string } | null }

export function LogsPage() {
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const { data, loading, error } = useLoad(() => {
    const params = new URLSearchParams({ page: String(page), limit: '30' })
    if (query) params.set('query', query)
    if (action.trim()) params.set('action', action.trim())
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    return api<{ logs: LogRow[]; total: number; page: number; limit: number }>(`/api/admin/panel/logs?${params}`)
  }, [query, action, from, to, page])

  const applyFilters = (event: React.FormEvent) => { event.preventDefault(); setPage(1); setQuery(draft.trim()) }

  return (
    <div className="page">
      <PageHeader title="Activity Logs & Audit Trail" subtitle="Every administrative action is recorded: who did it, what they changed, which account or item it affected, when, and from which address." />
      {error && <Notice tone="bad">{error}</Notice>}
      <section className="card">
        <form className="toolbar" onSubmit={applyFilters}>
          <Search size={15} aria-hidden="true" className="muted" />
          <input className="input grow" placeholder="Search action or target" aria-label="Search audit logs" value={draft} onChange={(event) => setDraft(event.target.value)} />
          <input className="input" placeholder="Action (e.g. delete_user)" aria-label="Filter by action" value={action} onChange={(event) => setAction(event.target.value)} />
          <label className="field"><span>From</span><input className="input" type="date" value={from} onChange={(event) => setFrom(event.target.value ? new Date(event.target.value).toISOString() : '')} /></label>
          <label className="field"><span>To</span><input className="input" type="date" value={to} onChange={(event) => setTo(event.target.value ? new Date(new Date(event.target.value).getTime() + 86_400_000).toISOString() : '')} /></label>
          <button className="btn" type="submit">Apply</button>
        </form>
        {loading && !data ? <Loading /> : !data?.logs.length ? <Empty title="No audit entries" text="Administrative actions will appear here as they happen." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Administrator</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
              <tbody>
                {data.logs.map((log) => (
                  <tr key={log.id}>
                    <td className="nowrap muted">{formatDateTime(log.created_at)}</td>
                    <td className="nowrap">{log.admin ? <><strong>{log.admin.username || log.admin.email || 'Administrator'}</strong><span className="sub">{log.admin.email}</span></> : <span className="muted">System</span>}</td>
                    <td><Badge tone={/delete|ban|remove|suspend/.test(log.action) ? 'bad' : /create|add|grant|publish|approve/.test(log.action) ? 'good' : 'neutral'}>{log.action}</Badge></td>
                    <td className="mono">{log.target ?? '—'}</td>
                    <td>
                      {Object.keys(log.details ?? {}).length > 0 || log.ip ? (
                        <details><summary className="muted small" style={{ cursor: 'pointer' }}>View</summary><pre className="code" style={{ marginTop: 6 }}>{JSON.stringify({ ...(log.details ?? {}), ip: log.ip ?? undefined }, null, 2)}</pre></details>
                      ) : <span className="muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={page} total={data.total} limit={data.limit} onPage={setPage} />}
      </section>
      {data && <p className="muted small">Showing {number(data.logs.length)} of {number(data.total)} entries.</p>}
    </div>
  )
}
