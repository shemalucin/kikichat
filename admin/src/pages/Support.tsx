import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, History, Inbox, Search, Send } from 'lucide-react'
import { api, currentAdmin } from '../api'
import { Badge, Empty, formatDate, formatDateTime, Field, Loading, Modal, Notice, number, PageHeader, Pagination, StatCard, timeAgo, useLoad, useMutation } from '../ui'
import { HistoryModal } from './ModerationHistory'

type Ticket = {
  id: string; user_id: string; subject: string; category: string; priority: string; status: string; description: string; created_at: string; updated_at: string
  last_reply_at: string | null; resolved_at?: string | null; internal_note?: string
  user?: { id: string; username: string; full_name: string; avatar_url: string | null; account_status?: string; shadow_banned?: boolean; moderation_note?: string | null; created_at?: string } | null
  user_email?: string | null
}
type Stats = { tickets: Record<string, number>; unresolved_by_category: Record<string, number>; recovery_waiting: number; appeals_waiting: number }

const CATEGORIES: [string, string][] = [
  ['account', 'Account & login'], ['security', 'Security'], ['posts', 'Posts'], ['chat', 'Chat'], ['groups', 'Groups'], ['reels', 'Reels'],
  ['notifications', 'Notifications'], ['privacy', 'Privacy'], ['payments', 'Payments'], ['technical', 'Technical'], ['other', 'Other'],
]
const categoryLabel = (value: string) => CATEGORIES.find(([key]) => key === value)?.[1] ?? value
type Message = { id: string; sender_id: string; sender_role: string; body: string; created_at: string }
type Recovery = { id: string; reference: string; email: string; phone: string; username: string; details: string; email_matches: boolean; matched_user_id: string | null; status: string; admin_note: string; created_at: string; updated_at?: string }

const ticketTone = (status: string) => status === 'open' ? 'warn' : status === 'resolved' ? 'good' : status === 'closed' ? 'neutral' : 'info'
const recoveryTone = (status: string) => status === 'approved' ? 'good' : status === 'rejected' ? 'bad' : status === 'submitted' ? 'warn' : 'info'

