import { useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { api, download } from '../api'
import { Badge, Empty, formatDateTime, Loading, Notice, number, PageHeader, StatCard, timeAgo, useLoad, useMutation } from '../ui'

type SystemData = {
  server: { node: string; platform: string; pid: number; uptime_seconds: number; memory: { rss_mb: number; heap_used_mb: number; heap_total_mb: number }; load_average: number[]; cpu_count: number; total_memory_mb: number; free_memory_mb: number; env: string }
  checks: { database_reachable: boolean; supabase_auth_reachable: boolean; moderation_backlog: number }
  database: { error?: string; database_bytes?: number; connections?: number; active_connections?: number; largest_tables?: { table: string; bytes: number; rows: number }[]; checked_at?: string }
  errors: { at: string; status: number; code: string; message: string; method?: string; path?: string }[]
  backup: { last_export_at: string | null; last_export: Record<string, unknown> | null; scopes: string[] }
}

const mb = (bytes?: number) => `${(Number(bytes ?? 0) / 1048576).toFixed(1)} MB`
const uptime = (seconds: number) => {
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.floor((seconds % 3600) / 60)
  return d ? `${d}d ${h}h ${m}m` : h ? `${h}h ${m}m` : `${m}m`
}

export function SystemPage() {
  const { data, loading, error, reload } = useLoad(() => api<SystemData>('/api/admin/panel/system'), [])
  const mutation = useMutation()
  const [scope, setScope] = useState('core')

  const exportBackup = async () => {
    await mutation.run('backup', () => download(`/api/admin/panel/system/backup?scope=${scope}&download=1`, `kikichat-${scope}-backup.json`), 'Backup export downloaded.')
    await reload()
  }

  return (
    <div className="page">
      <PageHeader title="Backup & Database Health" subtitle="Monitor the API server, the Supabase database, application errors and exports. For full database backups and point-in-time recovery, use Supabase Database > Backups.">
        <button type="button" className="btn" onClick={() => void mutation.run('refresh', reload)} disabled={mutation.busy === 'refresh'}><RefreshCw size={15} aria-hidden="true" /> Refresh</button>
      </PageHeader>
      {error && <Notice tone="bad">{error}</Notice>}
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}
      {loading && !data ? <Loading /> : data && (
        <>
          <div className="stat-grid">
            <StatCard label="API server" value={data.checks.database_reachable ? 'Online' : 'Degraded'} tone={data.checks.database_reachable ? 'good' : 'bad'} hint={`Node ${data.server.node} · ${data.server.env}`} />
            <StatCard label="Database" value={data.database.database_bytes ? mb(data.database.database_bytes) : 'Unknown'} tone={data.checks.database_reachable ? 'good' : 'bad'} hint={data.database.connections !== undefined ? `${number(data.database.connections)} connections · ${number(data.database.active_connections)} active` : 'Health RPC unavailable'} />
            <StatCard label="Memory used" value={`${data.server.memory.rss_mb} MB`} hint={`Heap ${data.server.memory.heap_used_mb} / ${data.server.memory.heap_total_mb} MB`} />
            <StatCard label="Uptime" value={uptime(data.server.uptime_seconds)} hint={`${data.server.cpu_count} CPUs · load ${data.server.load_average.join(' / ')}`} />
          </div>

          <div className="split">
            <section className="card">
              <div className="card-head"><div><h2>Backup & recovery</h2><p>Download a consistent JSON export of selected tables straight from the database.</p></div></div>
              <div className="card-body stack">
                <div className="row">
                  <label className="field" style={{ flex: 1 }}><span>What to export</span>
                    <select className="input" value={scope} onChange={(event) => setScope(event.target.value)}>
                      <option value="core">Core — profiles, admins, settings, tickets</option>
                      <option value="content">Content — posts, comments, stories, likes, reports</option>
                      <option value="all">Everything (including messages and ledgers)</option>
                    </select>
                  </label>
                  <button type="button" className="btn primary" style={{ alignSelf: 'flex-end' }} disabled={mutation.busy === 'backup'} onClick={() => void exportBackup()}><Download size={15} aria-hidden="true" /> {mutation.busy === 'backup' ? 'Preparing…' : 'Download backup'}</button>
                </div>
                <p className="muted small">Last export: {data.backup.last_export_at ? `${formatDateTime(data.backup.last_export_at)} (${timeAgo(data.backup.last_export_at)})` : 'never'}. Every export is recorded in the audit trail.</p>
                <Notice tone="info">Application exports cover the rows visible to the API (up to 50,000 per table). Supabase's own backups / point-in-time recovery are the right tool for a complete database restore.</Notice>
              </div>
            </section>

            <section className="card">
              <div className="card-head"><div><h2>System checks</h2><p>Live reachability of the database and Supabase Auth.</p></div></div>
              <div className="card-body stack">
                <div className="spread"><span>Supabase database</span>{data.checks.database_reachable ? <Badge tone="good">reachable</Badge> : <Badge tone="bad">unreachable</Badge>}</div>
                <div className="spread"><span>Supabase Auth</span>{data.checks.supabase_auth_reachable ? <Badge tone="good">reachable</Badge> : <Badge tone="bad">unreachable</Badge>}</div>
                <div className="spread"><span>Moderation backlog</span><Badge tone={data.checks.moderation_backlog ? 'warn' : 'good'}>{number(data.checks.moderation_backlog)} pending</Badge></div>
                <div className="spread"><span>Host memory</span><span className="muted small">{number(data.server.free_memory_mb)} MB free of {number(data.server.total_memory_mb)} MB</span></div>
                <div className="spread"><span>Platform</span><span className="muted small">{data.server.platform}</span></div>
              </div>
            </section>
          </div>

          <section className="card">
            <div className="card-head"><div><h2>Supabase database health</h2><p>{data.database.error ?? `Measured ${formatDateTime(data.database.checked_at)}`}</p></div></div>
            {data.database.largest_tables?.length ? (
              <div className="card-body flush table-wrap">
                <table>
                  <thead><tr><th>Table</th><th>Rows (estimate)</th><th>Size</th></tr></thead>
                  <tbody>
                    {data.database.largest_tables.map((table) => (
                      <tr key={table.table}><td className="mono">{table.table}</td><td>{number(table.rows)}</td><td>{mb(table.bytes)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <div className="card-body"><p className="muted small">{data.database.error ?? 'No table statistics available.'}</p></div>}
          </section>

          <section className="card">
            <div className="card-head"><div><h2>Recent server errors</h2><p>The last server-side failures recorded by the API process since it started.</p></div></div>
            {data.errors.length ? (
              <div className="card-body flush table-wrap">
                <table>
                  <thead><tr><th>When</th><th>Status</th><th>Code</th><th>Request</th><th>Message</th></tr></thead>
                  <tbody>
                    {data.errors.map((entry, index) => (
                      <tr key={`${entry.at}-${index}`}>
                        <td className="nowrap muted">{formatDateTime(entry.at)}</td>
                        <td><Badge tone={entry.status >= 500 ? 'bad' : 'warn'}>{entry.status || '—'}</Badge></td>
                        <td className="mono">{entry.code}</td>
                        <td className="mono">{entry.method} {entry.path}</td>
                        <td className="small">{entry.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty title="No server errors recorded" text="5xx responses will appear here for debugging." />}
          </section>
        </>
      )}
    </div>
  )
}
