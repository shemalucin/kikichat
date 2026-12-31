import { useState } from 'react'
import { BadgeCheck, ExternalLink } from 'lucide-react'
import { api } from '../api'
import { Badge, Field, formatDate, formatDateTime, Loading, Modal, Notice, number, timeAgo, useLoad, useMutation } from '../ui'

type Detail = {
  request: { id: string; user_id: string; kind: string; reason: string; category: string; known_as: string; links: string[]; status: string; review_note: string; created_at: string; reviewed_at: string | null }
  profile: { username: string; full_name: string; avatar_url: string | null; biography: string | null; website: string | null; created_at: string; account_status: string; warning_count: number | null; shadow_banned: boolean } | null
  account: { email: string | null; email_confirmed: boolean; last_sign_in_at: string | null; joined_at: string | null }
  badges: { kind: string; created_at: string }[]
  previous_requests: { id: string; kind: string; status: string; review_note: string; created_at: string }[]
  violations: { id: string; category: string; severity: string; summary: string; created_at: string }[]
  counts: { posts: number; followers: number; following: number; reports: number }
}

const CATEGORY: Record<string, string> = { creator: 'Creator', public_figure: 'Public figure', brand: 'Brand or business', organization: 'Organization', journalist: 'Journalist or media', other: 'Other' }