export function SupportPage() {
  const [tab, setTab] = useState<'tickets' | 'recovery'>('tickets')
  const [status, setStatus] = useState('unresolved')
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const stats = useLoad(() => api<Stats>('/api/admin/panel/support/stats'), [])
  const tickets = useLoad(() => api<{ tickets: Ticket[]; total: number; page: number; limit: number }>(`/api/admin/panel/support/tickets?status=${status}&category=${category}&query=${encodeURIComponent(query)}&page=${page}&limit=20`), [status, category, query, page])
  const recovery = useLoad(() => api<{ reports: Recovery[] }>(`/api/admin/panel/support/recovery?status=${status}`), [status, tab])
  const mutation = useMutation()
  const [openTicket, setOpenTicket] = useState<string | null>(null)

  const updateRecovery = async (report: Recovery, next: string, note: string) => {
    const ok = await mutation.run(`rec-${report.id}`, () => api(`/api/admin/panel/support/recovery/${report.id}`, { method: 'PATCH', body: { status: next, note } }), `Recovery report ${report.reference} updated.`)
    if (ok) await recovery.reload()
  }
  const viewDocuments = async (report: Recovery) => {
    const ok = await mutation.run(`doc-${report.id}`, async () => {
      const result = await api<{ idUrl: string; selfieUrl: string }>(`/api/admin/panel/support/recovery/${report.id}/documents`)
      window.open(result.idUrl, '_blank', 'noopener,noreferrer')
      window.open(result.selfieUrl, '_blank', 'noopener,noreferrer')
    })
    if (!ok) return
  }

  return (
    <div className="page">
      <PageHeader title="Support Tickets & Help Center" subtitle="Answer account and technical questions, handle forgotten-password and suspended-account requests, and track every conversation to resolution." />
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}
      {stats.error && <Notice tone="bad">{stats.error}</Notice>}
      <div className="stat-grid">
        <StatCard label="Unresolved tickets" value={stats.data ? number(stats.data.tickets.unresolved) : '…'} tone="warn" icon={<Inbox size={14} aria-hidden="true" />} hint={stats.data ? `${number(stats.data.tickets.open)} open · ${number(stats.data.tickets.waiting_user)} waiting on member` : undefined} />
        <StatCard label="High / urgent" value={stats.data ? number(stats.data.tickets.urgent) : '…'} tone="bad" icon={<AlertTriangle size={14} aria-hidden="true" />} />
        <StatCard label="Resolved" value={stats.data ? number((stats.data.tickets.resolved ?? 0) + (stats.data.tickets.closed ?? 0)) : '…'} tone="good" icon={<CheckCircle2 size={14} aria-hidden="true" />} hint={stats.data ? `of ${number(stats.data.tickets.total)} total` : undefined} />
        <StatCard label="Recovery & appeals waiting" value={stats.data ? number(stats.data.recovery_waiting + stats.data.appeals_waiting) : '…'} tone="accent" icon={<Clock size={14} aria-hidden="true" />} hint={stats.data ? `${number(stats.data.recovery_waiting)} recovery · ${number(stats.data.appeals_waiting)} appeals` : undefined} />
      </div>
      {stats.data && Object.keys(stats.data.unresolved_by_category).length > 0 && (
        <div className="inline-actions" aria-label="Unresolved tickets by category">
          <span className="muted small">Unresolved by category:</span>
          {Object.entries(stats.data.unresolved_by_category).sort((a, b) => b[1] - a[1]).map(([key, count]) => (
            <button key={key} type="button" className={`btn small ${category === key ? 'primary' : ''}`} onClick={() => { setTab('tickets'); setStatus('unresolved'); setCategory(category === key ? 'all' : key); setPage(1) }}>{categoryLabel(key)} · {count}</button>
          ))}
        </div>
      )}
      <div className="tabs" role="tablist" aria-label="Support sections">
        <button role="tab" aria-selected={tab === 'tickets'} className={`tab ${tab === 'tickets' ? 'active' : ''}`} onClick={() => { setTab('tickets'); setStatus('unresolved'); setPage(1) }}>Support tickets</button>
        <button role="tab" aria-selected={tab === 'recovery'} className={`tab ${tab === 'recovery' ? 'active' : ''}`} onClick={() => { setTab('recovery'); setStatus('all') }}>Account recovery reports</button>
      </div>

      {tab === 'tickets' && (
        <section className="card">
          <div className="card-head">
            <div><h2>Support tickets</h2><p>{tickets.data ? number(tickets.data.total) : '…'} tickets for this filter</p></div>
          </div>
          <form className="card-body row" onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()); setPage(1) }}>
            <label className="row" style={{ flex: 1, minWidth: 200, gap: 6 }}><Search size={15} aria-hidden="true" className="muted" /><input className="input" aria-label="Search tickets" placeholder="Search subject or problem description" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
            <select className="input" style={{ width: 'auto' }} aria-label="Filter tickets by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
              <option value="unresolved">Unresolved</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="waiting_user">Waiting for user</option><option value="done">Resolved &amp; closed</option><option value="resolved">Resolved</option><option value="closed">Closed</option><option value="all">All statuses</option>
            </select>
            <select className="input" style={{ width: 'auto' }} aria-label="Filter tickets by category" value={category} onChange={(event) => { setCategory(event.target.value); setPage(1) }}>
              <option value="all">All categories</option>{CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button className="btn" type="submit">Search</button>
          </form>
          {tickets.error && <div className="card-body"><Notice tone="bad">{tickets.error}</Notice></div>}
          {tickets.loading && !tickets.data ? <Loading /> : !tickets.data?.tickets.length ? <Empty title="No support tickets" /> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Request</th><th>From</th><th>Category</th><th>Priority</th><th>Status</th><th>Updated</th><th /></tr></thead>
                <tbody>
                  {tickets.data.tickets.map((ticket) => (
                    <tr key={ticket.id}>
                      <td><strong>{ticket.subject}</strong><span className="sub clamp-2" style={{ maxWidth: 320 }}>{ticket.description}</span></td>
                      <td className="nowrap">@{ticket.user?.username ?? 'unknown'}<span className="sub">{ticket.user_email ?? ''}</span></td>
                      <td>{categoryLabel(ticket.category)}</td>
                      <td><Badge tone={ticket.priority === 'urgent' ? 'bad' : ticket.priority === 'high' ? 'warn' : 'neutral'}>{ticket.priority}</Badge></td>
                      <td><Badge tone={ticketTone(ticket.status)}>{ticket.status.replace('_', ' ')}</Badge></td>
                      <td className="nowrap muted">{timeAgo(ticket.last_reply_at ?? ticket.updated_at)}</td>
                      <td className="right"><button type="button" className="btn small" onClick={() => setOpenTicket(ticket.id)}>Open</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {tickets.data && <Pagination page={page} total={tickets.data.total} limit={tickets.data.limit} onPage={setPage} />}
        </section>
      )}

      {tab === 'recovery' && (
        <section className="card">
          <div className="card-head">
            <div><h2>Account recovery reports</h2><p>Identity-verified requests for lost or hacked accounts. Documents are only available until a decision is made.</p></div>
            <select className="input" aria-label="Filter recovery reports" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="all">All statuses</option><option value="submitted">Submitted</option><option value="in_review">In review</option><option value="more_info">More info</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
            </select>
          </div>
          {recovery.error && <div className="card-body"><Notice tone="bad">{recovery.error}</Notice></div>}
          {recovery.loading && !recovery.data ? <Loading /> : !recovery.data?.reports.length ? <Empty title="No recovery reports" /> : (
            <div className="card-body stack">
              {recovery.data.reports.map((report) => <RecoveryRow key={report.id} report={report} disabled={Boolean(mutation.busy)} onDocuments={() => void viewDocuments(report)} onUpdate={(next, note) => void updateRecovery(report, next, note)} />)}
            </div>
          )}
        </section>
      )}

      {openTicket && <TicketModal id={openTicket} onClose={() => setOpenTicket(null)} onChanged={() => { void tickets.reload(); void stats.reload() }} />}
    </div>
  )
}

function RecoveryRow({ report, disabled, onDocuments, onUpdate }: { report: Recovery; disabled: boolean; onDocuments: () => void; onUpdate: (status: string, note: string) => void }) {
  const [status, setStatus] = useState(report.status === 'submitted' ? 'in_review' : report.status)
  const [note, setNote] = useState(report.admin_note)
  return (
    <article className="card" style={{ background: 'var(--panel-2)' }}>
      <div className="card-body stack">
        <div className="spread">
          <div className="row"><strong>{report.reference}</strong><Badge tone={recoveryTone(report.status)}>{report.status.replace('_', ' ')}</Badge>{report.email_matches && <Badge tone="good">email matches</Badge>}</div>
          <span className="muted small">{formatDateTime(report.created_at)}</span>
        </div>
        <div className="kv">
          <div><small>Account email</small><strong style={{ fontSize: 13 }}>{report.email}</strong></div>
          <div><small>Username</small><strong style={{ fontSize: 13 }}>@{report.username}</strong></div>
          <div><small>Phone</small><strong style={{ fontSize: 13 }}>{report.phone}</strong></div>
          <div><small>Linked user</small><strong className="mono">{report.matched_user_id ?? 'none'}</strong></div>
        </div>
        <p className="muted small" style={{ lineHeight: 1.55 }}>{report.details}</p>
        <div className="row">
          <button type="button" className="btn small" disabled={disabled} onClick={onDocuments}>View ID &amp; selfie</button>
          <select className="input" style={{ width: 'auto' }} aria-label={`Status for ${report.reference}`} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="in_review">In review</option><option value="more_info">Need more info</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
          </select>
          <input className="input grow" placeholder="Note sent to the applicant" aria-label={`Note for ${report.reference}`} value={note} onChange={(event) => setNote(event.target.value)} />
          <button type="button" className="btn small primary" disabled={disabled} onClick={() => onUpdate(status, note)}>Update report</button>
        </div>
      </div>
    </article>
  )
}

function TicketModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { data, loading, error, reload } = useLoad(() => api<{ ticket: Ticket; messages: Message[]; other_tickets: { id: string; subject: string; status: string; created_at: string }[] }>(`/api/admin/panel/support/tickets/${id}`), [id])
  const mutation = useMutation()
  const [reply, setReply] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const canWrite = Boolean(currentAdmin()?.permissions.includes('support:write'))
  const canSeeAccounts = Boolean(currentAdmin()?.permissions.includes('users:read'))

  const send = async (status: 'waiting_user' | 'resolved') => {
    if (!reply.trim()) return
    const ok = await mutation.run(`reply-${status}`, () => api(`/api/admin/panel/support/tickets/${id}/reply`, { method: 'POST', body: { body: reply.trim(), status } }), status === 'resolved' ? 'Reply sent and ticket resolved.' : 'Reply sent to the user.')
    if (ok) { setReply(''); await reload(); onChanged() }
  }
  const update = async (patch: { status?: string; priority?: string; internal_note?: string }, success = 'Ticket updated.') => {
    const ok = await mutation.run('update', () => api(`/api/admin/panel/support/tickets/${id}`, { method: 'PATCH', body: patch }), success)
    if (ok) { await reload(); onChanged() }
  }

  const ticket = data?.ticket
  const restricted = ticket?.user && (ticket.user.account_status !== 'active' || ticket.user.shadow_banned)

  return (
    <Modal title={ticket?.subject ?? 'Support ticket'} onClose={onClose}>
      {error && <Notice tone="bad">{error}</Notice>}
      {loading && !data ? <Loading /> : data && ticket && (
        <>
          <div className="row">
            <Badge tone={ticketTone(ticket.status)}>{ticket.status.replace('_', ' ')}</Badge>
            <Badge tone={ticket.priority === 'urgent' ? 'bad' : ticket.priority === 'high' ? 'warn' : 'neutral'}>{ticket.priority}</Badge>
            <span className="muted small">{categoryLabel(ticket.category)} · opened {formatDateTime(ticket.created_at)}{ticket.resolved_at ? ` · resolved ${formatDateTime(ticket.resolved_at)}` : ''}</span>
          </div>

          <div className="kv">
            <div><small>Member</small><strong style={{ fontSize: 13 }}>@{ticket.user?.username ?? 'unknown'}</strong></div>
            <div><small>Email</small><strong style={{ fontSize: 13 }}>{ticket.user_email ?? '—'}</strong></div>
            <div><small>Account status</small><strong style={{ fontSize: 13 }}>{ticket.user?.account_status ?? '—'}{ticket.user?.shadow_banned ? ' · shadowbanned' : ''}</strong></div>
            <div><small>Member since</small><strong style={{ fontSize: 13 }}>{formatDate(ticket.user?.created_at)}</strong></div>
          </div>
          {restricted && <Notice tone="bad">This account is restricted{ticket.user?.moderation_note ? `: ${ticket.user.moderation_note}` : '.'} Review it under Suspensions &amp; Restricted Accounts.</Notice>}
          {ticket.user && canSeeAccounts && <div><button type="button" className="btn small" onClick={() => setShowHistory(true)}><History size={13} aria-hidden="true" /> Moderation history</button></div>}

          <div>
            <h3 className="section-label">Reported problem</h3>
            <p style={{ fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{ticket.description}</p>
          </div>

          <div className="stack">
            <h3 className="section-label">Conversation</h3>
            {data.messages.map((message) => (
              <div key={message.id} className="card" style={{ background: message.sender_role === 'admin' ? 'var(--accent-soft)' : 'var(--panel-2)', borderColor: message.sender_role === 'admin' ? 'var(--accent)' : 'var(--line)' }}>
                <div className="card-body">
                  <div className="spread"><strong style={{ fontSize: 12 }}>{message.sender_role === 'admin' ? 'Administrator' : 'Member'}</strong><span className="muted small">{formatDateTime(message.created_at)}</span></div>
                  <p style={{ fontSize: 13, lineHeight: 1.55, marginTop: 6, whiteSpace: 'pre-wrap' }}>{message.body}</p>
                </div>
              </div>
            ))}
            {!data.messages.length && <p className="muted small">No replies on this ticket yet.</p>}
          </div>

          {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
          {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}

          {canWrite && ticket.status !== 'closed' && (
            <form className="stack" onSubmit={(event) => { event.preventDefault(); void send('waiting_user') }}>
              <Field label="Reply to the member" hint="The member gets an in-app notification and sees the reply in Help Center > Contact us."><textarea className="input" required maxLength={6000} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a clear, helpful reply…" /></Field>
              <div className="form-actions" style={{ marginTop: 0 }}>
                <button type="button" className="btn good" disabled={Boolean(mutation.busy) || !reply.trim()} onClick={() => void send('resolved')}><CheckCircle2 size={14} aria-hidden="true" /> {mutation.busy === 'reply-resolved' ? 'Sending…' : 'Reply & resolve'}</button>
                <button className="btn primary" disabled={Boolean(mutation.busy) || !reply.trim()}><Send size={14} aria-hidden="true" /> {mutation.busy === 'reply-waiting_user' ? 'Sending…' : 'Send reply'}</button>
              </div>
            </form>
          )}

          {canWrite && (
            <>
              <div className="row">
                <label className="field" style={{ flex: 1 }}><span>Status</span>
                  <select className="input" value={ticket.status} onChange={(event) => void update({ status: event.target.value })}>
                    <option value="open">Open</option><option value="in_progress">In progress</option><option value="waiting_user">Waiting for user</option><option value="resolved">Resolved</option><option value="closed">Closed</option>
                  </select>
                </label>
                <label className="field" style={{ flex: 1 }}><span>Priority</span>
                  <select className="input" value={ticket.priority} onChange={(event) => void update({ priority: event.target.value })}>
                    <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
                  </select>
                </label>
              </div>
              <Field label="Internal note (only administrators see this)">
                <textarea className="input" maxLength={4000} value={note ?? ticket.internal_note ?? ''} onChange={(event) => setNote(event.target.value)} placeholder="Steps taken, account checks, follow-ups…" />
              </Field>
              {note !== null && note !== (ticket.internal_note ?? '') && (
                <div className="form-actions" style={{ marginTop: 0 }}><button type="button" className="btn small" disabled={Boolean(mutation.busy)} onClick={() => void update({ internal_note: note }, 'Internal note saved.').then(() => setNote(null))}>Save note</button></div>
              )}
            </>
          )}

          {ticket.category === 'account' || ticket.category === 'security' ? (
            <Notice>Login or account-access problem? If the member cannot sign in, check the Account recovery reports tab for an identity-verified request, and Suspensions &amp; Restricted Accounts for appeals.</Notice>
          ) : null}

          {data.other_tickets.length > 0 && (
            <div>
              <h3 className="section-label">Other requests from this member</h3>
              <div className="stack" style={{ gap: 6 }}>
                {data.other_tickets.map((other) => <div key={other.id} className="spread small"><span>{other.subject}</span><span className="inline-actions"><Badge tone={ticketTone(other.status)}>{other.status.replace('_', ' ')}</Badge><span className="muted">{formatDate(other.created_at)}</span></span></div>)}
              </div>
            </div>
          )}
          {showHistory && ticket.user && <HistoryModal user={ticket.user} onClose={() => setShowHistory(false)} />}
        </>
      )}
    </Modal>
  )
}
