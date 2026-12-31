import { RichText } from '../../emoji/RichText'
import { EmojiField } from '../../emoji/EmojiField'
import { ArrowLeft, CheckCircle2, ChevronRight, MessageSquareText, Send } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { authedCall, json } from './api'
import { supabase } from '../../lib/supabase'
import { formatDateTime } from './helpContent'

type Ticket = {
  id: string
  subject: string
  category: string
  status: string
  description?: string
  created_at: string
  updated_at?: string
}
type TicketMessage = { id: string; sender_role: string; body: string; created_at: string }

const CATEGORIES: [string, string][] = [
  ['account', 'Account'],
  ['security', 'Security & sign-in'],
  ['posts', 'Posts & stories'],
  ['chat', 'Messaging'],
  ['groups', 'Groups & communities'],
  ['reels', 'Reels & Spotlight'],
  ['notifications', 'Notifications'],
  ['privacy', 'Privacy'],
  ['payments', 'Payments'],
  ['technical', 'Bug or technical problem'],
  ['other', 'Something else'],
]

const STATUS: Record<string, { label: string; tone: 'wait' | 'progress' | 'good' }> = {
  open: { label: 'Open', tone: 'progress' },
  in_progress: { label: 'In progress', tone: 'progress' },
  waiting_user: { label: 'Waiting for your reply', tone: 'good' },
  resolved: { label: 'Resolved', tone: 'good' },
  closed: { label: 'Closed', tone: 'wait' },
}
const statusMeta = (status: string) => STATUS[status] ?? { label: status.replaceAll('_', ' '), tone: 'wait' as const }