/** Full review of one verification application: the application itself plus the applicant's account record. */
export function VerificationReview({ id, canReview, onClose, onDecided }: { id: string; canReview: boolean; onClose: () => void; onDecided: () => void }) {
  const { data, loading, error } = useLoad(() => api<Detail>(`/api/admin/panel/verification/${id}`), [id])
  const mutation = useMutation()
  const [note, setNote] = useState('')

  const decide = async (status: 'approved' | 'rejected') => {
    const ok = await mutation.run(status, () => api(`/api/admin/panel/verification/${id}`, { method: 'PATCH', body: { status, note } }))
    if (ok) { onDecided(); onClose() }
  }

  const pending = data?.request.status === 'pending'
  const footer = pending && canReview ? (
    <>
      <button type="button" className="btn danger" disabled={Boolean(mutation.busy)} onClick={() => void decide('rejected')}>{mutation.busy === 'rejected' ? 'Rejecting…' : 'Reject'}</button>
      <button type="button" className="btn primary" disabled={Boolean(mutation.busy)} onClick={() => void decide('approved')}><BadgeCheck size={14} aria-hidden="true" /> {mutation.busy === 'approved' ? 'Approving…' : 'Approve & grant badge'}</button>
    </>
  ) : undefined

  return (
    <Modal title="Verification application" onClose={onClose} footer={footer}>
      {error && <Notice tone="bad">{error}</Notice>}
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {loading && !data ? <Loading /> : data && (
        <div className="stack">
          <div className="spread">
            <div className="cell-main">
              {data.profile?.avatar_url ? <img className="avatar" src={data.profile.avatar_url} alt="" /> : <span className="avatar avatar-fallback">{(data.profile?.full_name || data.profile?.username || '?').slice(0, 1).toUpperCase()}</span>}
              <div><strong>{data.profile?.full_name || 'Member'}</strong><span className="sub">@{data.profile?.username} · {data.account.email ?? 'no email'}</span></div>
            </div>
            <div className="inline-actions">
              <Badge tone={data.request.kind === 'premium' ? 'accent' : 'info'}>{data.request.kind}</Badge>
              <Badge tone={data.request.status === 'approved' ? 'good' : data.request.status === 'rejected' ? 'bad' : 'warn'}>{data.request.status}</Badge>
            </div>
          </div>

          <div className="kv">
            <div><small>Category</small><strong style={{ fontSize: 13 }}>{CATEGORY[data.request.category] ?? data.request.category}</strong></div>
            <div><small>Known as</small><strong style={{ fontSize: 13 }}>{data.request.known_as || '—'}</strong></div>
            <div><small>Applied</small><strong style={{ fontSize: 13 }}>{formatDateTime(data.request.created_at)}</strong></div>
            <div><small>Account status</small><strong style={{ fontSize: 13 }}>{data.profile?.account_status ?? 'unknown'}{data.profile?.shadow_banned ? ' · shadowbanned' : ''}</strong></div>
          </div>

          <div>
            <h3 className="section-label">Why they should be verified</h3>
            <p style={{ fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{data.request.reason}</p>
          </div>

          {data.request.links.length > 0 && (
            <div>
              <h3 className="section-label">Supporting links</h3>
              <ul className="stack" style={{ listStyle: 'none', padding: 0, gap: 6 }}>
                {data.request.links.map((link) => (
                  <li key={link}><a className="link" href={link} target="_blank" rel="noopener noreferrer nofollow">{link} <ExternalLink size={12} aria-hidden="true" /></a></li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="section-label">Account details</h3>
            <div className="kv">
              <div><small>Joined</small><strong style={{ fontSize: 13 }}>{formatDate(data.account.joined_at)}</strong></div>
              <div><small>Last sign-in</small><strong style={{ fontSize: 13 }}>{timeAgo(data.account.last_sign_in_at)}</strong></div>
              <div><small>Email confirmed</small><strong style={{ fontSize: 13 }}>{data.account.email_confirmed ? 'Yes' : 'No'}</strong></div>
              <div><small>Posts</small><strong style={{ fontSize: 13 }}>{number(data.counts.posts)}</strong></div>
              <div><small>Followers</small><strong style={{ fontSize: 13 }}>{number(data.counts.followers)}</strong></div>
              <div><small>Following</small><strong style={{ fontSize: 13 }}>{number(data.counts.following)}</strong></div>
              <div><small>Reports against</small><strong style={{ fontSize: 13 }}>{number(data.counts.reports)}</strong></div>
              <div><small>Warnings</small><strong style={{ fontSize: 13 }}>{number(data.profile?.warning_count ?? 0)}</strong></div>
            </div>
            {data.profile?.biography && <p className="muted small" style={{ marginTop: 8, lineHeight: 1.55 }}>{data.profile.biography}</p>}
            {data.profile?.website && <a className="link small" href={data.profile.website} target="_blank" rel="noopener noreferrer nofollow">{data.profile.website}</a>}
          </div>

          <div className="inline-actions">
            <span className="muted small">Current badges:</span>
            {data.badges.length ? data.badges.map((badge) => <Badge key={badge.kind} tone={badge.kind === 'premium' ? 'accent' : 'info'}>{badge.kind}</Badge>) : <span className="muted small">none</span>}
          </div>

          {data.violations.length > 0 && (
            <div>
              <h3 className="section-label">Recorded violations</h3>
              <div className="stack" style={{ gap: 6 }}>
                {data.violations.map((violation) => (
                  <div key={violation.id} className="spread small"><span><Badge tone={violation.severity === 'high' ? 'bad' : 'warn'}>{violation.severity}</Badge> {violation.category} · {violation.summary}</span><span className="muted">{formatDate(violation.created_at)}</span></div>
                ))}
              </div>
            </div>
          )}

          {data.previous_requests.length > 0 && (
            <div>
              <h3 className="section-label">Previous applications</h3>
              <div className="stack" style={{ gap: 6 }}>
                {data.previous_requests.map((previous) => (
                  <div key={previous.id} className="spread small"><span>{previous.kind} · <Badge tone={previous.status === 'approved' ? 'good' : previous.status === 'rejected' ? 'bad' : 'warn'}>{previous.status}</Badge>{previous.review_note ? ` · ${previous.review_note}` : ''}</span><span className="muted">{formatDate(previous.created_at)}</span></div>
                ))}
              </div>
            </div>
          )}

          {pending && canReview && <Field label="Note for the applicant (optional)" hint="Sent with the decision notification."><textarea className="input" maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Explain the decision…" /></Field>}
          {!pending && data.request.review_note && <Notice>Decision note: {data.request.review_note}</Notice>}
        </div>
      )}
    </Modal>
  )
}
