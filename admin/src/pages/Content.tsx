import { useState } from 'react'
import { Check, EyeOff, Search, Trash2 } from 'lucide-react'
import { api } from '../api'
import { Badge, Empty, formatDateTime, Loading, Notice, number, PageHeader, Pagination, useLoad, useMutation } from '../ui'

type Item = {
  id: string; type: 'post' | 'comment' | 'story'; author_id: string; text: string | null; media_type?: string
  media_url?: string | null; thumbnail_url?: string | null; external_url?: string | null; post_id?: string
  moderation_status: string; flags?: { shadow_hidden?: boolean; is_pinned?: boolean; expired?: boolean }
  created_at: string; author?: { id: string; username: string; full_name: string; avatar_url: string | null } | null
  metrics?: { likes: number; comments: number }
}
type Response = { items: Item[]; total: number; page: number; limit: number }

const TYPES = ['post', 'comment', 'story'] as const
const tone = (status: string) => status === 'approved' ? 'good' : status === 'removed' ? 'bad' : status === 'review' ? 'warn' : 'neutral'

export function ContentPage() {
  const [type, setType] = useState<typeof TYPES[number]>('post')
  const [status, setStatus] = useState('all')
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const mutation = useMutation()
  const { data, loading, error, reload } = useLoad(() => {
    const params = new URLSearchParams({ type, status, page: String(page), limit: '20' })
    if (query) params.set('query', query)
    return api<Response>(`/api/admin/panel/content?${params}`)
  }, [type, status, query, page])

  const moderate = (item: Item, next: string) => mutation.run(`m-${item.id}`, () => api(`/api/admin/panel/content/${item.type}/${item.id}/moderation`, { method: 'PATCH', body: { status: next } }), `Content marked ${next}.`).then((ok) => { if (ok) void reload() })
  const remove = (item: Item) => {
    if (!window.confirm('Permanently delete this content? This cannot be undone.')) return
    void mutation.run(`d-${item.id}`, () => api(`/api/admin/panel/content/${item.type}/${item.id}`, { method: 'DELETE' }), 'Content deleted.').then((ok) => { if (ok) void reload() })
  }

  const media = (item: Item) => {
    const src = item.thumbnail_url || (item.media_type === 'image' ? item.media_url : null)
    if (src && /^https?:\/\//i.test(src)) return <img className="thumb" src={src} alt="" loading="lazy" />
    if (item.media_type === 'video') return <span className="thumb" style={{ display: 'grid', placeItems: 'center' }}><span className="pill">video</span></span>
    return null
  }

  return (
    <div className="page">
      <PageHeader title="Content Moderation" subtitle="Review posts, comments and stories. Hiding content removes it from the public API immediately; restoring makes it visible again." />
      {error && <Notice tone="bad">{error}</Notice>}
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}
      <section className="card">
        <div className="card-head">
          <div><h2>Moderation queue</h2><p>Newest content first · {data ? number(data.total) : '…'} items</p></div>
          <div className="tabs" role="tablist" aria-label="Content type">
            {TYPES.map((value) => <button key={value} role="tab" aria-selected={type === value} className={`tab ${type === value ? 'active' : ''}`} onClick={() => { setType(value); setStatus('all'); setPage(1) }}>{value}s</button>)}
          </div>
        </div>
        <div className="toolbar">
          <form className="row" style={{ flex: 1, minWidth: 230 }} onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(draft.trim()) }}>
            <Search size={15} aria-hidden="true" className="muted" />
            <input className="input grow" placeholder={`Search ${type}s`} aria-label={`Search ${type}s`} value={draft} onChange={(event) => setDraft(event.target.value)} />
            <button className="btn" type="submit">Search</button>
          </form>
          <select className="input" aria-label="Filter by moderation status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
            <option value="all">All statuses</option><option value="approved">Approved</option><option value="review">Held for review</option><option value="pending">Pending</option><option value="removed">Removed</option>
          </select>
        </div>
        {loading && !data ? <Loading /> : !data?.items.length ? <Empty title="Nothing to moderate" text="No content matches these filters." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Content</th><th>Author</th><th>Status</th><th>Activity</th><th>Created</th><th /></tr></thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={`${item.type}-${item.id}`}>
                    <td>
                      <div className="cell-main">
                        {media(item)}
                        <div style={{ minWidth: 0 }}>
                          <span className="clamp-2" style={{ maxWidth: 420 }}>{item.text || <em className="muted">No text</em>}</span>
                          <span className="sub">
                            {item.media_type ?? item.type}
                            {item.post_id ? ` · on post ${item.post_id.slice(0, 8)}` : ''}
                            {item.flags?.shadow_hidden ? ' · shadow-hidden' : ''}{item.flags?.is_pinned ? ' · pinned' : ''}{item.flags?.expired ? ' · expired' : ''}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="nowrap">@{item.author?.username ?? 'unknown'}<span className="sub">{item.author?.full_name}</span></td>
                    <td><Badge tone={tone(item.moderation_status)}>{item.moderation_status}</Badge></td>
                    <td className="nowrap muted">{item.metrics ? `${number(item.metrics.likes)} likes · ${number(item.metrics.comments)} comments` : '—'}</td>
                    <td className="nowrap muted">{formatDateTime(item.created_at)}</td>
                    <td className="right nowrap">
                      <span className="inline-actions" style={{ justifyContent: 'flex-end' }}>
                        {item.moderation_status !== 'approved' && <button type="button" className="btn small good" disabled={Boolean(mutation.busy)} onClick={() => void moderate(item, 'approved')}><Check size={13} aria-hidden="true" /> Restore</button>}
                        {item.moderation_status !== 'removed' && <button type="button" className="btn small" disabled={Boolean(mutation.busy)} onClick={() => void moderate(item, 'review')}><EyeOff size={13} aria-hidden="true" /> Hold</button>}
                        {item.moderation_status !== 'removed' && <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void moderate(item, 'removed')}>Hide</button>}
                        <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => remove(item)} aria-label="Delete permanently"><Trash2 size={13} aria-hidden="true" /></button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={page} total={data.total} limit={data.limit} onPage={setPage} />}
      </section>
    </div>
  )
}
