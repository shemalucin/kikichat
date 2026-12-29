import { useState } from 'react'
import { API_URL } from '../config'
import { supabase } from '../lib/supabase'
import { ArrowLeft, ArrowRight, Bot, ShieldAlert, LifeBuoy, LockKeyhole, KeyRound, AtSign, ContactRound, Users, Search, X } from 'lucide-react'
import { AICompanion } from './AICompanion'
import './help-center.css'

const categories = [
  { id: 'personal_issue', title: 'Specific Personal Issue', description: 'Account or app bug', icon: LifeBuoy, prompt: 'I need help with a specific personal issue on KikiChat, such as an account problem or app bug. Please ask me one question at a time, help diagnose the issue, and guide me through safe troubleshooting before recommending escalation.' },
  { id: 'help_someone_else', title: 'Help Someone Else', description: 'Support a friend or family member', icon: Users, prompt: 'I want to help a friend or family member with a KikiChat issue. Guide me through what I can safely do on their behalf, ask only for non-sensitive details, and explain when they need to take action themselves.' },
  { id: 'report_account', title: 'Report Another Account', description: 'Spam, impersonation or abuse', icon: ShieldAlert },
  { id: 'hacked_account', title: 'My Account Was Hacked', description: 'Urgent account security and recovery', icon: LockKeyhole, prompt: 'I think my KikiChat account was hacked. Treat this as urgent. Help me secure my email and account, check for suspicious access, recover access safely, and explain the next steps. Never ask me for a password, OTP, or recovery code.' },
  { id: 'forgot_password', title: 'Forgot Password', description: 'Password reset and OTP help', icon: KeyRound, prompt: 'I forgot my KikiChat password or need help with the password reset and email OTP process. Walk me through the official recovery steps and troubleshoot common OTP delivery problems. Never ask me to share an OTP or password.' },
  { id: 'change_username', title: 'Change Username', description: 'Availability and username rules', icon: AtSign, prompt: 'I want to change my KikiChat username. Explain username rules, how to check availability, and the safe steps to update it. Ask what username I have in mind if needed.' },
  { id: 'change_contacts', title: 'Change Contacts', description: 'Verified email and phone changes', icon: ContactRound, prompt: 'I need to change the email address or phone number connected to my KikiChat account. Explain the verified change process, how ownership is confirmed, and what to do if I no longer have access to my old contact method.' },
] as const

type CategoryId = typeof categories[number]['id']
type TicketResult = { id: string; reply: string; queued: boolean }

export function HelpCenter({ onBack }: { onBack: () => void }) {
  const [search, setSearch] = useState('')
  const [activePrompt, setActivePrompt] = useState<string | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [targetUsername, setTargetUsername] = useState('')
  const [evidence, setEvidence] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<TicketResult | null>(null)
  const [error, setError] = useState('')

  const visible = categories.filter((item) => (item.title + ' ' + item.description).toLowerCase().includes(search.trim().toLowerCase()))

  const choose = (id: CategoryId) => {
    const item = categories.find((category) => category.id === id)
    if (!item) return
    if (id === 'report_account') {
      setReportOpen(true)
      setResult(null)
      setError('')
      return
    }
    if (!('prompt' in item)) return
    setActivePrompt(item.prompt)
  }

  const submitReport = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const response = await fetch(`${API_URL}/api/help/tickets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({
          category: 'report_account',
          subject,
          message,
          contactEmail,
          targetUsername: targetUsername.replace(/^@/, ''),
          evidence: evidence.split(/\s+/).filter(Boolean),
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) throw new Error(body?.message || 'The report service is temporarily unavailable. Please try again.')
      setResult({ id: body.ticket.id, reply: body.assistantReply, queued: body.actionQueued })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit your report.')
    } finally {
      setBusy(false)
    }
  }

  if (activePrompt) return <AICompanion initialMessage={activePrompt} onClose={() => setActivePrompt(null)} />

  return (
    <div className="help-center">
      <header className="help-header">
        <button onClick={onBack} aria-label="Back to settings"><ArrowLeft size={20} /></button>
        <div><small>KIKICHAT SUPPORT</small><h1>Help Center</h1></div>
        <LifeBuoy className="help-header-mark" size={27} />
      </header>

      {!reportOpen ? <>
        <section className="help-intro">
          <span className="help-intro-icon"><Bot size={24} /></span>
          <div><span className="help-eyebrow">AI-FIRST SUPPORT</span><h2>How can we help?</h2><p>Choose a topic to start a private conversation with KikiChat AI. Get guided help first, with clear next steps along the way.</p></div>
        </section>
        <label className="help-search"><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search support topics…" aria-label="Search support topics" />{search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X size={16} /></button>}</label>
        <div className="help-section-heading"><h3>Explore support topics</h3><span>{visible.length} TOPICS</span></div>
        <div className="help-category-list">
          {visible.map(({ id, title, description, icon: Icon }) => <button key={id} onClick={() => choose(id)} className={id === 'hacked_account' ? 'urgent' : ''}>
            <span className="help-category-icon"><Icon size={20} /></span><span className="help-category-copy"><b>{title}</b><small>{description}</small></span><ArrowRight className="help-category-arrow" size={18} />
          </button>)}
          {!visible.length && <p className="help-empty">No matching topics. Try another search.</p>}
        </div>
        <p className="help-privacy"><LockKeyhole size={13} /> Never share your password, OTP or recovery codes with anyone, including support.</p>
      </> : result ? <section className="help-result">
        <span className="help-success"><ShieldAlert size={25} /></span><span className="help-eyebrow">REPORT RECEIVED</span><h2>Your report has been submitted</h2><p>Reference <b>{result.id}</b></p><div className="help-ai-reply">{result.reply}</div>{result.queued && <p className="help-queued">Your report has been sent for administrator review. No account action happens without review.</p>}
        <button onClick={() => { setResult(null); setReportOpen(false); setSubject(''); setMessage(''); setTargetUsername(''); setEvidence('') }}>Back to Help Center</button>
      </section> : <form className="help-form" onSubmit={submitReport}>
        <button type="button" className="help-back" onClick={() => { setReportOpen(false); setError('') }}><ArrowLeft size={16} /> All topics</button>
        <span className="help-eyebrow">SAFETY & COMMUNITY</span><h2>Report another account</h2><p>Tell us about spam, impersonation or abusive behavior. Reports go directly to the reporting workflow.</p>
        <label>Reported username<input required value={targetUsername} onChange={(event) => setTargetUsername(event.target.value.replace(/^@/, ''))} placeholder="@username" /></label>
        <label>Contact email <span className="help-optional">Optional</span><input type="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} placeholder="name@example.com" /></label>
        <label>Report summary<input required minLength={3} maxLength={160} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="e.g. Impersonating my account" /></label>
        <label>What happened?<textarea required minLength={10} maxLength={8000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Describe the behavior, where you saw it and when it happened. Do not include passwords or private codes." /></label>
        <label>Evidence links <span className="help-optional">Optional · one URL per line</span><textarea value={evidence} onChange={(event) => setEvidence(event.target.value)} placeholder="https://…" /></label>
        {error && <p className="help-error" role="alert">{error}</p>}
        <button className="help-submit" disabled={busy}>{busy ? 'Submitting report…' : 'Submit report'} <ArrowRight size={17} /></button>
        <small className="help-safety">Please submit truthful, relevant information. Reports are reviewed under KikiChat community rules.</small>
      </form>}
    </div>
  )
}
