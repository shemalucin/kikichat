import { useState } from 'react'
import { Megaphone, Plus, Trash2 } from 'lucide-react'
import { api } from '../api'
import { Badge, Empty, Field, formatDateTime, Loading, money, Notice, number, PageHeader, StatCard, useLoad, useMutation } from '../ui'

type Campaign = { id: string; title: string; body: string; advertiser_name: string; target_url: string; image_url: string | null; placement: string; status: string; budget_cents: number; spent_cents: number; starts_at: string | null; ends_at: string | null; created_at: string }
type Transaction = { id: string; user_id: string; kind: string; amount_cents: number; currency: string; status: string; provider_ref: string; note: string; created_at: string; profiles?: { username: string; full_name: string } | null }
type Data = {
  campaigns: Campaign[]
  transactions: Transaction[]
  summary: { campaigns_total: number; campaigns_pending: number; campaigns_active: number; budget_cents: number; spent_cents: number; revenue_cents: number; payouts_cents: number; net_cents: number; pending_cents: number; transactions: number }
}
const campaignTone = (status: string) => status === 'approved' ? 'good' : status === 'rejected' ? 'bad' : status === 'pending' ? 'warn' : 'neutral'

export function MonetizationPage() {
  const { data, loading, error, reload } = useLoad(() => api<Data>('/api/admin/panel/monetization'), [])
  const mutation = useMutation()
  const [campaign, setCampaign] = useState({ title: '', advertiser_name: '', target_url: '', image_url: '', placement: 'feed', budget: '50', body: '' })
  const [tx, setTx] = useState({ username: '', kind: 'subscription', amount: '9.99', currency: 'USD', status: 'completed', note: '' })

  const createCampaign = async (event: React.FormEvent) => {
    event.preventDefault()
    const ok = await mutation.run('campaign', () => api('/api/admin/panel/monetization/campaigns', { method: 'POST', body: {
      title: campaign.title.trim(), body: campaign.body.trim(), advertiser_name: campaign.advertiser_name.trim(), target_url: campaign.target_url.trim(),
      image_url: campaign.image_url.trim() || null, placement: campaign.placement, budget_cents: Math.max(0, Math.round(Number(campaign.budget) * 100) || 0),
    } }), 'Campaign created and sent for review.')
    if (ok) { setCampaign({ title: '', advertiser_name: '', target_url: '', image_url: '', placement: 'feed', budget: '50', body: '' }); await reload() }
  }
  const setCampaignStatus = async (item: Campaign, status: string) => {
    const ok = await mutation.run(`${item.id}-${status}`, () => api(`/api/admin/panel/monetization/campaigns/${item.id}`, { method: 'PATCH', body: { status } }), `Campaign ${status}.`)
    if (ok) await reload()
  }
  const removeCampaign = async (item: Campaign) => {
    if (!window.confirm(`Delete campaign “${item.title}”?`)) return
    const ok = await mutation.run(`d-${item.id}`, () => api(`/api/admin/panel/monetization/campaigns/${item.id}`, { method: 'DELETE' }), 'Campaign deleted.')
    if (ok) await reload()
  }
  const recordTx = async (event: React.FormEvent) => {
    event.preventDefault()
    const ok = await mutation.run('tx', () => api('/api/admin/panel/monetization/transactions', { method: 'POST', body: {
      username: tx.username.trim(), kind: tx.kind, amount_cents: Math.round(Number(tx.amount) * 100), currency: tx.currency.toUpperCase(), status: tx.status, note: tx.note.trim(),
    } }), 'Transaction recorded.')
    if (ok) { setTx({ ...tx, username: '', amount: '', note: '' }); await reload() }
  }

  return (
    <div className="page">
      <PageHeader title="Ads & Monetization" subtitle="Review and approve paid promotions, publish them to the website placements, and monitor subscriptions, coins, payouts and platform revenue from the wallet ledger." />
      {error && <Notice tone="bad">{error}</Notice>}
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}
      {loading && !data ? <Loading /> : data && (
        <>
          <div className="stat-grid">
            <StatCard label="Revenue (completed)" value={money(data.summary.revenue_cents)} tone="good" hint={`${number(data.summary.transactions)} ledger entries`} />
            <StatCard label="Payouts" value={money(data.summary.payouts_cents)} hint="Completed payouts to creators" />
            <StatCard label="Net revenue" value={money(data.summary.net_cents)} tone="accent" hint={`${money(data.summary.pending_cents)} still pending`} />
            <StatCard label="Ad campaigns" value={`${number(data.summary.campaigns_active)} active`} hint={`${number(data.summary.campaigns_pending)} awaiting review · ${money(data.summary.budget_cents)} booked`} />
          </div>

          <div className="split">
            <section className="card">
              <div className="card-head"><div><h2>Ad campaigns</h2><p>Approved campaigns that are inside their schedule are served by the public ads endpoint.</p></div></div>
              {data.campaigns.length ? (
                <div className="card-body flush table-wrap">
                  <table>
                    <thead><tr><th>Campaign</th><th>Placement</th><th>Budget</th><th>Status</th><th /></tr></thead>
                    <tbody>
                      {data.campaigns.map((item) => (
                        <tr key={item.id}>
                          <td><strong>{item.title}</strong><span className="sub">{item.advertiser_name || 'House ad'} · {item.target_url}</span><span className="sub clamp-2" style={{ maxWidth: 340 }}>{item.body}</span></td>
                          <td><Badge tone="neutral">{item.placement}</Badge></td>
                          <td className="nowrap">{money(item.budget_cents)}<span className="sub">{money(item.spent_cents)} spent</span></td>
                          <td><Badge tone={campaignTone(item.status)}>{item.status}</Badge></td>
                          <td className="right nowrap">
                            <span className="inline-actions" style={{ justifyContent: 'flex-end' }}>
                              {item.status === 'pending' && <button type="button" className="btn small good" disabled={Boolean(mutation.busy)} onClick={() => void setCampaignStatus(item, 'approved')}>Approve</button>}
                              {item.status === 'pending' && <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void setCampaignStatus(item, 'rejected')}>Reject</button>}
                              {item.status === 'approved' && <button type="button" className="btn small" disabled={Boolean(mutation.busy)} onClick={() => void setCampaignStatus(item, 'paused')}>Pause</button>}
                              {item.status === 'paused' && <button type="button" className="btn small good" disabled={Boolean(mutation.busy)} onClick={() => void setCampaignStatus(item, 'approved')}>Resume</button>}
                              {item.status !== 'ended' && item.status !== 'rejected' && <button type="button" className="btn small" disabled={Boolean(mutation.busy)} onClick={() => void setCampaignStatus(item, 'ended')}>End</button>}
                              <button type="button" className="btn small danger" disabled={Boolean(mutation.busy)} onClick={() => void removeCampaign(item)} aria-label={`Delete ${item.title}`}><Trash2 size={13} aria-hidden="true" /></button>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <Empty title="No ad campaigns yet" text="Create the first campaign from the form." />}
            </section>

            <section className="card">
              <div className="card-head"><div><h2>New campaign</h2><p>Submitted as pending until a reviewer approves it.</p></div></div>
              <div className="card-body">
                <form className="stack" onSubmit={(event) => void createCampaign(event)}>
                  <Field label="Title"><input className="input" required minLength={3} maxLength={120} value={campaign.title} onChange={(event) => setCampaign({ ...campaign, title: event.target.value })} /></Field>
                  <div className="form-grid">
                    <Field label="Advertiser"><input className="input" maxLength={120} value={campaign.advertiser_name} onChange={(event) => setCampaign({ ...campaign, advertiser_name: event.target.value })} /></Field>
                    <Field label="Placement"><select className="input" value={campaign.placement} onChange={(event) => setCampaign({ ...campaign, placement: event.target.value })}><option value="feed">Feed</option><option value="stories">Stories</option><option value="sidebar">Sidebar</option><option value="explore">Explore</option></select></Field>
                  </div>
                  <Field label="Target URL"><input className="input" required type="url" placeholder="https://" value={campaign.target_url} onChange={(event) => setCampaign({ ...campaign, target_url: event.target.value })} /></Field>
                  <Field label="Image URL (optional)"><input className="input" type="url" placeholder="https://" value={campaign.image_url} onChange={(event) => setCampaign({ ...campaign, image_url: event.target.value })} /></Field>
                  <Field label="Copy (optional)"><textarea className="input" maxLength={2000} value={campaign.body} onChange={(event) => setCampaign({ ...campaign, body: event.target.value })} /></Field>
                  <Field label="Budget (USD)"><input className="input" type="number" min={0} step="0.01" value={campaign.budget} onChange={(event) => setCampaign({ ...campaign, budget: event.target.value })} /></Field>
                  <div className="form-actions" style={{ marginTop: 0 }}><button className="btn primary" disabled={mutation.busy === 'campaign'}><Megaphone size={14} aria-hidden="true" /> {mutation.busy === 'campaign' ? 'Creating…' : 'Create campaign'}</button></div>
                </form>
              </div>
            </section>
          </div>

          <section className="card">
            <div className="card-head"><div><h2>Wallet ledger</h2><p>Subscriptions, coin purchases, refunds, adjustments and creator payouts. Positive amounts are money in; negative amounts are money out.</p></div></div>
            {data.transactions.length ? (
              <div className="card-body flush table-wrap">
                <table>
                  <thead><tr><th>When</th><th>User</th><th>Type</th><th>Amount</th><th>Status</th><th>Note</th></tr></thead>
                  <tbody>
                    {data.transactions.map((entry) => (
                      <tr key={entry.id}>
                        <td className="nowrap muted">{formatDateTime(entry.created_at)}</td>
                        <td>@{entry.profiles?.username ?? entry.user_id.slice(0, 8)}</td>
                        <td><Badge tone="neutral">{entry.kind}</Badge></td>
                        <td className={entry.amount_cents < 0 ? 'right' : ''}><strong style={{ color: entry.amount_cents < 0 ? '#fca5a5' : '#86efac' }}>{entry.amount_cents < 0 ? '−' : '+'}{money(Math.abs(entry.amount_cents), entry.currency)}</strong></td>
                        <td><Badge tone={entry.status === 'completed' ? 'good' : entry.status === 'failed' ? 'bad' : 'warn'}>{entry.status}</Badge></td>
                        <td className="small muted">{entry.note || entry.provider_ref || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty title="No wallet transactions yet" text="Recorded subscriptions, coin purchases and payouts will appear here." />}
            <div className="card-body">
              <h3 className="section-title">Record a transaction</h3>
              <form className="row" style={{ marginTop: 10, alignItems: 'flex-end' }} onSubmit={(event) => void recordTx(event)}>
                <Field label="Username"><input className="input" required value={tx.username} onChange={(event) => setTx({ ...tx, username: event.target.value })} placeholder="kiki_creator" /></Field>
                <Field label="Type"><select className="input" value={tx.kind} onChange={(event) => setTx({ ...tx, kind: event.target.value })}><option value="subscription">Subscription</option><option value="coins">Coins</option><option value="refund">Refund</option><option value="adjustment">Adjustment</option><option value="payout">Payout (use minus)</option></select></Field>
                <Field label="Amount"><input className="input" required type="number" step="0.01" value={tx.amount} onChange={(event) => setTx({ ...tx, amount: event.target.value })} /></Field>
                <Field label="Currency"><input className="input" style={{ width: 80 }} maxLength={3} value={tx.currency} onChange={(event) => setTx({ ...tx, currency: event.target.value })} /></Field>
                <Field label="Status"><select className="input" value={tx.status} onChange={(event) => setTx({ ...tx, status: event.target.value })}><option value="completed">Completed</option><option value="pending">Pending</option><option value="failed">Failed</option></select></Field>
                <Field label="Note"><input className="input" maxLength={300} value={tx.note} onChange={(event) => setTx({ ...tx, note: event.target.value })} /></Field>
                <button className="btn primary" disabled={mutation.busy === 'tx'}><Plus size={14} aria-hidden="true" /> {mutation.busy === 'tx' ? 'Saving…' : 'Record'}</button>
              </form>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
