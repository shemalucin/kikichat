import { useState } from 'react'
import { Ban, Plus, Radar, Trash2 } from 'lucide-react'
import { api } from '../api'
import { Badge, Empty, formatDateTime, Loading, Notice, number, PageHeader, StatCard, timeAgo, useLoad, useMutation } from '../ui'

type SecurityData = {
  login_attempts: { id: number; scope: string; email: string; ip: string; success: boolean; reason: string; created_at: string }[]
  blocked_ips: { ip: string; reason: string; created_at: string; expires_at: string | null }[]
  banned_keywords: { id: string; word: string; severity: string; created_at: string }[]
  stats: { failed_admin_logins_24h: number; failed_app_logins_24h: number; blocked_ips: number; banned_keywords: number; suspicious_ips: { ip: string; failures: number; last_at: string; emails: string[] }[] }
}
type ScanResult = { scanned: number; applied: number; matches: { type: string; id: string; text: string; keyword: string; severity: string; moderation_status: string; author?: string }[] }

export function SecurityPage() {
  const { data, loading, error, reload } = useLoad(() => api<SecurityData>('/api/admin/panel/security'), [])
  const mutation = useMutation()
  const [ip, setIp] = useState('')
  const [ipReason, setIpReason] = useState('')
  const [ipHours, setIpHours] = useState('')
  const [word, setWord] = useState('')
  const [severity, setSeverity] = useState('medium')
  const [applyScan, setApplyScan] = useState(false)
  const [scan, setScan] = useState<ScanResult | null>(null)

  const blockIp = async (event: React.FormEvent) => {
    event.preventDefault()
    const ok = await mutation.run('ip', () => api('/api/admin/panel/security/ips', { method: 'POST', body: { ip: ip.trim(), reason: ipReason.trim(), ...(ipHours ? { expires_hours: Number(ipHours) } : {}) } }), 'IP address blocked.')
    if (ok) { setIp(''); setIpReason(''); setIpHours(''); await reload() }
  }
  const unblockIp = async (address: string) => {
    const ok = await mutation.run(`ip-${address}`, () => api(`/api/admin/panel/security/ips/${encodeURIComponent(address)}`, { method: 'DELETE' }), 'IP address unblocked.')
    if (ok) await reload()
  }
  const addWord = async (event: React.FormEvent) => {
    event.preventDefault()
    const ok = await mutation.run('word', () => api('/api/admin/panel/security/keywords', { method: 'POST', body: { word: word.trim(), severity } }), 'Keyword added to the banned list.')
    if (ok) { setWord(''); await reload() }
  }
  const removeWord = async (id: string) => {
    const ok = await mutation.run(`kw-${id}`, () => api(`/api/admin/panel/security/keywords/${id}`, { method: 'DELETE' }), 'Keyword removed.')
    if (ok) await reload()
  }
  const runScan = async () => {
    const ok = await mutation.run('scan', async () => { const result = await api<ScanResult>('/api/admin/panel/security/scan', { method: 'POST', body: { apply: applyScan } }); setScan(result) }, applyScan ? 'Matches were held for review.' : 'Scan finished.')
    if (ok) await reload()
  }

  return (
    <div className="page">
      <PageHeader title="Security & Spam Protection" subtitle="Monitor sign-in attempts, block abusive IP addresses, maintain banned keywords and scan recent content for spam." />
      {error && <Notice tone="bad">{error}</Notice>}
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}

      {loading && !data ? <Loading /> : data && (
        <>
          <div className="stat-grid">
            <StatCard label="Failed admin sign-ins (24h)" value={number(data.stats.failed_admin_logins_24h)} tone={data.stats.failed_admin_logins_24h > 0 ? 'warn' : 'good'} hint="Wrong credentials on the Admin Panel" />
            <StatCard label="Failed member sign-ins (24h)" value={number(data.stats.failed_app_logins_24h)} hint="Wrong credentials on the website" />
            <StatCard label="Blocked IP addresses" value={number(data.stats.blocked_ips)} hint="Refused by the API gateway" />
            <StatCard label="Banned keywords" value={number(data.stats.banned_keywords)} hint="Content containing them is held" />
          </div>

          <div className="split">
            <section className="card">
              <div className="card-head"><div><h2>Suspicious IP addresses</h2><p>Addresses with failed sign-ins in the last 24 hours</p></div></div>
              <div className="card-body flush table-wrap">
                {data.stats.suspicious_ips.length ? (
                  <table>
                    <thead><tr><th>IP address</th><th>Failures</th><th>Last attempt</th><th>Tried accounts</th><th /></tr></thead>
                    <tbody>
                      {data.stats.suspicious_ips.map((entry) => (
                        <tr key={entry.ip}>
                          <td className="mono">{entry.ip}</td>
                          <td><Badge tone={entry.failures >= 5 ? 'bad' : 'warn'}>{entry.failures}</Badge></td>
                          <td className="nowrap muted">{timeAgo(entry.last_at)}</td>
                          <td className="small muted">{[...new Set(entry.emails.filter(Boolean))].slice(0, 3).join(', ') || 'username logins'}</td>
                          <td className="right">{!data.blocked_ips.some((blocked) => blocked.ip === entry.ip) && <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => mutation.run(`ip-${entry.ip}`, () => api('/api/admin/panel/security/ips', { method: 'POST', body: { ip: entry.ip, reason: 'Repeated failed sign-ins' } }), 'IP address blocked.').then((ok) => { if (ok) void reload() })}><Ban size={13} aria-hidden="true" /> Block</button>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : <Empty title="No suspicious activity" text="Failed sign-ins from the last 24 hours would appear here." />}
              </div>
            </section>

            <section className="card">
              <div className="card-head"><div><h2>Block an IP address</h2><p>Blocked addresses cannot call any KikiChat API.</p></div></div>
              <div className="card-body">
                <form className="stack" onSubmit={(event) => void blockIp(event)}>
                  <label className="field"><span>IP address</span><input className="input" required value={ip} onChange={(event) => setIp(event.target.value)} placeholder="203.0.113.10" /></label>
                  <div className="form-grid">
                    <label className="field"><span>Reason (optional)</span><input className="input" value={ipReason} onChange={(event) => setIpReason(event.target.value)} placeholder="Spam / abuse" /></label>
                    <label className="field"><span>Expires in hours (optional)</span><input className="input" type="number" min={1} max={8760} value={ipHours} onChange={(event) => setIpHours(event.target.value)} placeholder="Never" /></label>
                  </div>
                  <div className="form-actions" style={{ marginTop: 0 }}><button className="btn primary" disabled={mutation.busy === 'ip'}><Ban size={14} aria-hidden="true" /> {mutation.busy === 'ip' ? 'Blocking…' : 'Block IP'}</button></div>
                </form>
              </div>
            </section>
          </div>

          <div className="split">
            <section className="card">
              <div className="card-head"><div><h2>Banned keywords</h2><p>New posts, comments and stories containing a keyword are automatically held for review.</p></div></div>
              <div className="card-body stack">
                <form className="row" onSubmit={(event) => void addWord(event)}>
                  <input className="input grow" required minLength={2} maxLength={80} placeholder="Keyword or phrase" aria-label="Banned keyword" value={word} onChange={(event) => setWord(event.target.value)} />
                  <select className="input" aria-label="Keyword severity" value={severity} onChange={(event) => setSeverity(event.target.value)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select>
                  <button className="btn primary" disabled={mutation.busy === 'word'}><Plus size={14} aria-hidden="true" /> Add</button>
                </form>
                {data.banned_keywords.length ? (
                  <div className="inline-actions">
                    {data.banned_keywords.map((keyword) => (
                      <span key={keyword.id} className="badge badge-neutral" style={{ gap: 6, padding: '4px 8px' }}>
                        {keyword.word} <Badge tone={keyword.severity === 'high' ? 'bad' : keyword.severity === 'medium' ? 'warn' : 'neutral'}>{keyword.severity}</Badge>
                        <button type="button" className="btn ghost small" style={{ padding: 0 }} disabled={Boolean(mutation.busy)} onClick={() => void removeWord(keyword.id)} aria-label={`Remove ${keyword.word}`}><Trash2 size={12} /></button>
                      </span>
                    ))}
                  </div>
                ) : <p className="muted small">No banned keywords yet.</p>}
              </div>
            </section>

            <section className="card">
              <div className="card-head"><div><h2>Scan recent content</h2><p>Checks the newest 800 posts, comments and stories against the banned keywords.</p></div></div>
              <div className="card-body stack">
                <label className="checkbox"><input type="checkbox" checked={applyScan} onChange={(event) => setApplyScan(event.target.checked)} /> Hold matching content for review when the scan finishes</label>
                <div className="inline-actions"><button type="button" className="btn primary" disabled={Boolean(mutation.busy) || !data.banned_keywords.length} onClick={() => void runScan()}><Radar size={14} aria-hidden="true" /> {mutation.busy === 'scan' ? 'Scanning…' : 'Run scan'}</button>{!data.banned_keywords.length && <span className="muted small">Add a keyword first.</span>}</div>
                {scan && (
                  <div className="stack">
                    <p className="muted small">Scanned {number(scan.scanned)} items · {number(scan.matches.length)} matches{scan.applied ? ` · ${number(scan.applied)} held for review` : ''}.</p>
                    {scan.matches.slice(0, 8).map((match) => (
                      <div key={`${match.type}-${match.id}`} className="spread">
                        <span className="small"><Badge tone="neutral">{match.type}</Badge> @{match.author ?? 'unknown'} · <span className="clamp-2">{match.text.slice(0, 90)}</span></span>
                        <Badge tone={match.severity === 'high' ? 'bad' : 'warn'}>{match.keyword}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          <section className="card">
            <div className="card-head"><div><h2>Blocked IP addresses</h2><p>Addresses currently refused by the API.</p></div></div>
            {data.blocked_ips.length ? (
              <div className="card-body flush table-wrap">
                <table>
                  <thead><tr><th>IP address</th><th>Reason</th><th>Blocked</th><th>Expires</th><th /></tr></thead>
                  <tbody>
                    {data.blocked_ips.map((entry) => (
                      <tr key={entry.ip}>
                        <td className="mono">{entry.ip}</td><td>{entry.reason || <span className="muted">—</span>}</td>
                        <td className="nowrap muted">{formatDateTime(entry.created_at)}</td>
                        <td className="nowrap muted">{entry.expires_at ? formatDateTime(entry.expires_at) : 'Never'}</td>
                        <td className="right"><button type="button" className="btn small" disabled={Boolean(mutation.busy)} onClick={() => void unblockIp(entry.ip)}>Unblock</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty title="No blocked IP addresses" />}
          </section>

          <section className="card">
            <div className="card-head"><div><h2>Recent sign-in attempts</h2><p>Last 100 attempts across the Admin Panel and the website.</p></div></div>
            {data.login_attempts.length ? (
              <div className="card-body flush table-wrap">
                <table>
                  <thead><tr><th>When</th><th>Scope</th><th>Account</th><th>IP address</th><th>Result</th></tr></thead>
                  <tbody>
                    {data.login_attempts.map((attempt) => (
                      <tr key={attempt.id}>
                        <td className="nowrap muted">{formatDateTime(attempt.created_at)}</td>
                        <td><Badge tone={attempt.scope === 'admin' ? 'accent' : 'neutral'}>{attempt.scope}</Badge></td>
                        <td>{attempt.email || <span className="muted">username login</span>}</td>
                        <td className="mono">{attempt.ip}</td>
                        <td>{attempt.success ? <Badge tone="good">success</Badge> : <span className="row" style={{ gap: 6 }}><Badge tone="bad">failed</Badge><span className="muted small">{attempt.reason}</span></span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty title="No sign-in attempts logged yet" />}
          </section>
        </>
      )}
    </div>
  )
}
