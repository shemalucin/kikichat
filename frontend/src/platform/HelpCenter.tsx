import { useState } from 'react'
import { API_URL } from '../config'
import { supabase } from '../lib/supabase'
import { ArrowLeft, ArrowRight, Bot, ShieldAlert, LifeBuoy } from 'lucide-react'
import './help-center.css'

const categories=[
 ['personal_issue','Specific Personal Issue','Account or app bug'],
 ['help_someone_else','Help Someone Else','Support a friend or family member'],
 ['report_account','Report Another Account','Spam, impersonation or abuse'],
 ['hacked_account','My Account Was Hacked','Urgent account security and recovery'],
 ['forgot_password','Forgot Password','Password reset and OTP help'],
 ['change_username','Change Username','Availability and username rules'],
 ['change_contacts','Change Contacts','Verified email and phone changes'],
] as const
type Category=(typeof categories)[number][0]
export function HelpCenter({onBack}:{onBack:()=>void}) {
 const [category,setCategory]=useState<Category|null>(null)
 const [questionSearch,setQuestionSearch]=useState('')
 const [subject,setSubject]=useState('')
 const [message,setMessage]=useState('')
 const [contactEmail,setContactEmail]=useState('')
 const [targetUsername,setTargetUsername]=useState('')
 const [accountEmail,setAccountEmail]=useState('')
 const [originalPhone,setOriginalPhone]=useState('')
 const [lastKnownLogin,setLastKnownLogin]=useState('')
 const [suspiciousChanges,setSuspiciousChanges]=useState('')
 const [desiredUsername,setDesiredUsername]=useState('')
 const [newEmail,setNewEmail]=useState('')
 const [newPhone,setNewPhone]=useState('')
 const [evidence,setEvidence]=useState('')
 const [busy,setBusy]=useState(false)
 const [result,setResult]=useState<{id:string;reply:string;queued:boolean}|null>(null)
 const [error,setError]=useState('')
 const selected=categories.find(c=>c[0]===category)
 const visibleCategories=categories.filter(([,label,desc])=>(label+' '+desc).toLowerCase().includes(questionSearch.toLowerCase().trim()))
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();if(!category)return
  setBusy(true);setError('')
  try{
   const {data:{session}}=await supabase.auth.getSession()
   if(category==='forgot_password') {
    const reset=await fetch(`${API_URL}/api/auth/forgot-password`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:contactEmail})})
    if(!reset.ok)throw new Error('Could not start password recovery. Please try again shortly.')
   }
   const response=await fetch(`${API_URL}/api/help/tickets`,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:`Bearer ${session.access_token}`}:{})},body:JSON.stringify({category,subject,message,contactEmail,targetUsername,accountEmail,originalPhone,lastKnownLogin,suspiciousChanges,desiredUsername,newEmail,newPhone,evidence:evidence.split(/\s+/).filter(Boolean)})})
   const body=await response.json().catch(()=>null)
   if(!response.ok)throw new Error(body?.message||'Support is temporarily unavailable.')
   setResult({id:body.ticket.id,reply:body.assistantReply,queued:body.actionQueued})
  }catch(err){setError((err as Error).message)}finally{setBusy(false)}
 }
 return <div className="help-center">
  <header className="help-header"><button onClick={onBack} aria-label="Back"><ArrowLeft/></button><div><small>KIKICHAT SUPPORT</small><h1>Help Center</h1></div><LifeBuoy size={25}/></header>
  {!category?<><div className="help-intro"><span><Bot size={22}/></span><div><h2>How can we help?</h2><p>Search common questions or choose a topic. KikiChat AI Support will help you find the right next step.</p></div></div><label className="help-search"><span>Search help topics</span><input value={questionSearch} onChange={e=>setQuestionSearch(e.target.value)} placeholder="Try password, hacked account or username…" aria-label="Search help topics" /></label><div className="help-section-heading"><h3>Browse support topics</h3><span>{visibleCategories.length} topics</span></div><div className="help-category-list">{visibleCategories.map(([id,label,desc])=><button key={id} onClick={()=>setCategory(id)} className={id==='hacked_account'?'urgent':''}><span className="help-category-icon">{id==='hacked_account'?<ShieldAlert/>:<LifeBuoy/>}</span><span><b>{label}</b><small>{desc}</small></span><ArrowRight size={18}/></button>)}{visibleCategories.length===0&&<p className="help-empty">No matching topic found. Try another keyword or choose Personal Issue to contact support.</p>}</div></>
  :result?<section className="help-result"><span className="help-success"><Bot size={25}/></span><h2>Your support case is submitted</h2><p>Reference: <b>{result.id}</b></p><div className="help-ai-reply">{result.reply}</div>{result.queued&&<p className="help-queued">A high-priority recommendation has been sent to the Admin AI Requests queue. No account action will happen until an administrator approves it.</p>}<button onClick={()=>{setResult(null);setCategory(null);setSubject('');setMessage('')}}>Start another request</button></section>
  :<form className="help-form" onSubmit={submit}><button type="button" className="help-back" onClick={()=>setCategory(null)}><ArrowLeft size={16}/> All categories</button><h2>{selected?.[1]}</h2><p>{selected?.[2]}</p>
   <label>Subject<input required minLength={3} maxLength={160} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Briefly describe the issue"/></label>
   {category==='report_account'&&<label>Reported username<input required value={targetUsername} onChange={e=>setTargetUsername(e.target.value.replace(/^@/,''))} placeholder="@username"/></label>}
   {category==='help_someone_else'&&<label>Person’s username (if known)<input value={targetUsername} onChange={e=>setTargetUsername(e.target.value.replace(/^@/,''))} placeholder="@username"/></label>}
   {category==='change_username'&&<><label>Current account email<input type="email" value={accountEmail} onChange={e=>setAccountEmail(e.target.value)} required/></label><label>Desired username<input required value={desiredUsername} onChange={e=>setDesiredUsername(e.target.value.replace(/^@/,''))} placeholder="new_username"/></label></>}
   {category==='change_contacts'&&<><label>New email address<input type="email" value={newEmail} onChange={e=>setNewEmail(e.target.value)} /></label><label>New phone number<input value={newPhone} onChange={e=>setNewPhone(e.target.value)} /></label><small className="help-safety">At least one new contact method is required. Verification is always required.</small></>}
   {category==='hacked_account'&&<><label>Original account email<input type="email" required value={accountEmail} onChange={e=>setAccountEmail(e.target.value)} /></label><label>Original phone (if available)<input value={originalPhone} onChange={e=>setOriginalPhone(e.target.value)} /></label><label>Last known successful login<input value={lastKnownLogin} onChange={e=>setLastKnownLogin(e.target.value)} placeholder="Approximate date, device or location"/></label><label>What changed or looks suspicious?<textarea required minLength={10} value={suspiciousChanges} onChange={e=>setSuspiciousChanges(e.target.value)} /></label></>}
   {(category==='forgot_password'||category==='personal_issue'||category==='help_someone_else'||category==='report_account'||category==='hacked_account')&&<label>{category==='forgot_password'?'Account email':'Contact email'}<input type="email" required={category==='forgot_password'||category==='hacked_account'} value={contactEmail} onChange={e=>setContactEmail(e.target.value)} placeholder="name@example.com"/></label>}
   <label>Describe what happened<textarea required minLength={10} maxLength={8000} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Include the steps, dates and details. Never include passwords or one-time codes."/></label>
   {category==='report_account'&&<label>Evidence links (one URL per line)<textarea value={evidence} onChange={e=>setEvidence(e.target.value)} placeholder="https://..."/></label>}
   {category==='change_contacts'&&!newEmail.trim()&&!newPhone.trim()&&<p className="help-error">Enter a new email or phone number to continue.</p>}
   {error&&<p className="help-error" role="alert">{error}</p>}<button className="help-submit" disabled={busy||(category==='change_contacts'&&!newEmail.trim()&&!newPhone.trim())}>{busy?'Submitting securely…':'Send to AI Support'} <ArrowRight size={17}/></button>
   <small className="help-safety">KikiChat support will never ask for your password, OTP or recovery codes.</small>
  </form>}
 </div>
}
