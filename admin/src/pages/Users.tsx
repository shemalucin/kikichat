import { useState } from 'react'
import { ShieldAlert, UserCog, UserX, BadgeCheck, Search } from 'lucide-react'
import { api } from '../api'
import { Badge, Empty, Field, formatDate, formatDateTime, Loading, Modal, Notice, number, PageHeader, Pagination, timeAgo, useLoad, useMutation } from '../ui'

type UserRow = {
  id: string; username: string; full_name: string; avatar_url: string | null; biography?: string | null; website?: string | null
  created_at: string; last_seen_at?: string | null; account_status: string; suspended_until?: string | null; warning_count?: number
  shadow_banned?: boolean; moderation_note?: string | null; email?: string | null; email_confirmed?: boolean; last_sign_in_at?: string | null
  banned_until?: string | null; role?: string | null; badges: string[]
}
type UsersResponse = { users: UserRow[]; total: number; page: number; limit: number }
type Detail = {
  user: UserRow & { auth_created_at?: string | null }
  role: string | null
  badges: string[]
  counts: { posts: number; comments: number; stories: number; followers: number; following: number }
  reports: { id: string; target_type: string; reason: string; status: string; created_at: string }[]
  violations: { id: string; category: string; severity: string; strike_number: number; summary: string; review_status: string; created_at: string }[]
  verification_requests: { id: string; kind: string; reason: string; status: string; review_note: string; created_at: string }[]
  recent_posts: { id: string; caption: string; media_type: string; moderation_status: string; created_at: string }[]
  transactions: { id: string; kind: string; amount_cents: number; currency: string; status: string; note: string; created_at: string }[]
}

const statusTone = (status: string): 'good' | 'warn' | 'bad' | 'neutral' =>
  status === 'active' ? 'good' : status === 'banned_forever' ? 'bad' : status === 'suspended' || status === 'suspended_review' ? 'warn' : 'neutral'

