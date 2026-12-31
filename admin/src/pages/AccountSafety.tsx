import { useState } from 'react'
import { Ban, EyeOff, History, RotateCcw, Search, ShieldAlert, UserCog } from 'lucide-react'
import { api, currentAdmin } from '../api'
import { Badge, Empty, formatDateTime, Loading, Notice, number, PageHeader, StatCard, timeAgo, useLoad, useMutation } from '../ui'
import { AppealsPanel } from './Appeals'
import { HistoryModal } from './ModerationHistory'

export type UserRow = {
  id: string; username: string; full_name: string; avatar_url: string | null; account_status: string; suspended_until?: string | null
  shadow_banned?: boolean; shadow_banned_at?: string | null; shadow_ban_reason?: string | null; moderation_note?: string | null
  created_at: string; email?: string | null; warning_count?: number | null
}
type Restricted = UserRow & { restriction: 'suspended' | 'banned' | 'shadowbanned' }

const RESTRICTION_TONE = { suspended: 'warn', banned: 'bad', shadowbanned: 'info' } as const

export function AccountSafetyPage() {
  const [tab, setTab] = useState<'accounts' | 'appeals'>('accounts')
  const [filter, setFilter] = useState<'all' | 'suspended' | 'banned' | 'shadowbanned'>('all')
  const canWrite = Boolean(currentAdmin()?.permissions.includes('users:write'))
  const { data, loading, error, reload } = useLoad(async () => {
    const [suspended, banned, shadow, appeals] = await Promise.all([
      api<{ users: UserRow[] }>('/api/admin/panel/users?status=suspended&limit=100'),
      api<{ users: UserRow[] }>('/api/admin/panel/users?status=banned&limit=100'),
      api<{ users: UserRow[] }>('/api/admin/panel/users?status=shadowbanned&limit=100'),
      api<{ total: number }>('/api/admin/panel/appeals?status=open&limit=5'),
    ])
    const rows: Restricted[] = [
      ...suspended.users.map((user) => ({ ...user, restriction: 'suspended' as const })),
      ...banned.users.map((user) => ({ ...user, restriction: 'banned' as const })),
      ...shadow.users.filter((user) => !['suspended', 'suspended_review', 'banned_forever'].includes(user.account_status)).map((user) => ({ ...user, restriction: 'shadowbanned' as const })),
    ]
    return { rows, counts: { suspended: suspended.users.length, banned: banned.users.length, shadowbanned: shadow.users.length }, openAppeals: appeals.total }
  }, [])
  const mutation = useMutation()
  const [historyFor, setHistoryFor] = useState<UserRow | null>(null)

  const restore = (user: Restricted) => {
    const next = user.restriction === 'shadowbanned' ? 'unshadowban' : 'restore'
    void mutation.run(`restore-${user.id}`, () => api(`/api/admin/panel/users/${user.id}/moderate`, { method: 'POST', body: { action: next, reason: 'Restored from Suspensions & Bans' } }), `@${user.username} restored.`).then((ok) => { if (ok) void reload() })
  }

  const rows = (data?.rows ?? []).filter((row) => filter === 'all' || row.restriction === filter)
  const reasonOf = (row: Restricted) => row.restriction === 'shadowbanned' ? row.shadow_ban_reason || 'No reason recorded' : row.moderation_note || 'No reason recorded'
  const sinceOf = (row: Restricted) => row.restriction === 'suspended'
    ? `until ${row.suspended_until ? formatDateTime(row.suspended_until) : 'further notice'}`
    : row.restriction === 'banned' ? 'permanent' : `since ${timeAgo(row.shadow_banned_at)}`

  return (
    <div className="page">
      <PageHeader title="Suspended & Restricted Accounts" subtitle="See every suspended, banned and shadowbanned account with the reason, review its moderation history, restore access and answer appeals." />
      {error && <Notice tone="bad">{error}</Notice>}
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}

      <div className="stat-grid">
        <StatCard label="Suspended" value={data ? number(data.counts.suspended) : '…'} tone="warn" icon={<ShieldAlert size={14} aria-hidden="true" />} />
        <StatCard label="Banned" value={data ? number(data.counts.banned) : '…'} tone="bad" icon={<Ban size={14} aria-hidden="true" />} />
        <StatCard label="Shadowbanned" value={data ? number(data.counts.shadowbanned) : '…'} icon={<EyeOff size={14} aria-hidden="true" />} />
        <StatCard label="Open appeals" value={data ? number(data.openAppeals) : '…'} tone="accent" icon={<UserCog size={14} aria-hidden="true" />} />
      </div>

      <div className="tabs" role="tablist" aria-label="Account safety sections">
        <button role="tab" aria-selected={tab === 'accounts'} className={`tab ${tab === 'accounts' ? 'active' : ''}`} onClick={() => setTab('accounts')}>Restricted accounts</button>
        <button role="tab" aria-selected={tab === 'appeals'} className={`tab ${tab === 'appeals' ? 'active' : ''}`} onClick={() => setTab('appeals')}>Appeals{data?.openAppeals ? ` (${data.openAppeals})` : ''}</button>
      </div>

      {tab === 'appeals' ? <AppealsPanel canWrite={canWrite} onChanged={() => void reload()} onHistory={setHistoryFor} /> : (
        <>
          <section className="card">
            <div className="card-head">
              <div><h2>Restricted accounts</h2><p>{number(rows.length)} account{rows.length === 1 ? '' : 's'} for this filter</p></div>
              <select className="input" aria-label="Filter restricted accounts" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
                <option value="all">All restrictions</option><option value="suspended">Suspended</option><option value="banned">Banned</option><option value="shadowbanned">Shadowbanned</option>
              </select>
            </div>
            {loading && !data ? <Loading /> : !rows.length ? <Empty title="No restricted accounts" text="Suspended, banned and shadowbanned accounts appear here." /> : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Account</th><th>Restriction</th><th>Reason</th><th>Duration</th><th /></tr></thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={`${row.restriction}-${row.id}`}>
                        <td>
                          <div className="cell-main">
                            {row.avatar_url ? <img className="avatar" src={row.avatar_url} alt="" /> : <span className="avatar avatar-fallback">{(row.full_name || row.username).slice(0, 1).toUpperCase()}</span>}
                            <div><strong>{row.full_name || row.username}</strong><span className="sub">@{row.username}{row.email ? ` · ${row.email}` : ''}</span></div>
                          </div>
                        </td>
                        <td><Badge tone={RESTRICTION_TONE[row.restriction]}>{row.restriction}</Badge></td>
                        <td><span className="clamp-2" style={{ maxWidth: 300 }}>{reasonOf(row)}</span></td>
                        <td className="nowrap muted">{sinceOf(row)}</td>
                        <td className="right nowrap">
                          <span className="inline-actions" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" className="btn small" onClick={() => setHistoryFor(row)}><History size={13} aria-hidden="true" /> History</button>
                            {canWrite && <button type="button" className="btn small good" disabled={Boolean(mutation.busy)} onClick={() => restore(row)}><RotateCcw size={13} aria-hidden="true" /> {row.restriction === 'shadowbanned' ? 'Remove shadowban' : 'Restore'}</button>}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {canWrite && <ModerationForm onApplied={() => void reload()} onHistory={setHistoryFor} />}
        </>
      )}

      {historyFor && <HistoryModal user={historyFor} onClose={() => setHistoryFor(null)} />}
    </div>
  )
}

