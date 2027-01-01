import { useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { MessageSquare } from 'lucide-react'
import { adminFetcher, request } from '../api'
import type { AdminRole, SupportTicket, TicketMessage } from '../types'
import { EmptyState, ErrorBanner, LoadingState, PageTitle, StatusPill } from './shared'

export function SupportPage({ token }: { token: string; role: AdminRole }) {
  const [status, setStatus] = useState('all')
  const [selected, setSelected] = useState<SupportTicket | null>(null)
  const [reply, setReply] = useState('')
  const [notice, setNotice] = useState('')
  const listKey = [`/help/admin/tickets?status=${encodeURIComponent(status)}`, token] as const
  const tickets = useSWR<{ tickets: SupportTicket[] }>(listKey, adminFetcher<{ tickets: SupportTicket[] }>, { revalidateOnFocus: false })
  const threadKey = selected ? [`/help/tickets/${selected.id}/messages`, token] as const : null
  const thread = useSWR<{ messages: TicketMessage[] }>(threadKey, adminFetcher<{ messages: TicketMessage[] }>, { revalidateOnFocus: false })

  const setTicketStatus = async (nextStatus: string) => {
    if (!selected) return
    try {
      await request(`/help/admin/tickets/${selected.id}`, token, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) })
      setSelected({ ...selected, status: nextStatus })
      setNotice('Ticket status updated.')
      await tickets.mutate()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Ticket status could not be updated.')
    }
  }

  const sendReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selected || reply.trim().length < 1) return
    try {
      await request(`/help/admin/tickets/${selected.id}/reply`, token, { method: 'POST', body: JSON.stringify({ body: reply.trim() }) })
      setReply('')
      setNotice('Reply sent to the ticket owner.')
      await Promise.all([thread.mutate(), tickets.mutate()])
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Reply could not be sent.')
    }
  }

  return <>
    <PageTitle title="Support tickets" description="Read and respond to account-linked tickets. Every request is authorized and stored by the existing support API." action={<select className="select-field" aria-label="Filter support tickets" value={status} onChange={(event) => { setStatus(event.target.value); setSelected(null) }}><option value="all">All statuses</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="waiting_user">Waiting for user</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select>} />
    <ErrorBanner error={tickets.error || thread.error} onRetry={() => { void tickets.mutate(); void thread.mutate() }} />
    {notice && <p className="notice-line is-accent" role="status">{notice}</p>}
    {tickets.isLoading && !tickets.data ? <LoadingState /> : (
      <section className="panel detail-layout">
        <div><div className="panel-head"><div><h2>Requests</h2><p>{tickets.data?.tickets.length ?? 0} returned by the API</p></div></div>
          {!tickets.data?.tickets.length ? <EmptyState title="No support tickets" detail="No ticket records match this filter." icon={MessageSquare} /> : <div className="ticket-list">{tickets.data.tickets.map((ticket) => <button key={ticket.id} className={selected?.id === ticket.id ? 'ticket-item is-selected' : 'ticket-item'} onClick={() => { setSelected(ticket); setNotice('') }}><strong>{ticket.subject}</strong><small>{ticket.category} · {ticket.priority} · {new Date(ticket.created_at).toLocaleDateString()}</small><small>{ticket.user_id}</small></button>)}</div>}
        </div>
        <div>
          {!selected ? <EmptyState title="Select a request" detail="Ticket contents remain hidden until an authorized support agent opens a specific request." icon={MessageSquare} /> : <div className="thread">
            <div className="panel-head"><div><h2>{selected.subject}</h2><p>{selected.category} · {selected.user_id}</p></div><StatusPill value={selected.status} /></div>
            <p className="panel-description">{selected.description}</p>
            <label className="form-field">Ticket status<select className="select-field" value={selected.status} onChange={(event) => void setTicketStatus(event.target.value)}><option value="open">Open</option><option value="in_progress">In progress</option><option value="waiting_user">Waiting for user</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></label>
            {thread.isLoading ? <LoadingState label="Loading ticket messages…" /> : (thread.data?.messages ?? []).map((message) => <article className="thread-message" key={message.id}><small>{message.sender_role === 'admin' ? 'Support team' : 'Member'} · {new Date(message.created_at).toLocaleString()}</small><p>{message.body}</p></article>)}
            {!thread.isLoading && !thread.data?.messages.length && <p className="panel-description">No replies have been added to this ticket yet.</p>}
            {selected.status !== 'closed' && <form className="thread-form" onSubmit={sendReply}><label className="form-field">Reply to member<textarea required maxLength={6000} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a clear response. Never request passwords or one-time codes." /></label><div><button className="button button-primary" type="submit" disabled={!reply.trim()}>Send reply</button></div></form>}
          </div>}
        </div>
      </section>
    )}
  </>
}