export function HelpContact() {
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [thread, setThread] = useState<{ ticket: Ticket; messages: TicketMessage[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [needsSignIn, setNeedsSignIn] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session) {
        setNeedsSignIn(true)
        setTickets([])
        return
      }
      setNeedsSignIn(false)
      const response = await authedCall<{ tickets: Ticket[] }>('/help/tickets')
      setTickets(response.tickets ?? [])
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not load your support requests.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const openThread = async (ticket: Ticket) => {
    setError('')
    setNotice('')
    setThread({ ticket, messages: [] })
    try {
      const response = await authedCall<{ messages: TicketMessage[] }>(`/help/tickets/${ticket.id}/messages`)
      setThread({ ticket, messages: response.messages ?? [] })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not open this request.')
    }
  }

  const sendTicket = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = Object.fromEntries(new FormData(form)) as { subject: string; category: string; description: string }
    if (data.subject.trim().length < 5) {
      setError('Add a subject with at least 5 characters.')
      return
    }
    if (data.description.trim().length < 20) {
      setError('Describe what happened with at least 20 characters.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await authedCall<{ ticket: Ticket }>(
        '/help/tickets',
        json({ ...data, priority: 'normal' }),
      )
      form.reset()
      setNotice('Your message was sent to the administrators. Replies appear here and in your notifications.')
      await load()
      setThread({ ticket: response.ticket, messages: [] })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not send your message. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const sendReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!thread) return
    const form = event.currentTarget
    const body = String(new FormData(form).get('body') ?? '').trim()
    if (!body) return
    setBusy(true)
    setError('')
    try {
      await authedCall(`/help/tickets/${thread.ticket.id}/messages`, json({ body }))
      form.reset()
      const updated = { ...thread.ticket, status: 'open' }
      await openThread(updated)
      void load()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not send your reply. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (needsSignIn) {
    return (
      <section className="hcx-panel hcx-contact" aria-labelledby="hcx-contact-heading">
        <div className="hcx-section-head">
          <div>
            <p className="hcx-kicker">Contact us</p>
            <h2 id="hcx-contact-heading">Sign in to contact <em>support.</em></h2>
            <p className="hcx-sub">Your support requests are private and linked to your KikiChat account. Sign in first to send a message and view administrator replies.</p>
          </div>
        </div>
        <a className="hcx-btn hcx-btn--primary" href="/">Sign in to KikiChat</a>
      </section>
    )
  }

  return (
    <section className="hcx-panel hcx-contact" aria-labelledby="hcx-contact-heading">
      <div className="hcx-section-head">
        <div>
          <p className="hcx-kicker">Contact us</p>
          <h2 id="hcx-contact-heading">
            Message the <em>administrators.</em>
          </h2>
          <p className="hcx-sub">
            Questions, feedback or a bug? Send a message to the KikiChat administrators. Lost access to your account?
            Use <strong>Report a problem</strong> instead so we can verify your identity.
          </p>
        </div>
      </div>

      {error && (
        <p className="hcx-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="hcx-success" role="status">
          <CheckCircle2 size={16} aria-hidden="true" /> {notice}
        </p>
      )}

      {thread ? (
        <div className="hcx-thread">
          <button type="button" className="hcx-linkbtn" onClick={() => setThread(null)}>
            <ArrowLeft size={14} aria-hidden="true" /> All requests
          </button>
          <header className="hcx-thread-head">
            <div>
              <span className="hcx-side-label">
                {CATEGORIES.find(([value]) => value === thread.ticket.category)?.[1] ?? thread.ticket.category} ·{' '}
                {formatDateTime(thread.ticket.created_at)}
              </span>
              <h3>{thread.ticket.subject}</h3>
            </div>
            <span className="hcx-status" data-tone={statusMeta(thread.ticket.status).tone}>
              {statusMeta(thread.ticket.status).label}
            </span>
          </header>
          {thread.ticket.description && <p className="hcx-thread-desc"><RichText text={thread.ticket.description}/></p>}

          <div className="hcx-thread-messages">
            {thread.messages.map((message) => (
              <article key={message.id} className="hcx-ticket-msg" data-role={message.sender_role}>
                <small>
                  {message.sender_role === 'admin' ? 'Administrator' : 'You'} · {formatDateTime(message.created_at)}
                </small>
                <p><RichText text={message.body}/></p>
              </article>
            ))}
            {thread.messages.length === 0 && (
              <p className="hcx-empty-line">
                <MessageSquareText size={15} aria-hidden="true" /> No replies yet — the administrators will answer in
                this thread.
              </p>
            )}
          </div>

          {thread.ticket.status !== 'closed' ? (
            <form className="hcx-reply-form" onSubmit={sendReply}>
              <label className="hcx-field">
                <span>Add a reply</span>
                <EmojiField><textarea name="body" rows={2} maxLength={6000} required placeholder="Write your reply…" /></EmojiField>
              </label>
              <button type="submit" className="hcx-btn hcx-btn--primary" disabled={busy}>
                {busy ? 'Sending…' : 'Reply'} {!busy && <Send size={15} aria-hidden="true" />}
              </button>
            </form>
          ) : (
            <p className="hcx-empty-line">This request is closed. Create a new message if you still need help.</p>
          )}
        </div>
      ) : (
        <>
          <form className="hcx-form" onSubmit={sendTicket} noValidate>
            <div className="hcx-grid2">
              <label className="hcx-field">
                <span>Subject</span>
                <EmojiField><input name="subject" required minLength={5} maxLength={140} placeholder="Short summary of the issue" /></EmojiField>
              </label>
              <label className="hcx-field">
                <span>Topic</span>
                <select name="category" defaultValue="account">
                  {CATEGORIES.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="hcx-field hcx-field--wide">
                <span>What happened?</span>
                <EmojiField><textarea
                  name="description"
                  required
                  minLength={20}
                  maxLength={6000}
                  rows={4}
                  placeholder="Tell us what you were doing, what went wrong and what you expected to happen."
                /></EmojiField>
                <small className="hcx-hint">At least 20 characters. Do not include passwords or one-time codes.</small>
              </label>
            </div>
            <div className="hcx-form-actions">
              <button type="submit" className="hcx-btn hcx-btn--primary" disabled={busy}>
                {busy ? 'Sending…' : 'Send to administrator'} {!busy && <Send size={15} aria-hidden="true" />}
              </button>
            </div>
          </form>

          <div className="hcx-requests">
            <h3>Your requests</h3>
            {loading && <p className="hcx-empty-line">Loading your requests…</p>}
            {!loading && tickets.length === 0 && !error && (
              <p className="hcx-empty-line">You haven’t contacted the administrators yet.</p>
            )}
            {tickets.length > 0 && (
              <ul className="hcx-request-list">
                {tickets.map((ticket) => (
                  <li key={ticket.id}>
                    <button type="button" onClick={() => void openThread(ticket)}>
                      <span>
                        <strong>{ticket.subject}</strong>
                        <small>{formatDateTime(ticket.created_at)}</small>
                      </span>
                      <span className="hcx-status" data-tone={statusMeta(ticket.status).tone}>
                        {statusMeta(ticket.status).label}
                      </span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  )
}
