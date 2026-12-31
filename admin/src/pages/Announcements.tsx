import { useState } from 'react'
import { Megaphone, Send, Trash2 } from 'lucide-react'
import { api } from '../api'
import { Badge, Empty, Field, formatDateTime, Loading, Notice, PageHeader, useLoad, useMutation } from '../ui'

type Announcement = { id: string; title: string; body: string; severity: 'info' | 'success' | 'warning' | 'critical'; is_published: boolean; starts_at: string; ends_at: string | null; created_at: string }
const SEVERITIES = ['info', 'success', 'warning', 'critical'] as const
const severityTone = (value: string) => value === 'critical' ? 'bad' : value === 'warning' ? 'warn' : value === 'success' ? 'good' : 'info'

export function AnnouncementsPage() {
  const list = useLoad(() => api<Announcement[]>('/api/admin/panel/announcements'), [])
  const mutation = useMutation()
  const [form, setForm] = useState({ title: '', body: '', severity: 'info' as typeof SEVERITIES[number], ends_at: '' })
  const [broadcast, setBroadcast] = useState({ title: '', body: '', severity: 'info' as typeof SEVERITIES[number], target: 'all' as 'all' | 'selected', ids: '' })
  const [lastBroadcast, setLastBroadcast] = useState<number | null>(null)

  const createAnnouncement = async (event: React.FormEvent) => {
    event.preventDefault()
    const ok = await mutation.run('ann', () => api('/api/admin/panel/announcements', { method: 'POST', body: {
      title: form.title.trim(), body: form.body.trim(), severity: form.severity, is_published: true,
      ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
    } }), 'Announcement published.')
    if (ok) { setForm({ title: '', body: '', severity: 'info', ends_at: '' }); await list.reload() }
  }
  const toggle = async (item: Announcement) => {
    const ok = await mutation.run(`a-${item.id}`, () => api(`/api/admin/panel/announcements/${item.id}`, { method: 'PATCH', body: { is_published: !item.is_published } }), item.is_published ? 'Announcement unpublished.' : 'Announcement published.')
    if (ok) await list.reload()
  }
  const remove = async (item: Announcement) => {
    if (!window.confirm(`Delete “${item.title}”?`)) return
    const ok = await mutation.run(`d-${item.id}`, () => api(`/api/admin/panel/announcements/${item.id}`, { method: 'DELETE' }), 'Announcement deleted.')
    if (ok) await list.reload()
  }
  const sendBroadcast = async (event: React.FormEvent) => {
    event.preventDefault()
    const ids = broadcast.ids.split(/[\s,]+/).map((value) => value.trim()).filter(Boolean)
    if (broadcast.target === 'selected' && !ids.length) { mutation.setError('Add at least one user ID for a targeted notification.'); return }
    setLastBroadcast(null)
    const result = await mutation.run('broadcast', async () => {
      const response = await api<{ sent: number }>('/api/admin/panel/broadcast', { method: 'POST', body: {
        title: broadcast.title.trim(), body: broadcast.body.trim(), severity: broadcast.severity, target: broadcast.target,
        ...(broadcast.target === 'selected' ? { user_ids: ids } : {}),
      } })
      setLastBroadcast(response.sent)
      return response
    }, 'Broadcast delivered to the notification inbox.')
    if (result) setBroadcast({ ...broadcast, title: '', body: '', ids: '' })
  }

  return (
    <div className="page">
      <PageHeader title="Announcements & Broadcasts" subtitle="Publish platform announcements and send direct notifications to every member or selected accounts. Delivery uses the same notification inbox people already see." />
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}{lastBroadcast !== null ? ` Sent to ${lastBroadcast} recipients.` : ''}</Notice>}

      <div className="split">
        <section className="card">
          <div className="card-head"><div><h2>Publish an announcement</h2><p>Announcements appear to everyone on the platform.</p></div></div>
          <div className="card-body">
            <form className="stack" onSubmit={(event) => void createAnnouncement(event)}>
              <Field label="Title"><input className="input" required minLength={3} maxLength={120} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Scheduled maintenance this weekend" /></Field>
              <Field label="Message"><textarea className="input" required maxLength={4000} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} placeholder="Explain what is happening and what people should expect." /></Field>
              <div className="form-grid">
                <Field label="Severity"><select className="input" value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value as typeof form.severity })}>{SEVERITIES.map((value) => <option key={value} value={value}>{value}</option>)}</select></Field>
                <Field label="Ends at (optional)"><input className="input" type="datetime-local" value={form.ends_at} onChange={(event) => setForm({ ...form, ends_at: event.target.value })} /></Field>
              </div>
              <div className="form-actions"><button className="btn primary" disabled={mutation.busy === 'ann'}><Megaphone size={14} aria-hidden="true" /> {mutation.busy === 'ann' ? 'Publishing…' : 'Publish announcement'}</button></div>
            </form>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><div><h2>Send a notification broadcast</h2><p>Straight to each member's notifications inbox.</p></div></div>
          <div className="card-body">
            <form className="stack" onSubmit={(event) => void sendBroadcast(event)}>
              <Field label="Title"><input className="input" required minLength={3} maxLength={120} value={broadcast.title} onChange={(event) => setBroadcast({ ...broadcast, title: event.target.value })} placeholder="New feature: Creator dashboard" /></Field>
              <Field label="Message"><textarea className="input" required maxLength={800} value={broadcast.body} onChange={(event) => setBroadcast({ ...broadcast, body: event.target.value })} placeholder="Keep it short and actionable." /></Field>
              <div className="form-grid">
                <Field label="Severity"><select className="input" value={broadcast.severity} onChange={(event) => setBroadcast({ ...broadcast, severity: event.target.value as typeof broadcast.severity })}>{SEVERITIES.map((value) => <option key={value} value={value}>{value}</option>)}</select></Field>
                <Field label="Audience">
                  <select className="input" value={broadcast.target} onChange={(event) => setBroadcast({ ...broadcast, target: event.target.value as 'all' | 'selected' })}>
                    <option value="all">All registered users</option><option value="selected">Selected users</option>
                  </select>
                </Field>
              </div>
              {broadcast.target === 'selected' && <Field label="User IDs" hint="Paste one or more account IDs (UUIDs) separated by commas."><textarea className="input" value={broadcast.ids} onChange={(event) => setBroadcast({ ...broadcast, ids: event.target.value })} placeholder="00000000-0000-4000-8000-000000000000" /></Field>}
              <div className="form-actions"><button className="btn primary" disabled={mutation.busy === 'broadcast'}><Send size={14} aria-hidden="true" /> {mutation.busy === 'broadcast' ? 'Sending…' : 'Send broadcast'}</button></div>
            </form>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head"><div><h2>Announcement history</h2><p>Previously published announcements.</p></div></div>
        {list.error && <div className="card-body"><Notice tone="bad">{list.error}</Notice></div>}
        {list.loading && !list.data ? <Loading /> : !list.data?.length ? <Empty title="No announcements yet" text="Publish one above and it will show up here." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Announcement</th><th>Severity</th><th>Status</th><th>Created</th><th /></tr></thead>
              <tbody>
                {list.data.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.title}</strong><span className="sub clamp-2" style={{ maxWidth: 520 }}>{item.body}</span></td>
                    <td><Badge tone={severityTone(item.severity)}>{item.severity}</Badge></td>
                    <td>{item.is_published ? <Badge tone="good">published</Badge> : <Badge tone="neutral">draft</Badge>}</td>
                    <td className="nowrap muted">{formatDateTime(item.created_at)}</td>
                    <td className="right nowrap">
                      <span className="inline-actions" style={{ justifyContent: 'flex-end' }}>
                        <button type="button" className="btn small" disabled={Boolean(mutation.busy)} onClick={() => void toggle(item)}>{item.is_published ? 'Unpublish' : 'Publish'}</button>
                        <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void remove(item)} aria-label={`Delete ${item.title}`}><Trash2 size={13} aria-hidden="true" /></button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
