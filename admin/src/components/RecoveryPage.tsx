import { useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { Eye, LockKeyhole } from 'lucide-react'
import { adminFetcher, request } from '../api'
import type { AdminRole, RecoveryReport } from '../types'
import { EmptyState, ErrorBanner, LoadingState, PageTitle, StatusPill } from './shared'

type SignedDocuments = { idUrl: string; selfieUrl: string }

export function RecoveryPage({ token }: { token: string; role: AdminRole }) {
  const [openId, setOpenId] = useState('')
  const [documents, setDocuments] = useState<SignedDocuments | null>(null)
  const [notice, setNotice] = useState('')
  const key = ['/recovery/admin', token] as const
  const result = useSWR<{ reports: RecoveryReport[] }>(key, adminFetcher<{ reports: RecoveryReport[] }>, { revalidateOnFocus: false })

  const viewDocuments = async (reportId: string) => {
    setOpenId(reportId)
    setDocuments(null)
    try {
      const signed = await request<SignedDocuments>(`/recovery/admin/${reportId}/documents`, token)
      setDocuments(signed)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Private documents could not be opened.')
    }
  }

  const update = async (event: FormEvent<HTMLFormElement>, report: RecoveryReport) => {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    try {
      const response = await request<{ notified: boolean; emailed: boolean }>(`/recovery/admin/${report.id}`, token, { method: 'PATCH', body: JSON.stringify(data) })
      setNotice(`Case updated. In-app notice ${response.notified ? 'sent' : 'not sent'}; email ${response.emailed ? 'sent' : 'not sent'}.`)
      setDocuments(null)
      setOpenId('')
      await result.mutate()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The recovery case could not be updated.')
    }
  }

  return <>
    <PageTitle title="Account recovery cases" description="Restricted recovery records are visible only to Super Administrators. Identity documents use short-lived signed links and require a separate explicit action." />
    <ErrorBanner error={result.error} onRetry={() => void result.mutate()} />
    {notice && <p className="notice-line is-accent" role="status">{notice}</p>}
    {result.isLoading && !result.data ? <LoadingState /> : !result.data?.reports.length ? <section className="panel"><EmptyState title="No recovery cases returned" detail="The existing recovery API has no matching account recovery records." icon={LockKeyhole} /></section> : result.data.reports.map((report) => (
      <article className="recovery-card" key={report.id}>
        <div className="panel-head"><div><span className="micro-label">{report.reference}</span><h3>@{report.username}</h3></div><StatusPill value={report.status} /></div>
        <p><strong>Submitted:</strong> {new Date(report.created_at).toLocaleString()}</p>
        <p><strong>Contact:</strong> {report.email} · {report.phone}</p>
        <p><strong>Account match:</strong> {report.matched_user_id ? 'Account found' : 'No matching account'} · <strong>Email:</strong> {report.email_matches ? 'matches account' : 'does not match account'}</p>
        <p>{report.details}</p>
        {report.status !== 'approved' && report.status !== 'rejected' && <div className="button-row"><button className="button button-small button-ghost" onClick={() => void viewDocuments(report.id)}><Eye size={13} /> Open identity documents</button></div>}
        {openId === report.id && documents && <div className="recovery-docs"><img src={documents.idUrl} alt={`Identity document for recovery case ${report.reference}`} referrerPolicy="no-referrer" /><img src={documents.selfieUrl} alt={`Applicant selfie for recovery case ${report.reference}`} referrerPolicy="no-referrer" /></div>}
        {report.status !== 'approved' && report.status !== 'rejected' && <form className="form-grid" onSubmit={(event) => void update(event, report)}>
          <label className="form-field">Decision<select name="status" defaultValue={report.status === 'submitted' ? 'in_review' : report.status}><option value="in_review">In review</option><option value="more_info">More information required</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label>
          <label className="form-field">Message to account owner<input name="note" maxLength={1000} defaultValue={report.admin_note} placeholder="No passwords or codes" /></label>
          <div className="form-actions full"><button className="button button-primary" type="submit">Save decision and notify</button></div>
        </form>}
      </article>
    ))}
  </>
}
