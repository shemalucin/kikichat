import { useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { Megaphone } from 'lucide-react'
import { adminFetcher, request } from '../api'
import type { AdminRole, Announcement } from '../types'
import { EmptyState, ErrorBanner, LoadingState, PageTitle, StatusPill } from './shared'

export function AnnouncementsPage({ token }: { token: string; role: AdminRole }) {
  const [form, setForm] = useState({ title: '', body: '', severity: 'info' })
  const [notice, setNotice] = useState('')
  const key = ['/admin/announcements', token] as const
  const result = useSWR<Announcement[]>(key, adminFetcher<Announcement[]>, { revalidateOnFocus: false })
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    try {
      await request('/admin/announcements', token, { method: 'POST', body: JSON.stringify({ ...form, is_published: true }) })
      setForm({ title: '', body: '', severity: 'info' })
      setNotice('Announcement published through the existing API.')
      await result.mutate()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Announcement was not published.')
    }
  }

  return <>
    <PageTitle title="Announcements" description="Publish platform notices using the existing system_announcements API. Scheduling and editing endpoints are not available in this backend." />
    <ErrorBanner error={result.error} onRetry={() => void result.mutate()} />
    {notice && <p className="notice-line is-accent" role="status">{notice}</p>}
    <section className="panel">
      <div className="panel-head"><div><h2>Publish a notice</h2><p>Publishing is immediate and audited.</p></div></div>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="form-field">Title<input required minLength={3} maxLength={120} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
          <label className="form-field">Severity<select value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value })}><option value="info">Information</option><option value="success">Success</option><option value="warning">Warning</option><option value="critical">Critical</option></select></label>
          <label className="form-field full">Message<textarea required maxLength={4000} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} /></label>
        </div>
        <div className="form-actions"><button className="button button-primary" type="submit" disabled={!form.title.trim() || !form.body.trim()}>Publish now</button></div>
      </form>
    </section>
    <section className="panel"><div className="panel-head"><div><h2>Published history</h2><p>Only records returned by the live backend are shown.</p></div></div>
      {result.isLoading && !result.data ? <LoadingState /> : !result.data?.length ? <EmptyState title="No announcement history" detail="No announcements were returned by the API." icon={Megaphone} /> : result.data.map((item) => <article className="request-card" key={item.id}><div className="panel-head"><StatusPill value={item.severity} /><span className="cell-muted">{new Date(item.created_at).toLocaleString()}</span></div><h3>{item.title}</h3><p>{item.body}</p><StatusPill value={item.is_published ? 'published' : 'draft'} /></article>)}
    </section>
  </>
}
