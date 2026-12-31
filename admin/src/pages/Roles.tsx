import { useState } from 'react'
import { ShieldCheck, UserPlus } from 'lucide-react'
import { api, currentAdmin } from '../api'
import { Badge, Empty, formatDate, Loading, Notice, PageHeader, timeAgo, useLoad, useMutation } from '../ui'

type AdminEntry = { id: string; email: string | null; username: string | null; full_name: string | null; avatar_url: string | null; role: 'super_admin' | 'moderator' | 'support_agent'; created_at: string; last_sign_in_at: string | null }
type RoleInfo = { role: AdminEntry['role']; label: string; description: string; permissions: string[]; admins: AdminEntry[] }
type Response = { roles: RoleInfo[]; admins: AdminEntry[]; permissions: string[] }

const ROLE_LABEL: Record<string, string> = { super_admin: 'Super Admin', moderator: 'Moderator', support_agent: 'Support Agent' }

export function RolesPage() {
  const { data, loading, error, reload } = useLoad(() => api<Response>('/api/admin/panel/roles'), [])
  const mutation = useMutation()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<AdminEntry['role']>('moderator')
  const me = currentAdmin()

  const changeRole = async (admin: AdminEntry, next: AdminEntry['role']) => {
    const ok = await mutation.run(`role-${admin.id}`, () => api(`/api/admin/panel/roles/admins/${admin.id}`, { method: 'PATCH', body: { role: next } }), `@${admin.username ?? admin.email} is now ${ROLE_LABEL[next]}.`)
    if (ok) await reload()
  }
  const remove = async (admin: AdminEntry) => {
    const ok = await mutation.run(`remove-${admin.id}`, () => api(`/api/admin/panel/roles/admins/${admin.id}`, { method: 'DELETE' }), `@${admin.username ?? admin.email} no longer has administrator access.`)
    if (ok) await reload()
  }

  return (
    <div className="page">
      <PageHeader title="Roles & Permissions" subtitle="Three administrator roles control what each person can see and do. Every API route checks these permissions on the server." />
      {error && <Notice tone="bad">{error}</Notice>}
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}

      {loading && !data ? <Loading /> : data && (
        <>
          <div className="grid grid-3">
            {data.roles.map((info) => (
              <section className="card" key={info.role}>
                <div className="card-head"><div><h2>{info.label}</h2><p>{info.description}</p></div><Badge tone={info.role === 'super_admin' ? 'accent' : info.role === 'moderator' ? 'info' : 'neutral'}>{(info.admins.length ?? 0)} assigned</Badge></div>
                <div className="card-body stack">
                  <div>
                    <span className="section-title">Permissions</span>
                    <div className="inline-actions" style={{ marginTop: 8 }}>
                      {info.permissions.length > 12 ? <Badge tone="accent">All {info.permissions.length} permissions</Badge> : info.permissions.map((permission) => <span className="pill" key={permission}>{permission}</span>)}
                    </div>
                  </div>
                  <div>
                    <span className="section-title">Administrators</span>
                    <div className="stack" style={{ marginTop: 8, gap: 8 }}>
                      {info.admins.length ? info.admins.map((admin) => (
                        <div className="spread" key={admin.id}>
                          <div style={{ minWidth: 0 }}><strong style={{ fontSize: 12 }}>{admin.full_name || admin.username || admin.email}</strong><div className="muted small">{admin.email} · added {formatDate(admin.created_at)}</div></div>
                          {info.role !== 'super_admin' && admin.id !== me?.id && <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void remove(admin)}>Remove</button>}
                          {info.role === 'super_admin' && admin.id !== me?.id && <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void remove(admin)}>Remove</button>}
                        </div>
                      )) : <span className="muted small">No one has this role yet.</span>}
                    </div>
                  </div>
                </div>
              </section>
            ))}
          </div>

          <section className="card">
            <div className="card-head"><div><h2>Administrators</h2><p>Change roles or add an existing KikiChat account as an administrator.</p></div></div>
            <div className="card-body flush table-wrap">
              {data.admins.length ? (
                <table>
                  <thead><tr><th>Administrator</th><th>Role</th><th>Added</th><th>Last sign-in</th><th /></tr></thead>
                  <tbody>
                    {data.admins.map((admin) => (
                      <tr key={admin.id}>
                        <td><div className="cell-main">{admin.avatar_url ? <img className="avatar" src={admin.avatar_url} alt="" /> : <span className="avatar avatar-fallback">{(admin.full_name || admin.username || admin.email || '?').slice(0, 1).toUpperCase()}</span>}<div><strong>{admin.full_name || admin.username || 'Administrator'}</strong><span className="sub">{admin.email}{admin.id === me?.id ? ' · you' : ''}</span></div></div></td>
                        <td>
                          <select className="input" aria-label={`Role for ${admin.email ?? admin.id}`} value={admin.role} disabled={Boolean(mutation.busy) || admin.id === me?.id} onChange={(event) => void changeRole(admin, event.target.value as AdminEntry['role'])}>
                            <option value="super_admin">Super Admin</option><option value="moderator">Moderator</option><option value="support_agent">Support Agent</option>
                          </select>
                        </td>
                        <td className="nowrap muted">{formatDate(admin.created_at)}</td>
                        <td className="nowrap muted">{admin.last_sign_in_at ? timeAgo(admin.last_sign_in_at) : 'Never'}</td>
                        <td className="right">{admin.id !== me?.id && <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void remove(admin)}>Remove</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <Empty title="No administrators" />}
            </div>
            <div className="card-body">
              <form className="row" onSubmit={async (event) => {
                event.preventDefault()
                const ok = await mutation.run('add', () => api('/api/admin/panel/roles/admins', { method: 'POST', body: { email: email.trim(), role } }), 'Administrator added.')
                if (ok) { setEmail(''); await reload() }
              }}>
                <label className="row" style={{ flex: 1, minWidth: 230, gap: 6 }}><UserPlus size={15} aria-hidden="true" className="muted" /><input className="input" type="email" required placeholder="Existing account email" aria-label="New administrator email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
                <select className="input" aria-label="New administrator role" value={role} onChange={(event) => setRole(event.target.value as AdminEntry['role'])}>
                  <option value="moderator">Moderator</option><option value="support_agent">Support Agent</option><option value="super_admin">Super Admin</option>
                </select>
                <button className="btn primary" disabled={Boolean(mutation.busy) || !email}><ShieldCheck size={14} aria-hidden="true" /> {mutation.busy === 'add' ? 'Adding…' : 'Add administrator'}</button>
              </form>
              <p className="muted small" style={{ marginTop: 10 }}>The account must already exist on KikiChat. The owner address configured in the backend is always provisioned as a Super Admin on first admin sign-in.</p>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
