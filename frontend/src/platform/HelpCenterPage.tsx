import { useEffect, useMemo, useState } from 'react'
import { API_URL } from '../config'
import { supabase } from '../lib/supabase'
import { ArrowLeft, ArrowUpRight, BookOpen, Bot, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, Clock3, FileText, Headphones, LifeBuoy, LockKeyhole, MessageCircle, Plus, Search, Send, ShieldAlert, ShieldCheck, Sparkles, Ticket, X } from 'lucide-react'
import './help-center.css'

type Article={id:string;slug:string;category:string;title:string;summary:string;content:string;keywords:string[];sort_order:number}
type TicketRow={id:string;subject:string;category:string;priority:string;status:string;description:string;created_at:string;updated_at:string}
type ChatMessage={role:'user'|'assistant';content:string}
const categories=[
  {name:'Account Management',icon:LockKeyhole,items:['Login & Sign Up','Forgot Password','Forgot Username','Account Settings','Profile Management','2FA & Security']},
  {name:'Features Guide',icon:Sparkles,items:['Posts & Stories','Chat & Groups','Reels & Watch','Notifications']},
  {name:'Privacy & Security',icon:ShieldCheck,items:['Privacy & Security','My Account Was Hacked']},
  {name:'Payments & Premium',icon:Ticket,items:['Payments & Premium']},
  {name:'Troubleshooting',icon:CircleHelp,items:['Fix common technical issues']},
  {name:'Contact Support',icon:Headphones,items:['Submit a Support Ticket','My Support Tickets']},
  {name:'FAQ',icon:BookOpen,items:['Frequently Asked Questions']},
]
const suggestions=['How do I secure my account?','I think my account was hacked','How do I reset my password?','How do I report a problem?']
const categoryFor=(name:string)=>name.includes('Hack')?'security':name.includes('Payment')?'payments':name.includes('Post')||name.includes('Stor')?'posts':name.includes('Chat')?'chat':name.includes('Group')?'groups':name.includes('Reel')?'reels':name.includes('Notification')?'notifications':name.includes('Privacy')?'privacy':name.includes('technical')?'technical':'account'

async function helpFetch<T>(path:string,init:RequestInit={}):Promise<T>{
  const {data:{session}}=await supabase.auth.getSession()
  if(!session)throw new Error('Please sign in again to use Help Center.')
  const response=await fetch(API_URL+'/api/help'+path,{...init,headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token,...(init.headers||{})}})
  const body=await response.json().catch(()=>null)
  if(!response.ok)throw new Error(body?.error?.message||body?.message||'The request could not be completed.')
  return body as T
}