function ModerationForm({ onApplied, onHistory }: { onApplied: () => void; onHistory: (user: UserRow) => void }) {
  const mutation = useMutation()
  const [draft, setDraft] = useState('')
  const [matches, setMatches] = useState<UserRow[]>([])
  const [target, setTarget] = useState<UserRow | null>(null)
  const [action, setAction] = useState<'suspend' | 'ban' | 'shadowban' | 'restore' | 'unshadowban'>('suspend')
  const [days, setDays] = useState('7')
  const [reason, setReason] = useState('')

  const search = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft.trim()) return
    mutation.setError('')
    try {
      const result = await api<{ users: UserRow[] }>(`/api/admin/panel/users?limit=8&query=${encodeURIComponent(draft.trim())}`)
      setMatches(result.users)
      if (!result.users.length) mutation.setError('No accounts match that search.')
    } catch (caught) { mutation.setError(caught instanceof Error ? caught.message : 'Search failed.') }
  }

  const apply = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!target) return
    const ok = await mutation.run('apply', () => api(`/api/admin/panel/users/${target.id}/moderate`, { method: 'POST', body: { action, days: action === 'suspend' ? Number(days) || 7 : undefined, reason } }), `Action applied to @${target.username}.`)
    if (ok) { setReason(''); onApplied() }
  }

  return (
    <section className="card">
      <div className="card-head"><div><h2>Apply a moderation action</h2><p>Find the account, choose the action and record why it was taken. The reason is shown to reviewers and in the history.</p></div></div>
      <div className="card-body stack">
        {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
        {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}
        <form className="row" onSubmit={(event) => void search(event)}>
          <label className="row" style={{ flex: 1, minWidth: 220, gap: 6 }}><Search size={15} aria-hidden="true" className="muted" /><input className="input" placeholder="Username, name or email" aria-label="Find a user" value={draft} onChange={(event) => setDraft(event.target.value)} /></label>
          <button className="btn" type="submit">Find</button>
        </form>
        {matches.length > 0 && !target && (
          <div className="inline-actions">
            {matches.map((user) => <button key={user.id} type="button" className="btn small" onClick={() => { setTarget(user); setMatches([]) }}>@{user.username} · {user.full_name || 'Member'}</button>)}
          </div>
        )}
        {target && (
          <form className="stack" onSubmit={(event) => void apply(event)}>
            <div className="spread">
              <div><strong>{target.full_name || target.username}</strong> <span className="muted">@{target.username}</span> <Badge tone={target.account_status === 'active' ? 'good' : 'warn'}>{target.account_status}</Badge></div>
              <span className="inline-actions">
                <button type="button" className="btn small" onClick={() => onHistory(target)}><History size={13} aria-hidden="true" /> History</button>
                <button type="button" className="btn small ghost" onClick={() => { setTarget(null); setMatches([]) }}>Choose someone else</button>
              </span>
            </div>
            <div className="form-grid">
              <label className="field"><span>Action</span>
                <select className="input" value={action} onChange={(event) => setAction(event.target.value as typeof action)}>
                  <option value="suspend">Suspend temporarily</option><option value="ban">Ban permanently</option><option value="shadowban">Shadowban (silent)</option>
                  <option value="restore">Restore suspended / banned account</option><option value="unshadowban">Remove shadowban</option>
                </select>
              </label>
              {action === 'suspend' && <label className="field"><span>Duration (days)</span><input className="input" type="number" min={1} max={3650} value={days} onChange={(event) => setDays(event.target.value)} /></label>}
              <div className="span-2"><label className="field"><span>Reason</span><input className="input" required={action !== 'restore' && action !== 'unshadowban'} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Repeated harassment after warning" /></label></div>
            </div>
            <div className="form-actions">
              {action === 'suspend' && ['3', '7', '30'].map((value) => <button key={value} type="button" className="btn small" onClick={() => setDays(value)}>{value} days</button>)}
              <button className={`btn ${action === 'restore' || action === 'unshadowban' ? 'good' : action === 'ban' || action === 'shadowban' ? 'danger' : 'primary'}`} disabled={Boolean(mutation.busy)}>
                {action === 'suspend' ? <ShieldAlert size={14} aria-hidden="true" /> : action === 'ban' ? <Ban size={14} aria-hidden="true" /> : action === 'shadowban' ? <EyeOff size={14} aria-hidden="true" /> : action === 'unshadowban' ? <UserCog size={14} aria-hidden="true" /> : <RotateCcw size={14} aria-hidden="true" />}
                {mutation.busy === 'apply' ? 'Applying…' : 'Apply action'}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  )
}