export function UsersPage() {
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [role, setRole] = useState('all')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  const { data, loading, error, reload } = useLoad(() => {
    const params = new URLSearchParams({ page: String(page), limit: '25', status, role })
    if (query) params.set('query', query)
    return api<UsersResponse>(`/api/admin/panel/users?${params}`)
  }, [query, status, role, page])

  const search = (event: React.FormEvent) => {
    event.preventDefault()
    setPage(1)
    setQuery(draft.trim())
  }

  return (
    <div className="page">
      <PageHeader title="User Management" subtitle="Search, inspect and edit any registered account. Open a user to review their profile, badges, moderation history and content." />
      {error && <Notice tone="bad">{error}</Notice>}
      <section className="card">
        <div className="toolbar">
          <form className="row" onSubmit={search} style={{ flex: 1, minWidth: 240 }}>
            <label className="row" style={{ flex: 1, gap: 6 }}>
              <Search size={15} aria-hidden="true" className="muted" />
              <input className="input grow" placeholder="Search username, name or email" aria-label="Search users" value={draft} onChange={(event) => setDraft(event.target.value)} />
            </label>
            <button className="btn" type="submit">Search</button>
          </form>
          <select className="input" aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
            <option value="all">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option>
            <option value="banned">Banned</option><option value="shadowbanned">Shadowbanned</option><option value="verified">Verified</option><option value="premium">Premium</option>
          </select>
          <select className="input" aria-label="Filter by role" value={role} onChange={(event) => { setRole(event.target.value); setPage(1) }}>
            <option value="all">All roles</option><option value="user">Members</option><option value="admin">Any admin</option>
            <option value="super_admin">Super Admin</option><option value="moderator">Moderator</option><option value="support_agent">Support Agent</option>
          </select>
        </div>
        {loading && !data ? <Loading /> : !data?.users.length ? <Empty title="No users match" text="Try a different search or filter." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Account</th><th>Status</th><th>Role</th><th>Joined</th><th>Last seen</th><th /></tr></thead>
              <tbody>
                {data.users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="cell-main">
                        {user.avatar_url ? <img className="avatar" src={user.avatar_url} alt="" /> : <span className="avatar avatar-fallback">{(user.full_name || user.username).slice(0, 1).toUpperCase()}</span>}
                        <div style={{ minWidth: 0 }}>
                          <strong>{user.full_name || user.username}</strong> {user.badges.includes('verified') && <Badge tone="info">verified</Badge>} {user.badges.includes('premium') && <Badge tone="accent">premium</Badge>}
                          <span className="sub">@{user.username}{user.email ? ` · ${user.email}` : ''}{user.email_confirmed ? '' : ' (unconfirmed)'}</span>
                        </div>
                      </div>
                    </td>
                    <td><Badge tone={statusTone(user.account_status)}>{user.account_status.replace('_', ' ')}</Badge>{user.shadow_banned && <span style={{ marginLeft: 6 }}><Badge tone="warn">shadowbanned</Badge></span>}</td>
                    <td>{user.role ? <Badge tone="accent">{user.role.replace('_', ' ')}</Badge> : <span className="muted">Member</span>}</td>
                    <td className="nowrap muted">{formatDate(user.created_at)}</td>
                    <td className="nowrap muted">{user.last_seen_at ? timeAgo(user.last_seen_at) : user.last_sign_in_at ? timeAgo(user.last_sign_in_at) : '—'}</td>
                    <td className="right"><button className="btn small" onClick={() => setSelected(user.id)}>Manage</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={page} total={data.total} limit={data.limit} onPage={setPage} />}
      </section>
      {selected && <UserDetail id={selected} onClose={() => setSelected(null)} onChanged={() => void reload()} />}
    </div>
  )
}

function UserDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { data, loading, error, reload } = useLoad(() => api<Detail>(`/api/admin/panel/users/${id}`), [id])
  const mutation = useMutation()
  const [edit, setEdit] = useState({ full_name: '', username: '', biography: '', website: '', email: '' })
  const [loadedEdit, setLoadedEdit] = useState(false)
  const [days, setDays] = useState('7')
  const [reason, setReason] = useState('')
  const [confirmName, setConfirmName] = useState('')
  const [tab, setTab] = useState<'overview' | 'edit' | 'moderation' | 'danger'>('overview')

  if (data && !loadedEdit) {
    setLoadedEdit(true)
    setEdit({ full_name: data.user.full_name ?? '', username: data.user.username ?? '', biography: data.user.biography ?? '', website: data.user.website ?? '', email: data.user.email ?? '' })
  }

  const act = async (key: string, task: () => Promise<unknown>, success: string) => {
    const ok = await mutation.run(key, task, success)
    if (ok) { await reload(); onChanged() }
    return ok
  }

  return (
    <Modal title={data ? `@${data.user.username}` : 'User'} onClose={onClose}>
      {error && <Notice tone="bad">{error}</Notice>}
      {loading && !data ? <Loading /> : data && (
        <>
          <div className="row">
            {data.user.avatar_url ? <img className="avatar" style={{ width: 52, height: 52 }} src={data.user.avatar_url} alt="" /> : <span className="avatar avatar-fallback" style={{ width: 52, height: 52 }}>{(data.user.full_name || data.user.username).slice(0, 1).toUpperCase()}</span>}
            <div>
              <strong style={{ fontSize: 16 }}>{data.user.full_name || data.user.username}</strong>
              <div className="muted small">@{data.user.username} · {data.user.email ?? 'no email'} · joined {formatDate(data.user.created_at)}</div>
              <div className="row" style={{ gap: 6, marginTop: 6 }}>
                <Badge tone={statusTone(data.user.account_status)}>{data.user.account_status.replace('_', ' ')}</Badge>
                {data.user.shadow_banned && <Badge tone="warn">shadowbanned</Badge>}
                {data.role && <Badge tone="accent">{data.role.replace('_', ' ')}</Badge>}
                {data.badges.map((kind) => <Badge key={kind} tone={kind === 'verified' ? 'info' : 'accent'}>{kind}</Badge>)}
                {data.user.email_confirmed ? <Badge tone="good">email confirmed</Badge> : <Badge tone="warn">email unconfirmed</Badge>}
              </div>
            </div>
          </div>

          <div className="tabs" role="tablist" aria-label="User sections">
            {([['overview', 'Overview'], ['edit', 'Edit profile'], ['moderation', 'Moderation'], ['danger', 'Danger zone']] as const).map(([key, label]) => (
              <button key={key} role="tab" aria-selected={tab === key} className={`tab ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>{label}</button>
            ))}
          </div>

          {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
          {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}

          {tab === 'overview' && (
            <>
              <div className="kv">
                <div><small>Posts</small><strong>{number(data.counts.posts)}</strong></div>
                <div><small>Comments</small><strong>{number(data.counts.comments)}</strong></div>
                <div><small>Stories</small><strong>{number(data.counts.stories)}</strong></div>
                <div><small>Followers / Following</small><strong>{number(data.counts.followers)} / {number(data.counts.following)}</strong></div>
                <div><small>Last sign-in</small><strong>{formatDateTime(data.user.last_sign_in_at)}</strong></div>
                <div><small>Warnings</small><strong>{number(data.user.warning_count)}</strong></div>
              </div>
              {data.user.moderation_note && <p className="muted small">Moderation note: {data.user.moderation_note}</p>}
              {data.violations.length > 0 && (
                <div><h3 className="section-title">Violation history</h3><div className="stack" style={{ marginTop: 8 }}>{data.violations.map((v) => <div className="spread" key={v.id}><span><Badge tone={v.severity === 'high' || v.severity === 'critical' ? 'bad' : 'warn'}>{v.severity}</Badge> {v.summary}</span><span className="muted small">{v.review_status} · {formatDate(v.created_at)}</span></div>)}</div></div>
              )}
              {data.reports.length > 0 && (
                <div><h3 className="section-title">Reports against this account</h3><div className="stack" style={{ marginTop: 8 }}>{data.reports.map((r) => <div className="spread" key={r.id}><span><Badge tone="neutral">{r.target_type}</Badge> {r.reason}</span><span className="muted small">{r.status} · {formatDate(r.created_at)}</span></div>)}</div></div>
              )}
              {data.verification_requests.length > 0 && (
                <div><h3 className="section-title">Verification requests</h3><div className="stack" style={{ marginTop: 8 }}>{data.verification_requests.map((r) => <div key={r.id}><span><Badge tone={r.status === 'approved' ? 'good' : r.status === 'rejected' ? 'bad' : 'warn'}>{r.status}</Badge> {r.kind} · {formatDate(r.created_at)}</span><div className="muted small">{r.reason}</div></div>)}</div></div>
              )}
            </>
          )}

          {tab === 'edit' && (
            <form className="form-grid" onSubmit={(event) => {
              event.preventDefault()
              void act('edit', () => api(`/api/admin/panel/users/${id}`, { method: 'PATCH', body: {
                full_name: edit.full_name, username: edit.username, biography: edit.biography, website: edit.website, ...(edit.email !== (data.user.email ?? '') ? { email: edit.email } : {}),
              } }), 'Profile updated.')
            }}>
              <Field label="Full name"><input className="input" value={edit.full_name} onChange={(event) => setEdit({ ...edit, full_name: event.target.value })} required /></Field>
              <Field label="Username"><input className="input" value={edit.username} onChange={(event) => setEdit({ ...edit, username: event.target.value })} required pattern="[A-Za-z0-9_.]{3,30}" /></Field>
              <Field label="Email" hint="Changing the email also confirms it."><input className="input" type="email" value={edit.email} onChange={(event) => setEdit({ ...edit, email: event.target.value })} /></Field>
              <Field label="Website"><input className="input" value={edit.website} onChange={(event) => setEdit({ ...edit, website: event.target.value })} placeholder="https://" /></Field>
              <div className="span-2"><Field label="Biography"><textarea className="input" maxLength={160} value={edit.biography} onChange={(event) => setEdit({ ...edit, biography: event.target.value })} /></Field></div>
              <div className="span-2 form-actions"><button className="btn primary" disabled={mutation.busy === 'edit'}>{mutation.busy === 'edit' ? 'Saving…' : 'Save profile'}</button></div>
            </form>
          )}

          {tab === 'moderation' && (
            <>
              <div>
                <h3 className="section-title">Badges</h3>
                <div className="inline-actions" style={{ marginTop: 8 }}>
                  {(['verified', 'premium'] as const).map((kind) => {
                    const has = data.badges.includes(kind)
                    return <button key={kind} type="button" className={`btn small ${has ? 'danger' : 'good'}`} disabled={Boolean(mutation.busy)} onClick={() => void act(`badge-${kind}`, () => api(`/api/admin/panel/users/${id}/badges`, { method: 'POST', body: { kind, action: has ? 'revoke' : 'grant' } }), `${kind} badge ${has ? 'revoked' : 'granted'}.`)}>{has ? `Revoke ${kind}` : `Grant ${kind}`}</button>
                  })}
                </div>
              </div>
              <hr className="hr" />
              <div className="stack">
                <h3 className="section-title">Suspend, ban or shadowban</h3>
                <div className="row">
                  <label className="row" style={{ gap: 6 }}>Days <input className="input" style={{ width: 80 }} type="number" min={1} max={3650} value={days} onChange={(event) => setDays(event.target.value)} aria-label="Suspension days" /></label>
                  <input className="input grow" placeholder="Reason (recorded in audit log)" aria-label="Moderation reason" value={reason} onChange={(event) => setReason(event.target.value)} />
                </div>
                <div className="inline-actions">
                  <button type="button" className="btn" disabled={Boolean(mutation.busy)} onClick={() => void act('suspend', () => api(`/api/admin/panel/users/${id}/moderate`, { method: 'POST', body: { action: 'suspend', days: Number(days) || 7, reason } }), 'Account suspended.')}><ShieldAlert size={14} aria-hidden="true" /> Suspend {days} day(s)</button>
                  <button type="button" className="btn danger" disabled={Boolean(mutation.busy)} onClick={() => void act('ban', () => api(`/api/admin/panel/users/${id}/moderate`, { method: 'POST', body: { action: 'ban', reason } }), 'Account banned.')}><UserX size={14} aria-hidden="true" /> Ban permanently</button>
                  <button type="button" className="btn" disabled={Boolean(mutation.busy)} onClick={() => void act('shadow', () => api(`/api/admin/panel/users/${id}/moderate`, { method: 'POST', body: { action: 'shadowban', reason } }), 'Account shadowbanned.')}><UserCog size={14} aria-hidden="true" /> Shadowban</button>
                  <button type="button" className="btn good" disabled={Boolean(mutation.busy)} onClick={() => void act('restore', () => api(`/api/admin/panel/users/${id}/moderate`, { method: 'POST', body: { action: 'restore', reason } }), 'Account restored.')}><BadgeCheck size={14} aria-hidden="true" /> Restore access</button>
                  {data.user.shadow_banned && <button type="button" className="btn good" disabled={Boolean(mutation.busy)} onClick={() => void act('unshadow', () => api(`/api/admin/panel/users/${id}/moderate`, { method: 'POST', body: { action: 'unshadowban', reason } }), 'Shadowban removed.')}>Remove shadowban</button>}
                </div>
                <p className="muted small">Shadowbanned accounts are not notified: their new posts, comments and stories are quietly held for review.</p>
              </div>
            </>
          )}

          {tab === 'danger' && (
            <div className="stack">
              <Notice tone="bad">Deleting an account permanently removes the sign-in, profile, posts, stories, messages and related records through database cascades. This cannot be undone.</Notice>
              <Field label={`Type @${data.user.username} to confirm`}><input className="input" value={confirmName} onChange={(event) => setConfirmName(event.target.value)} placeholder={data.user.username} /></Field>
              <button type="button" className="btn danger" disabled={Boolean(mutation.busy) || confirmName.trim().toLowerCase() !== data.user.username.toLowerCase()} onClick={async () => {
                const ok = await act('delete', () => api(`/api/admin/panel/users/${id}`, { method: 'DELETE', body: { confirm: confirmName.trim() } }), 'Account deleted.')
                if (ok) onClose()
              }}><UserX size={14} aria-hidden="true" /> {mutation.busy === 'delete' ? 'Deleting…' : 'Delete this account permanently'}</button>
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