export function HelpCenterPage(){
  const [articles,setArticles]=useState<Article[]>([])
  const [tickets,setTickets]=useState<TicketRow[]>([])
  const [active,setActive]=useState<Article|null>(null)
  const [expanded,setExpanded]=useState<string[]>(['Account Management','Features Guide'])
  const [query,setQuery]=useState('')
  const [chat,setChat]=useState<ChatMessage[]>([{role:'assistant',content:'Hi! I’m KikiChat Support AI. Ask me about your account, features, privacy or security. If something needs a human, I can help you submit a ticket.'}])
  const [draft,setDraft]=useState('')
  const [sending,setSending]=useState(false)
  const [error,setError]=useState('')
  const [ticketOpen,setTicketOpen]=useState(false)
  const [ticketBusy,setTicketBusy]=useState(false)
  const [ticketForm,setTicketForm]=useState({subject:'',category:'account',priority:'normal',description:''})
  const [ticketView,setTicketView]=useState<TicketRow|null>(null)
  const [ticketMessages,setTicketMessages]=useState<Array<{id:string;sender_role:string;body:string;created_at:string}>>([])
  const [ticketReply,setTicketReply]=useState('')
  const [replyBusy,setReplyBusy]=useState(false)

  const load=async()=>{
    try{const [a,t]=await Promise.all([helpFetch<{articles:Article[]}>('/articles'),helpFetch<{tickets:TicketRow[]}>('/tickets')]);setArticles(a.articles);setTickets(t.tickets)}catch(e){setError((e as Error).message)}
  }
  useEffect(()=>{void load()},[])
  const filtered=useMemo(()=>articles.filter(a=>(a.title+' '+a.category+' '+a.summary+' '+a.keywords.join(' ')).toLowerCase().includes(query.toLowerCase())),[articles,query])
  const toggle=(name:string)=>setExpanded(v=>v.includes(name)?v.filter(x=>x!==name):[...v,name])
  const openTopic=(name:string)=>{
    if(name==='Submit a Support Ticket'){setTicketOpen(true);return}
    if(name==='My Support Tickets'){document.getElementById('my-tickets')?.scrollIntoView({behavior:'smooth'});return}
    if(name==='Frequently Asked Questions'){setQuery('');setActive(null);return}
    const article=articles.find(a=>a.title.toLowerCase()===name.toLowerCase()||a.category.toLowerCase()===name.toLowerCase())
    if(article)setActive(article)
  }
  const sendChat=async(text=draft)=>{
    const value=text.trim();if(!value||sending)return
    const next=[...chat,{role:'user' as const,content:value}]
    setChat(next);setDraft('');setSending(true);setError('')
    try{const result=await helpFetch<{answer:string}>('/chat',{method:'POST',body:JSON.stringify({message:value,history:chat.slice(-8)})});setChat(v=>[...v,{role:'assistant',content:result.answer}])}
    catch(e){setChat(v=>[...v,{role:'assistant',content:(e as Error).message+' You can still submit a support ticket.'}])}
    finally{setSending(false)}
  }
  const submitTicket=async(e:React.FormEvent)=>{
    e.preventDefault();setTicketBusy(true);setError('')
    try{await helpFetch('/tickets',{method:'POST',body:JSON.stringify(ticketForm)});setTicketOpen(false);setTicketForm({subject:'',category:'account',priority:'normal',description:''});await load();setTicketView(null)}
    catch(e){setError((e as Error).message)}finally{setTicketBusy(false)}
  }
  const openTicket=async(ticket:TicketRow)=>{
    setTicketView(ticket)
    try{const r=await helpFetch<{messages:Array<{id:string;sender_role:string;body:string;created_at:string}>}>('/tickets/'+ticket.id+'/messages');setTicketMessages(r.messages)}
    catch(e){setError((e as Error).message)}
  }
  const replyTicket=async(e:React.FormEvent)=>{
    e.preventDefault();if(!ticketView||!ticketReply.trim())return
    setReplyBusy(true)
    try{await helpFetch('/tickets/'+ticketView.id+'/messages',{method:'POST',body:JSON.stringify({body:ticketReply})});setTicketReply('');await openTicket(ticketView);await load()}
    catch(e){setError((e as Error).message)}finally{setReplyBusy(false)}
  }

  return <div className="help-center">
    <aside className="help-sidebar">
      <a className="help-brand" href="#/home"><img src="/logo.png" alt="KikiChat"/><span><b>KikiChat</b><small>HELP CENTER</small></span></a>
      <div className="help-sidebar-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search help topics"/></div>
      <div className="help-side-label">BROWSE HELP</div>
      <nav className="help-topic-nav">
        {categories.map(({name,icon:Icon,items})=><section className="help-topic-group" key={name}>
          <button className={'help-category '+(expanded.includes(name)?'expanded':'')} onClick={()=>toggle(name)}><Icon size={17}/><span>{name}</span>{expanded.includes(name)?<ChevronDown size={15}/>:<ChevronRight size={15}/>}</button>
          {expanded.includes(name)&&<div className="help-subtopics">{items.map(item=><button key={item} className={active?.title===item?'selected':''} onClick={()=>openTopic(item)}>{item}</button>)}</div>}
        </section>)}
      </nav>
      <div className="help-sidebar-bottom"><div className="help-online"><i/> Support resources available</div><button onClick={()=>setTicketOpen(true)}><Plus size={16}/> Create support ticket</button><a href="#/home"><ArrowLeft size={15}/> Back to KikiChat</a></div>
    </aside>

    <main className="help-main">
      <div className="help-main-top"><div><span className="help-eyebrow">KIKICHAT SUPPORT</span><h1>{active?active.title:'How can we help you today?'}</h1><p>{active?active.summary:'Find answers, explore features, or talk to our AI support assistant.'}</p></div><div className="help-top-actions"><button onClick={()=>setTicketOpen(true)}><Ticket size={16}/> Submit a ticket</button></div></div>
      <div className="help-search-hero"><Search size={20}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search for answers, features, account help..."/><kbd>⌘ K</kbd></div>
      {error&&<div className="help-error" role="status">{error}<button onClick={()=>setError('')}><X size={15}/></button></div>}
      {active?<article className="help-article"><button className="help-back" onClick={()=>setActive(null)}><ArrowLeft size={15}/> All help topics</button><div className="help-article-category">{active.category}</div><h2>{active.title}</h2><p className="help-article-summary">{active.summary}</p><div className="help-article-content">{active.content.split('\n').map((line,i)=><p key={i}>{line}</p>)}</div><div className="help-article-feedback"><span>Was this helpful?</span><button onClick={()=>setChat(v=>[...v,{role:'user',content:'I need more help with '+active.title}])}>Yes, thanks</button><button onClick={()=>setTicketOpen(true)}>I still need help</button></div></article>
      :<><section className="help-welcome"><div className="help-welcome-copy"><span className="help-pill"><Sparkles size={13}/> HERE FOR YOU</span><h2>Answers that move<br/>you forward.</h2><p>From account access to privacy and community features, find clear guidance for every part of KikiChat.</p><button onClick={()=>document.getElementById('help-ai-input')?.focus()}>Ask Kiki AI <ArrowUpRight size={16}/></button></div><div className="help-welcome-art"><div className="help-orbit orbit-one"/><div className="help-orbit orbit-two"/><img src="/logo.png" alt="KikiChat rabbit mascot"/><span className="help-float-bubble"><ShieldCheck size={18}/> Your account matters</span></div></section>
        <section className="help-section"><div className="help-section-head"><div><span className="help-eyebrow">EXPLORE THE PLATFORM</span><h2>Popular help topics</h2></div><span>{filtered.length} articles</span></div>
          <div className="help-topic-cards">{(query?filtered:articles.slice(0,8)).map((a,i)=><button className={'help-topic-card tone-'+(i%6)} key={a.id} onClick={()=>setActive(a)}><span className="help-card-icon">{i%4===0?<LockKeyhole size={19}/>:i%4===1?<MessageCircle size={19}/>:i%4===2?<ShieldCheck size={19}/>:<BookOpen size={19}/>}</span><b>{a.title}</b><small>{a.summary}</small><span className="help-card-arrow"><ArrowUpRight size={16}/></span></button>)}</div>
          {query&&filtered.length===0&&<div className="help-empty">No exact article found. Ask the AI assistant or submit a support ticket.</div>}
        </section>
        <section className="help-section help-quick-links"><div className="help-section-head"><div><span className="help-eyebrow">NEED A HUMAN?</span><h2>We’re here to help</h2></div></div><div className="help-contact-row"><button onClick={()=>setTicketOpen(true)}><span><Ticket size={20}/></span><b>Submit a support ticket</b><small>Send details to our support team</small><ChevronRight size={17}/></button><button onClick={()=>{document.getElementById('my-tickets')?.scrollIntoView({behavior:'smooth'})}}><span><FileText size={20}/></span><b>Track your requests</b><small>Check replies and ticket status</small><ChevronRight size={17}/></button></div></section>
        </>}
        <section className="help-tickets" id="my-tickets"><div className="help-section-head"><div><span className="help-eyebrow">YOUR SUPPORT HISTORY</span><h2>My support tickets</h2></div><button onClick={()=>setTicketOpen(true)}><Plus size={15}/> New ticket</button></div>
          {tickets.length===0?<div className="help-empty">You have no support tickets yet.</div>:tickets.slice(0,5).map(t=><button className="help-ticket-row" key={t.id} onClick={()=>void openTicket(t)}><span className="help-ticket-icon"><Ticket size={17}/></span><span className="help-ticket-info"><b>{t.subject}</b><small>{t.category} · {new Date(t.created_at).toLocaleDateString()}</small></span><span className={'help-status status-'+t.status}>{t.status.replace('_',' ')}</span><ChevronRight size={16}/></button>)}
        </section>
      </>}
    </main>

    <aside className="help-ai-panel"><div className="help-ai-head"><div className="help-ai-avatar"><Bot size={20}/></div><div><b>Kiki AI Assistant</b><small><i/> NVIDIA-powered support</small></div><span className="help-ai-live">LIVE</span></div>
      <div className="help-ai-intro"><span className="help-ai-spark"><Sparkles size={17}/></span><h2>Let’s solve it together.</h2><p>Ask a question and I’ll guide you using KikiChat’s help articles.</p></div>
      <div className="help-chat-messages">{chat.map((m,i)=><div className={'help-chat-message '+m.role} key={i}><span className="help-chat-avatar">{m.role==='assistant'?<Bot size={15}/>:<span>Y</span>}</span><p>{m.content}</p></div>)}{sending&&<div className="help-chat-message assistant"><span className="help-chat-avatar"><Bot size={15}/></span><p className="help-typing"><i/><i/><i/></p></div>}</div>
      <div className="help-suggestions"><span>TRY ASKING</span>{suggestions.map(s=><button key={s} onClick={()=>void sendChat(s)}>{s}<ArrowUpRight size={13}/></button>)}</div>
      <form className="help-ai-compose" onSubmit={e=>{e.preventDefault();void sendChat()}}><textarea id="help-ai-input" value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void sendChat()}}} placeholder="Ask anything about KikiChat..." rows={2}/><button disabled={!draft.trim()||sending} aria-label="Send message"><Send size={17}/></button></form>
      <div className="help-ai-foot"><ShieldCheck size={13}/> Never share your password or OTP with anyone.</div>
      <button className="help-human-link" onClick={()=>setTicketOpen(true)}>Still need help? <u>Contact our support team</u></button>
    </aside>

    {ticketOpen&&<div className="help-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setTicketOpen(false)}}><form className="help-modal" role="dialog" aria-modal="true" aria-labelledby="help-ticket-title" onSubmit={submitTicket}><header><div><span className="help-eyebrow">KIKICHAT SUPPORT</span><h2 id="help-ticket-title">Create a support ticket</h2><p>Tell us what happened. Our team will review your request.</p></div><button type="button" onClick={()=>setTicketOpen(false)}><X size={19}/></button></header><label>Subject<input required minLength={5} maxLength={140} value={ticketForm.subject} onChange={e=>setTicketForm({...ticketForm,subject:e.target.value})} placeholder="Briefly describe the issue"/></label><div className="help-form-grid"><label>Category<select value={ticketForm.category} onChange={e=>setTicketForm({...ticketForm,category:e.target.value})}>{['account','security','posts','chat','groups','reels','notifications','privacy','payments','technical','other'].map(x=><option key={x} value={x}>{x[0].toUpperCase()+x.slice(1)}</option>)}</select></label><label>Priority<select value={ticketForm.priority} onChange={e=>setTicketForm({...ticketForm,priority:e.target.value})}><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select></label></div><label>Describe the problem<textarea required minLength={20} maxLength={6000} rows={5} value={ticketForm.description} onChange={e=>setTicketForm({...ticketForm,description:e.target.value})} placeholder="Include what you were doing, what happened and when you noticed it."/></label><div className="help-safety-note"><ShieldAlert size={17}/><span>Never include passwords, OTPs, backup codes, PINs or full payment card details.</span></div><footer><button type="button" onClick={()=>setTicketOpen(false)}>Cancel</button><button className="help-submit" disabled={ticketBusy}>{ticketBusy?'Submitting…':'Submit ticket'} <Send size={15}/></button></footer></form></div>}
    {ticketView&&<div className="help-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setTicketView(null)}}><section className="help-modal help-ticket-detail" role="dialog" aria-modal="true"><header><div><span className="help-eyebrow">SUPPORT REQUEST</span><h2>{ticketView.subject}</h2><p>Ticket · {ticketView.id.slice(0,8)} · {ticketView.status.replace('_',' ')}</p></div><button onClick={()=>setTicketView(null)}><X size={19}/></button></header><div className="help-ticket-thread"><article className="help-thread-message user"><small>Your original request · {new Date(ticketView.created_at).toLocaleString()}</small><p>{ticketView.description}</p></article>{ticketMessages.map(m=><article className={'help-thread-message '+m.sender_role} key={m.id}><small>{m.sender_role==='admin'?'KikiChat Support':'You'} · {new Date(m.created_at).toLocaleString()}</small><p>{m.body}</p></article>)}{ticketMessages.length===0&&<p className="help-empty">Your ticket is with our support team. You can add more details below.</p>}</div><form className="help-ticket-reply" onSubmit={replyTicket}><textarea rows={2} value={ticketReply} onChange={e=>setTicketReply(e.target.value)} placeholder="Add a message to this ticket…"/><button disabled={replyBusy||!ticketReply.trim()}><Send size={16}/></button></form></section></div>}
  </div>
}
