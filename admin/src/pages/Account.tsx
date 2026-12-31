import { useState } from 'react'
import { KeyRound, LogOut } from 'lucide-react'
import { changePassword, currentAdmin, logout } from '../api'
import { Badge, Field, Notice, PageHeader, useMutation } from '../ui'

const ROLES: Record<string, string> = { super_admin: 'Super Admin', moderator: 'Moderator', support_agent: 'Support Agent' }

export function AccountPage() {
  const admin = currentAdmin()
  const mutation = useMutation()
  const [form, setForm] = useState({ current: '', next: '', repeat: '' })

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (form.next !== form.repeat) { mutation.setError('The new passwords do not match.'); return }
    if (form.next.length < 8 || !/[A-Za-z]/.test(form.next) || !/\d/.test(form.next)) { mutation.setError('Use at least 8 characters with a letter and a number.'); return }
    const ok = await mutation.run('password', () => changePassword(form.current, form.next), 'Password changed. Use the new password the next time you sign in.')
    if (ok) setForm({ current: '', next: '', repeat: '' })
  }

  return (
    <div className="page">
      <PageHeader title="Account & Password" subtitle="Your administrator identity, assigned role and password." />
      <div className="split">
        <section className="card">
          <div className="card-head"><div><h2>Change your password</h2><p>Your current password is checked before the new one is saved. Passwords are hashed by Supabase Auth and never stored by the panel.</p></div></div>
          <div className="card-body">
            {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
            {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}
            <form className="stack" onSubmit={(event) => void submit(event)}>
              <Field label="Current password"><input className="input" type="password" required autoComplete="current-password" value={form.current} onChange={(event) => setForm({ ...form, current: event.target.value })} /></Field>
              <Field label="New password" hint="8+ characters with at least one letter and one number."><input className="input" type="password" required autoComplete="new-password" value={form.next} onChange={(event) => setForm({ ...form, next: event.target.value })} /></Field>
              <Field label="Repeat new password"><input className="input" type="password" required autoComplete="new-password" value={form.repeat} onChange={(event) => setForm({ ...form, repeat: event.target.value })} /></Field>
              <div className="form-actions"><button className="btn primary" disabled={mutation.busy === 'password'}><KeyRound size={14} aria-hidden="true" /> {mutation.busy === 'password' ? 'Saving…' : 'Change password'}</button></div>
            </form>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><div><h2>Administrator session</h2><p>Who you are signed in as in this browser tab.</p></div></div>
          <div className="card-body stack">
            <div><div className="muted small">Email</div><strong>{admin?.email}</strong></div>
            <div><div className="muted small">Name</div><strong>{admin?.profile?.full_name || admin?.profile?.username || 'Administrator'}</strong></div>
            <div><div className="muted small" style={{ marginBottom: 4 }}>Role</div><Badge tone="accent">{ROLES[admin?.role ?? ''] ?? admin?.role}</Badge></div>
            <div><div className="muted small" style={{ marginBottom: 4 }}>Permissions ({admin?.permissions.length ?? 0})</div><div className="inline-actions">{admin?.permissions.map((permission) => <span className="pill" key={permission}>{permission}</span>)}</div></div>
            <div className="form-actions" style={{ marginTop: 6 }}>
              <button type="button" className="btn danger" onClick={() => void logout()}><LogOut size={14} aria-hidden="true" /> Sign out of this tab</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
