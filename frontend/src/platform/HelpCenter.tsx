import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, ArrowRight, BookOpen, ShieldAlert, LifeBuoy, LockKeyhole, KeyRound,
  AtSign, ContactRound, Users, Search, X, Send, Sparkles, MessageCircle, ShieldCheck,
  CheckCircle2, ChevronRight, Zap, FileText, Smartphone, Headphones, CircleHelp, Clock3,
} from 'lucide-react'
import { API_URL } from '../config'
import { supabase } from '../lib/supabase'
import './help-center.css'

const categories = [
  { id: 'personal_issue', title: 'Something is not working', description: 'App errors, missing features and account issues', icon: LifeBuoy, color: 'orange', starter: 'I need help with a problem on KikiChat.' },
  { id: 'help_someone_else', title: 'Help someone else', description: 'Guidance for a friend or family member', icon: Users, color: 'violet', starter: 'I want to help someone else with a KikiChat issue.' },
  { id: 'report_account', title: 'Report an account', description: 'Spam, impersonation or harmful behaviour', icon: ShieldAlert, color: 'red', starter: 'I need to report an account or content.' },
  { id: 'hacked_account', title: 'My account was hacked', description: 'Urgent access, security and recovery support', icon: LockKeyhole, color: 'red', starter: 'I think someone has accessed my account without permission.' },
  { id: 'forgot_password', title: 'I cannot sign in', description: 'Password reset and verification email help', icon: KeyRound, color: 'blue', starter: 'I cannot sign in to my KikiChat account.' },
  { id: 'change_username', title: 'Change my username', description: 'Username availability and account identity', icon: AtSign, color: 'gold', starter: 'I want to change my KikiChat username.' },
  { id: 'change_contacts', title: 'Change my contact details', description: 'Verified email and phone number changes', icon: ContactRound, color: 'green', starter: 'I need to update the email or phone number on my account.' },
] as const

type CategoryId = typeof categories[number]['id']
type Field = { key: string; label: string; placeholder: string; type: 'text' | 'email' | 'url' | 'textarea'; required: boolean }
type Message = { role: 'user' | 'assistant'; content: string }
type IntakeReply = { stage: 'clarify' | 'details'; message: string; suggestedCategory?: CategoryId; topicOptions?: string[]; fields?: Field[] }
type TicketResult = { id: string; reply: string; queued: boolean; priority?: string }
type Step = 'home' | 'clarify' | 'details' | 'done'

const guides = [
  { icon: ShieldCheck, title: 'Secure your account', text: 'Recognize suspicious activity, secure your email and protect your sign-in.' },
  { icon: KeyRound, title: 'Recover account access', text: 'Follow the verified password reset process and troubleshoot email delivery.' },
  { icon: FileText, title: 'Make a useful report', text: 'Share public links, dates and factual details so reports can be reviewed fairly.' },
  { icon: Smartphone, title: 'Fix an app issue', text: 'Describe your device, the screen involved and the steps that reproduce the problem.' },
]

