import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { call, json } from './Recovery'

type Report = { id: string; reference: string; email: string; phone: string; username: string; details: string; email_matches: boolean; matched_user_id: string | null; status: string; admin_note: string; created_at: string }

async function authed<T>(path: string, init: RequestInit = {}) {
  const { data } = await supabase.auth.getSession()
  return call<T>('/recovery/admin' + path, { ...init, headers: { ...init.headers, Authorization: 'Bearer ' + data.session?.access_token } })
}

export function RecoveryAdmin() {
  const [reports, setReports] = useState<Report[]>([])
  const [docs, setDocs] = useState<{ id: string; idUrl: string; selfieUrl: string }>()
  const [message, setMessage] = useState('')
  const fail = (e: Error) => setMessage(e.message)
  const load = () => authed<{ reports: Report[] }>('').then(r => setReports(r.reports ?? [])).catch(fail)
  useEffect(() => { void load() }, [])
  const save = (e: FormEvent<HTMLFormElement>, id: string) => {
    e.preventDefault()
    authed<{ notified: boolean; emailed: boolean }>('/' + id, json(Object.fromEntries(new FormData(e.currentTarget)), 'PATCH'))
      .then(r => { setMessage(`Saved. In-app notice ${r.notified ? 'sent' : 'not sent'}, email ${r.emailed ? 'sent' : 'not sent'}.`); setDocs(undefined); void load() }).catch(fail)
  }
  return <section className="admin-panel hc-admin"><h2>Account recovery reports</h2>
    <p role="status">{message}</p>
    <p>Approving does not reset anything. Send a password reset only to the address already on the account.</p>
    {reports.map(r => <details key={r.id} className="hc-row"><summary>{r.reference} · @{r.username} · {r.status.replace('_', ' ')}</summary>
      <p>Submitted {new Date(r.created_at).toLocaleString()}</p>
      <p>{r.email} · {r.phone}</p><p>{r.details}</p>
      <p>Username {r.matched_user_id ? 'exists' : 'not found'}. Email {r.email_matches ? 'matches' : 'does NOT match'} the account.</p>
      <button type="button" onClick={() => authed<{ idUrl: string; selfieUrl: string }>(`/${r.id}/documents`).then(d => setDocs({ id: r.id, ...d })).catch(fail)}>View documents</button>
      {docs?.id === r.id && <div className="hc-docs"><img src={docs.idUrl} alt="Identity document" /><img src={docs.selfieUrl} alt="Applicant" /></div>}
      <form onSubmit={e => save(e, r.id)}><select name="status" defaultValue={r.status === 'submitted' ? 'in_review' : r.status}><option value="in_review">In review</option><option value="more_info">More info needed</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select>
        <input name="note" maxLength={1000} placeholder="Message to the user" defaultValue={r.admin_note} /><button>Update and notify</button></form>
    </details>)}
    {!reports.length && <p>No recovery reports yet.</p>}
  </section>
}