export function HelpCenter({ onBack }: { onBack: () => void }) {
  const [activeTab, setActiveTab] = useState<'home' | 'knowledge' | 'guides' | 'support'>('home')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [step, setStep] = useState<Step>('home')
  const [category, setCategory] = useState<CategoryId>('personal_issue')
  const [initialQuery, setInitialQuery] = useState('')
  const [clarification, setClarification] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [topicOptions, setTopicOptions] = useState<string[]>([])
  const [fields, setFields] = useState<Field[]>([])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [result, setResult] = useState<TicketResult | null>(null)
  const [busy, setBusy] = useState<'clarify' | 'details' | 'submit' | null>(null)
  const [error, setError] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  const visible = useMemo(() => categories.filter((item) =>
    (item.title + ' ' + item.description).toLowerCase().includes(search.trim().toLowerCase())
  ), [search])

  const getAssistantStep = async (stage: 'clarify' | 'details', selected: CategoryId | null, issue: string, clarificationText = ''): Promise<IntakeReply> => {
    const { data: { session } } = await supabase.auth.getSession()
    const response = await fetch(`${API_URL}/api/help/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({ stage, category: selected, query: issue, clarification: clarificationText }),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok) throw new Error(body?.message || 'The AI assistant is unavailable. Please try again.')
    return body as IntakeReply
  }

  const startFlow = async (selected: CategoryId | null, typedQuery = query.trim()) => {
    const chosen = categories.find((item) => item.id === selected)
    const firstMessage = typedQuery || chosen?.starter || 'I need help with something on KikiChat.'
    setInitialQuery(firstMessage)
    setCategory(selected || 'personal_issue')
    setClarification('')
    setFields([])
    setAnswers({})
    setResult(null)
    setMessages([{ role: 'user', content: firstMessage }])
    setConversationId(crypto.randomUUID())
    setFollowUp('')
    setTopicOptions([])
    setError('')
    setStep('clarify')
    setBusy('clarify')
    try {
      const response = await getAssistantStep('clarify', selected, firstMessage)
      setCategory(response.suggestedCategory || selected || 'personal_issue')
      setTopicOptions(response.topicOptions || [])
      setMessages((old) => [...old, { role: 'assistant', content: response.message }])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the support conversation.')
    } finally {
      setBusy(null)
    }
  }

  const continueWithClarification = async (value = clarification) => {
    const answer = value.trim()
    if (!answer || busy) return
    setClarification(answer)
    setMessages((old) => [...old, { role: 'user', content: answer }])
    setError('')
    setBusy('details')
    try {
      const response = await getAssistantStep('details', category, initialQuery, answer)
      const selected = response.suggestedCategory || category
      setCategory(selected)
      setFields(response.fields || [])
      setMessages((old) => [...old, { role: 'assistant', content: response.message }])
      setStep('details')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare the next step.')
    } finally {
      setBusy(null)
    }
  }

  const [followUp, setFollowUp] = useState('')
  const [conversationId, setConversationId] = useState(() => crypto.randomUUID())
  const [replying, setReplying] = useState(false)
  const askFollowUp = async () => {
    const content = followUp.trim()
    if (!content || replying) return
    const next = [...messages, { role: 'user' as const, content }]
    setMessages(next); setFollowUp(''); setError(''); setReplying(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const response = await fetch(`${API_URL}/api/help/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ category, conversationId, messages: next.slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 1500) })) }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) throw new Error(body?.message || 'The assistant could not reply.')
      setMessages((old) => [...old, { role: 'assistant', content: body.reply }])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The assistant could not reply.')
    } finally {
      setReplying(false)
    }
  }

  const submitTicket = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!fields.length || busy) return
    setError('')
    setBusy('submit')
    const topic = clarification.trim() || initialQuery
    const message = [
      initialQuery,
      `Clarified topic: ${topic}`,
      'The user has completed the issue-specific intake form. Review the structured answers attached to this request and provide the safest next steps.',
    ].join('\n\n')
    const evidence = [answers.contentUrl, ...(answers.evidence || '').split(/\s+/)]
      .filter((value): value is string => Boolean(value && /^https?:\/\//i.test(value)))
      .slice(0, 8)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const response = await fetch(`${API_URL}/api/help/tickets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({
          category,
          subject: `${categories.find((item) => item.id === category)?.title || 'Support request'}: ${topic}`.slice(0, 160),
          message,
          topic,
          answers,
          targetUsername: answers.targetUsername || answers.username || undefined,
          accountEmail: answers.accountEmail || undefined,
          contactEmail: answers.contactEmail || undefined,
          originalPhone: answers.originalPhone || undefined,
          lastKnownLogin: answers.lastKnownLogin || undefined,
          suspiciousChanges: answers.suspiciousChanges || undefined,
          desiredUsername: answers.desiredUsername || undefined,
          newEmail: answers.newEmail || undefined,
          newPhone: answers.newPhone || undefined,
          evidence,
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) throw new Error(body?.message || 'Your support request could not be submitted.')
      setResult({ id: body.ticket.id, reply: body.assistantReply, queued: Boolean(body.actionQueued), priority: body.ticket.priority })
      setStep('done')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit your support request.')
    } finally {
      setBusy(null)
    }
  }

  const resetFlow = () => {
    setStep('home')
    setMessages([])
    setFields([])
    setAnswers({})
    setClarification('')
    setResult(null)
    setError('')
    setBusy(null)
  }

  useEffect(() => {
    if (step === 'home') return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [step])

  useEffect(() => {
    if (step === 'home') return
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && busy === null) resetFlow()
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [step, busy])

  useEffect(() => {
    if (step !== 'home') endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy, step])

  const activeCategory = categories.find((item) => item.id === category) || categories[0]

  return (
    <div className="help-center">
      <header className="hc-topbar">
        <div className="hc-brand">
          <span className="hc-brand-mark"><img className="hc-logo" src="/logo.png" alt="" /></span>
          <span><b>AI HELP CENTER</b><small> KIKICHAT SUPPORT</small></span>
        </div>
        <nav className="hc-nav" aria-label="Help Center navigation">
          {(['home', 'knowledge', 'guides', 'support'] as const).map((tab) => <button key={tab} className={activeTab === tab ? 'active' : ''} onClick={() => { resetFlow(); setActiveTab(tab) }}>
            {tab === 'home' ? 'Home' : tab === 'knowledge' ? 'Knowledge Base' : tab === 'guides' ? 'Guides' : 'Support'}
          </button>)}
        </nav>
        <div className="hc-top-actions">
          <span className="hc-online"><i /> AI support online</span>
          <button className="hc-back-app" onClick={onBack}><ArrowLeft size={14} /> Back to KikiChat</button>
        </div>
      </header>

      {step === 'home' && activeTab === 'home' && <>
        <section className="hc-hero">
          <div className="hc-orb-wrap">
            <span className="hc-orbit hc-orbit-one" /><span className="hc-orbit hc-orbit-two" />
            <span className="hc-orb"><img className="hc-logo" src="/logo.png" alt="" /></span>
            <span className="hc-orb-spark hc-spark-one">✦</span><span className="hc-orb-spark hc-spark-two">✧</span>
          </div>
          <span className="hc-hero-kicker"><i /> YOUR AI SUPPORT ASSISTANT</span>
          <h1>How can we help <em>today?</em></h1>
          <p>Ndi hano kugufasha. Babaza ikibazo cyose.</p>
          <form className="hc-ask-bar" onSubmit={(event) => { event.preventDefault(); void startFlow(null) }}>
            <Sparkles size={21} className="hc-ask-spark" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Describe what you need help with…" aria-label="Describe your support question" maxLength={2000} />
            {query.trim() && <button type="button" className="hc-clear-query" onClick={() => setQuery('')} aria-label="Clear question"><X size={16} /></button>}
            <button className="hc-ask-submit" disabled={!query.trim()}><Send size={16} /> Ask AI</button>
          </form>
          <div className="hc-quick-row">
            <button onClick={() => void startFlow('hacked_account')}><LockKeyhole size={14} /> Account security</button>
            <button onClick={() => void startFlow('forgot_password')}><KeyRound size={14} /> Sign-in help</button>
            <button onClick={() => void startFlow('personal_issue')}><Zap size={14} /> Fix an issue</button>
            <button onClick={() => setActiveTab('knowledge')}><BookOpen size={14} /> Browse answers</button>
            <button onClick={() => setActiveTab('support')}><Headphones size={14} /> Support requests</button>
          </div>
        </section>

        <section className="hc-topics-section">
          <div className="hc-section-head"><div><span>START HERE</span><h2>Choose a support topic</h2><p>Every topic opens a guided flow tailored to the issue.</p></div><span className="hc-topic-count">07 SUPPORT PATHS</span></div>
          <label className="hc-topic-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a topic…" aria-label="Search support topics" />{search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X size={14} /></button>}</label>
          <div className="hc-topic-grid">
            {visible.map(({ id, title, description, icon: Icon, color }) => <button key={id} className={`hc-topic-card tone-${color}`} onClick={() => void startFlow(id)}>
              <span className="hc-topic-icon"><Icon size={20} /></span><span className="hc-topic-copy"><b>{title}</b><small>{description}</small></span><ArrowRight className="hc-topic-arrow" size={17} />
              {id === 'hacked_account' && <span className="hc-urgent-tag">URGENT</span>}
            </button>)}
            {!visible.length && <div className="hc-no-results">No matching topics. Try another search.</div>}
          </div>
        </section>
        <section className="hc-assurance-row">
          <div><ShieldCheck size={18} /><span><b>Private by design</b><small>Your support request is only shared with the support workflow.</small></span></div>
          <div><MessageCircle size={18} /><span><b>One step at a time</b><small>The assistant clarifies your issue before asking for relevant details.</small></span></div>
          <div><Clock3 size={18} /><span><b>Human review when needed</b><small>Reports and account-security actions are not automatic.</small></span></div>
        </section>
      </>}

      {step === 'home' && activeTab === 'knowledge' && <section className="hc-info-page">
        <span className="hc-hero-kicker"><i /> KNOWLEDGE BASE</span><h1>Find a clear answer.</h1><p>Explore common KikiChat topics or start a guided support conversation.</p>
        <div className="hc-guide-grid">{guides.map(({ icon: Icon, title, text }, index) => <button key={title} onClick={() => void startFlow(index === 0 ? 'hacked_account' : index === 1 ? 'forgot_password' : index === 2 ? 'report_account' : 'personal_issue')}><span><Icon size={21} /></span><b>{title}</b><small>{text}</small><em>Get guided help <ArrowRight size={14} /></em></button>)}</div>
        <div className="hc-info-callout"><CircleHelp size={20} /><div><b>Still have a question?</b><small>Tell the AI assistant what is happening. It will clarify the issue before requesting information.</small></div><button onClick={() => setActiveTab('home')}>Ask AI <ArrowRight size={15}/></button></div>
      </section>}

      {step === 'home' && activeTab === 'guides' && <section className="hc-info-page">
        <span className="hc-hero-kicker"><i /> STEP-BY-STEP GUIDES</span><h1>Helpful steps, without the guesswork.</h1><p>Choose a guide and our AI assistant will personalize the steps to your situation.</p>
        <div className="hc-guide-grid">{guides.map(({ icon: Icon, title, text }, index) => <button key={title} onClick={() => void startFlow(index === 0 ? 'hacked_account' : index === 1 ? 'forgot_password' : index === 2 ? 'report_account' : 'personal_issue')}><span><Icon size={21} /></span><b>{title}</b><small>{text}</small><em>Open this guide <ArrowRight size={14} /></em></button>)}</div>
      </section>}

      {step === 'home' && activeTab === 'support' && <section className="hc-info-page hc-support-page">
        <span className="hc-hero-kicker"><i /> KIKICHAT SUPPORT</span><h1>Let’s get this sorted.</h1><p>Start with the topic that best matches your situation. The assistant will ask for clarification and guide you through the correct details.</p>
        <div className="hc-support-options">{categories.map(({ id, title, description, icon: Icon }) => <button key={id} onClick={() => void startFlow(id)}><Icon size={18}/><span><b>{title}</b><small>{description}</small></span><ChevronRight size={17}/></button>)}</div>
      </section>}

      {step !== 'home' && <div className="hc-drawer-layer">
        <button className="hc-drawer-backdrop" type="button" aria-label="Close support conversation" onClick={resetFlow}/>
        <aside className="hc-chat-drawer" role="dialog" aria-modal="true" aria-label="KikiChat AI support conversation">
          <header className="hc-drawer-heading">
            <div className="hc-drawer-heading-top">
              <button className="hc-drawer-back" onClick={resetFlow}><ArrowLeft size={15}/> All topics</button>
              <span className="hc-flow-progress">{step === 'clarify' ? 'STEP 1 / 3' : step === 'details' ? 'STEP 2 / 3' : 'STEP 3 / 3'}</span>
              <button className="hc-drawer-close" aria-label="Close support chat" onClick={resetFlow}><X size={18}/></button>
            </div>
            <div className="hc-drawer-title">
              <span className="hc-flow-status"><i/> PRIVATE SUPPORT SESSION</span>
              <b>{step === 'done' ? 'Request submitted' : activeCategory.title}</b>
            </div>
            <div className="hc-drawer-stepbar" aria-label="Support steps">
              <span className={step === 'clarify' ? 'current' : 'complete'}><i/> Clarify</span>
              <span className={step === 'details' ? 'current' : step === 'done' ? 'complete' : ''}><i/> Details</span>
              <span className={step === 'done' ? 'complete' : ''}><i/> Next steps</span>
            </div>
          </header>

          <main className="hc-conversation">
            <div className="hc-convo-top"><span className="hc-support-avatar"><img className="hc-logo" src="/logo.png" alt="" /></span><span><b>KikiChat AI Support</b><small><i/> Here to help</small></span><span className="hc-encrypted"><ShieldCheck size={13}/> Private</span></div>

            {step === 'done' && result ? <div className="hc-ticket-success">
              <span className="hc-success-icon"><CheckCircle2 size={30}/></span><span className="hc-hero-kicker"><i/> REQUEST RECEIVED</span>
              <h2>Your support request is in.</h2><p>We’ve saved the information you shared. Keep this reference for follow-up.</p>
              <div className="hc-reference"><small>SUPPORT REFERENCE</small><b>{result.id}</b><button onClick={() => void navigator.clipboard?.writeText(result.id)}>Copy</button></div>
              <div className="hc-ai-response"><span><Sparkles size={15}/> AI SUPPORT RESPONSE</span><p>{result.reply}</p></div>
              {result.queued && <div className="hc-review-note"><ShieldCheck size={17}/> This request has been queued for administrator review. No account action is taken automatically.</div>}
              <button className="hc-primary-action" onClick={resetFlow}>Start another request <ArrowRight size={16}/></button>
            </div> : <>
              <div className="hc-chat-scroll">
                <div className="hc-date-divider"><span>SUPPORT CONVERSATION</span></div>
                {messages.map((message, index) => <div className={`hc-chat-message ${message.role}`} key={index}>
                  {message.role === 'assistant' && <span className="hc-chat-avatar"><img className="hc-logo" src="/logo.png" alt="" /></span>}
                  <div><small>{message.role === 'assistant' ? 'KikiChat AI' : 'You'}</small><p>{message.content}</p></div>
                </div>)}
                {busy && <div className="hc-chat-message assistant"><span className="hc-chat-avatar"><img className="hc-logo" src="/logo.png" alt="" /></span><div><small>KikiChat AI</small><p className="hc-typing"><i/><i/><i/> Thinking through the next step…</p></div></div>}
                {error && <div className="hc-flow-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss error"><X size={14}/></button></div>}
                <div ref={endRef}/>
              </div>

              {step === 'clarify' && !busy && <>
                {topicOptions.length > 0 && <div className="hc-topic-choices"><small>YOU CAN ALSO PICK ONE</small>{topicOptions.map((option) => <button key={option} onClick={() => void continueWithClarification(option)}>{option}<ArrowRight size={14}/></button>)}</div>}
                <form className="hc-clarify-composer" onSubmit={(event) => { event.preventDefault(); void continueWithClarification() }}>
                  <label htmlFor="hc-clarification">Tell the AI a little more</label>
                  <textarea id="hc-clarification" rows={2} value={clarification} onChange={(event) => setClarification(event.target.value)} placeholder="Add the detail that best explains what you need…" maxLength={1200}/>
                  <div><small>One question at a time. Do not include passwords or private codes.</small><button disabled={!clarification.trim()}>Continue <Send size={15}/></button></div>
                </form>
              </>}

              {step === 'details' && <div style={{ display: 'flex', gap: 8, padding: '8px 0' }}>
  <input style={{ flex: 1, minWidth: 0, padding: 10, borderRadius: 10, border: '1px solid #f97316', background: 'transparent', color: 'inherit' }} value={followUp} maxLength={1500} aria-label="Ask a follow-up question" placeholder="Ask a follow-up or say what you tried" onChange={(e) => setFollowUp(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void askFollowUp() }}/>
  <button type="button" disabled={replying} onClick={() => void askFollowUp()} style={{ padding: '0 16px', borderRadius: 10, border: 0, background: '#f97316', color: '#000', fontWeight: 700 }}>{replying ? '…' : 'Ask'}</button>
</div>}
              {step === 'details' && <form className="hc-details-form" onSubmit={submitTicket}>
                <div className="hc-form-intro"><span><FileText size={17}/></span><div><b>Details for this request</b><small>The assistant selected these fields based on your clarification.</small></div></div>
                <div className="hc-fields-grid">
                  {fields.map((field) => <label key={field.key} className={field.type === 'textarea' ? 'wide' : ''}>
                    <span>{field.label}{field.required && <i> REQUIRED</i>}</span>
                    {field.type === 'textarea'
                      ? <textarea rows={3} required={field.required} value={answers[field.key] || ''} onChange={(event) => setAnswers((old) => ({ ...old, [field.key]: event.target.value }))} placeholder={field.placeholder} maxLength={2000}/>
                      : <input type={field.type} required={field.required} value={answers[field.key] || ''} onChange={(event) => setAnswers((old) => ({ ...old, [field.key]: event.target.value }))} placeholder={field.placeholder} maxLength={500}/>}
                  </label>)}
                </div>
                <div className="hc-details-footer"><small><LockKeyhole size={13}/> Only provide details relevant to this issue. Never share passwords, OTPs or recovery codes.</small><button className="hc-primary-action" disabled={busy === 'submit'}>{busy === 'submit' ? 'Submitting…' : 'Submit support request'} <ArrowRight size={16}/></button></div>
              </form>}
            </>}
          </main>
        </aside>
      </div>}

      <footer className="hc-footer"><span>© KikiChat Support</span><span><ShieldCheck size={13}/> Safe, guided and private support</span><button onClick={onBack}>Return to KikiChat <ArrowRight size={13}/></button></footer>
    </div>
  )
}
