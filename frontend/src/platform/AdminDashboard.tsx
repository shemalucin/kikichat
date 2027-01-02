import { RecoveryAdmin } from './RecoveryAdmin'
import { useCallback, useEffect, useState } from 'react'
import { API_URL } from '../config'
import { supabase } from '../lib/supabase'
import { ArrowLeft, Check, ChevronDown, CircleAlert, FileImage, LayoutDashboard, Megaphone, RefreshCw, ShieldCheck, Trash2, Users, X, Flag, LifeBuoy, MessageSquare } from 'lucide-react'
import './admin.css'
import { BadgeIcon } from './VerifiedBadge'
import { setCachedBadge, type BadgeTier } from './verification'

type Overview = Record<string, number>
type UserRow = { id:string; email?:string; username?:string; full_name?:string; banned:boolean; verification:BadgeTier|null }
type PostRow = { id:string; user_id:string; caption?:string; media_type?:string; media_url?:string; created_at:string }
type RequestRow = { id:string; action:string; recommendation:string; priority:string; evidence:Record<string,unknown>; target_user_id:string; created_at:string }
type LogRow = { id:number; action:string; target?:string; created_at:string }
type ReportRow = { id:string; reporter_id:string; target_type:'post'|'comment'|'user'|'story'; target_id:string; reason:string; details:string; status:'pending'|'reviewed'|'actioned'|'dismissed'; created_at:string }
type SettingRow = { key:string; value:boolean; description:string }
type SupportTicket = { id:string; user_id:string; subject:string; category:string; priority:string; status:string; description:string; created_at:string; updated_at:string }
type Tab = 'overview'|'users'|'content'|'reports'|'requests'|'logs'|'announcements'|'settings'|'support'

async function adminFetch<T>(path:string, init:RequestInit = {}):Promise<T> {
  const {data:{session}} = await supabase.auth.getSession()
  if (!session) throw new Error('Your session has expired. Sign in again.')
  const response = await fetch(`${API_URL}/api/admin${path}`, { ...init, headers:{ 'Content-Type':'application/json', Authorization:`Bearer ${session.access_token}`, ...(init.headers||{}) } })
  const body = await response.json().catch(()=>null)
  if (!response.ok) throw new Error(body?.error?.message || body?.message || 'Admin request failed. Please retry.')
  return body as T
}


async function helpAdminFetch<T>(path:string, init:RequestInit = {}):Promise<T> {
  const {data:{session}} = await supabase.auth.getSession()
  if (!session) throw new Error('Your session has expired. Sign in again.')
  const response = await fetch(`${API_URL}/api/help${path}`, { ...init, headers:{ 'Content-Type':'application/json', Authorization:`Bearer ${session.access_token}`, ...(init.headers||{}) } })
  const body = await response.json().catch(()=>null)
  if (!response.ok) throw new Error(body?.error?.message || body?.message || 'Support request failed.')
  return body as T
}

export function AdminDashboard({ onWebsite }: { onWebsite:()=>void }) {
  const [tab,setTab]=useState<Tab>('overview')
  const [overview,setOverview]=useState<Overview>({})
  const [users,setUsers]=useState<UserRow[]>([])
  const [posts,setPosts]=useState<PostRow[]>([])
  const [reports,setReports]=useState<ReportRow[]>([])
  const [requests,setRequests]=useState<RequestRow[]>([])
  const [logs,setLogs]=useState<LogRow[]>([])
  const [settings,setSettings]=useState<SettingRow[]>([])
  const [supportTickets,setSupportTickets]=useState<SupportTicket[]>([])
  const [selectedTicket,setSelectedTicket]=useState<SupportTicket|null>(null)
  const [supportMessages,setSupportMessages]=useState<Array<{id:string;sender_role:string;body:string;created_at:string}>>([])
  const [supportReply,setSupportReply]=useState('')
  const [search,setSearch]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [announcement,setAnnouncement]=useState({title:'',body:'',severity:'info'})

  const load = useCallback(async()=>{
    setBusy(true);setError('')
    try {
      if(tab==='overview') setOverview(await adminFetch<Overview>('/overview'))
      if(tab==='users') setUsers(await adminFetch<UserRow[]>('/users'))
      if(tab==='content') setPosts(await adminFetch<PostRow[]>('/posts'))
      if(tab==='reports') setReports(await adminFetch<ReportRow[]>('/reports'))
      if(tab==='requests') setRequests(await adminFetch<RequestRow[]>('/requests'))
      if(tab==='logs') setLogs(await adminFetch<LogRow[]>('/logs'))
      if(tab==='settings') setSettings(await adminFetch<SettingRow[]>('/settings'))
      if(tab==='support') setSupportTickets((await helpAdminFetch<{tickets:SupportTicket[]}>('/admin/tickets')).tickets)
    } catch(e) { setError((e as Error).message) } finally { setBusy(false) }
  },[tab])
  useEffect(()=>{void load();if(tab!=='overview')return;const timer=window.setInterval(()=>void load(),30000);return()=>window.clearInterval(timer)},[load,tab])

  const userAction=async(id:string,action:string)=>{
    if(!window.confirm(`Confirm ${action} for this account?`))return
    try {await adminFetch(`/users/${id}/${action}`,{method:'POST'});await load()} catch(e){setError((e as Error).message)}
  }
  const setBadge=async(id:string,tier:BadgeTier|null)=>{
    if(!window.confirm(tier?`Give this account the ${tier} tick?`:'Remove the verification tick from this account?'))return
    try {await adminFetch(`/users/${id}/verification`,tier?{method:'PUT',body:JSON.stringify({tier})}:{method:'DELETE'});setCachedBadge(id,tier);await load()} catch(e){setError((e as Error).message)}
  }
  const decide=async(id:string,decision:'approve'|'reject')=>{
    try {await adminFetch(`/requests/${id}/${decision}`,{method:'POST'});await load()}catch(e){setError((e as Error).message)}
  }
  const reviewReport=async(id:string,status:'reviewed'|'actioned'|'dismissed')=>{
    if(status==='actioned'&&!window.confirm('Apply the moderation action to the reported item or account?'))return
    try { await adminFetch('/reports/'+id,{method:'PATCH',body:JSON.stringify({status})}); await load() } catch(e) { setError((e as Error).message) }
  }
  const moderatePost=async(id:string,status:'approved'|'review'|'removed')=>{
    try { await adminFetch('/posts/'+id+'/moderation',{method:'PATCH',body:JSON.stringify({status})}); await load() } catch(e) { setError((e as Error).message) }
  }
  const removePost=async(id:string)=>{
    if(!window.confirm('Permanently delete this post?'))return
    try {await adminFetch(`/posts/${id}`,{method:'DELETE'});await load()}catch(e){setError((e as Error).message)}
  }
  const changeSetting=async(key:string,value:boolean)=>{
    try { await adminFetch('/settings/'+key,{method:'PUT',body:JSON.stringify({value})}); setSettings(all=>all.map(s=>s.key===key?{...s,value}:s)); setError('Platform setting updated.') } catch(e) { setError((e as Error).message) }
  }
  const openSupportTicket=async(ticket:SupportTicket)=>{setSelectedTicket(ticket);try{const r=await helpAdminFetch<{messages:Array<{id:string;sender_role:string;body:string;created_at:string}>}>('/tickets/'+ticket.id+'/messages');setSupportMessages(r.messages)}catch(e){setError((e as Error).message)}}
  const updateSupportStatus=async(status:string)=>{if(!selectedTicket)return;try{await helpAdminFetch('/admin/tickets/'+selectedTicket.id,{method:'PATCH',body:JSON.stringify({status})});setSelectedTicket({...selectedTicket,status});await load()}catch(e){setError((e as Error).message)}}
  const sendSupportReply=async(e:React.FormEvent)=>{e.preventDefault();if(!selectedTicket||!supportReply.trim())return;try{await helpAdminFetch('/admin/tickets/'+selectedTicket.id+'/reply',{method:'POST',body:JSON.stringify({body:supportReply})});setSupportReply('');await openSupportTicket({...selectedTicket,status:'waiting_user'});await load()}catch(e){setError((e as Error).message)}}
  const publish=async(e:React.FormEvent)=>{
    e.preventDefault()
    try {await adminFetch('/announcements',{method:'POST',body:JSON.stringify({...announcement,is_published:true})});setAnnouncement({title:'',body:'',severity:'info'});setError('Announcement published.')}catch(e){setError((e as Error).message)}
  }
  const nav: {id:Tab;label:string;icon:typeof LayoutDashboard}[]=[
    {id:'overview',label:'Overview',icon:LayoutDashboard},{id:'users',label:'Users',icon:Users},
    {id:'content',label:'Content',icon:FileImage},{id:'reports',label:'Reports',icon:Flag},{id:'requests',label:'AI Requests',icon:ShieldCheck},
    {id:'logs',label:'Activity logs',icon:CircleAlert},{id:'announcements',label:'Announcements',icon:Megaphone},{id:'settings',label:'Site settings',icon:LayoutDashboard},{id:'support',label:'Support Center',icon:LifeBuoy},
  ]
  return <div className="admin-shell">
    <aside className="admin-nav"><div className="admin-brand"><span className="admin-brand-mark">K</span><div><b>KikiChat</b><small>Administration</small></div></div>
      <div className="admin-nav-items">{nav.map(({id,label,icon:Icon})=><button key={id} className={tab===id?'active':''} onClick={()=>setTab(id)}><Icon size={18}/>{label}{id==='requests'&&requests.length>0&&<i>{requests.length}</i>}</button>)}</div>
      <button className="admin-back" onClick={onWebsite}><ArrowLeft size={18}/> Go to website</button>
    </aside>
    <main className="admin-main"><header className="admin-top"><div><small>KIKICHAT / ADMIN</small><h1>{nav.find(n=>n.id===tab)?.label}</h1></div><button className="admin-refresh" onClick={()=>void load()} disabled={busy}><RefreshCw size={16}/> Refresh</button></header>
      {error&&<div className="admin-alert" role="status">{error}<button onClick={()=>setError('')}><X size={16}/></button></div>}
      {tab==='overview'&&<><div className="admin-stat-grid">{Object.entries(overview).map(([label,value])=><article className="admin-stat" key={label}><span>{label}</span><strong>{value.toLocaleString()}</strong><small>Live database count</small></article>)}</div><section className="admin-panel"><h2>Platform operations</h2><p>Review reports and protect users. Critical AI recommendations remain pending until you approve them.</p><button onClick={()=>setTab('requests')} className="admin-primary">Review AI requests</button></section></>}
      {tab==='users'&&<section className="admin-panel"><div className="admin-panel-head"><h2>Registered accounts</h2><input placeholder="Search name, username or email" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="admin-table-wrap"><table><thead><tr><th>Account</th><th>Status</th><th>Actions</th></tr></thead><tbody>{users.filter(u=>[u.email,u.username,u.full_name].some(v=>v?.toLowerCase().includes(search.toLowerCase()))).map(u=><tr key={u.id}><td><b>{u.full_name||u.username||'KikiChat user'}{u.verification&&<BadgeIcon tier={u.verification}/>}</b><small>@{u.username||'—'} · {u.email||'—'}</small></td><td><span className={u.banned?'status-bad':'status-good'}>{u.banned?'Suspended':'Active'}</span></td><td className="admin-actions"><select aria-label={`Verification tick for ${u.username||u.email}`} value={u.verification??''} onChange={e=>void setBadge(u.id,(e.target.value||null) as BadgeTier|null)}><option value="">No tick</option><option value="blue">Blue tick</option><option value="white">White tick</option></select><button onClick={()=>void userAction(u.id,u.banned?'restore':'suspend')}>{u.banned?'Restore':'Suspend'}</button><button className="danger" onClick={()=>void userAction(u.id,'ban')}>Ban</button></td></tr>)}</tbody></table></div></section>}
      {tab==='content'&&<section className="admin-panel"><h2>Posts and uploaded media</h2><div className="admin-table-wrap"><table><thead><tr><th>Content</th><th>Type</th><th>Uploaded</th><th>Action</th></tr></thead><tbody>{posts.map(p=><tr key={p.id}><td><b>{p.caption||'Untitled post'}</b><small>{p.user_id}</small>{p.media_url&&<a href={p.media_url} target="_blank" rel="noreferrer">Open media</a>}</td><td>{p.media_type||'Post'}</td><td>{new Date(p.created_at).toLocaleString()}</td><td className="admin-actions"><button onClick={()=>void moderatePost(p.id,"approved")}>Approve</button><button onClick={()=>void moderatePost(p.id,"review")}>Review</button><button className="danger" onClick={()=>void removePost(p.id)}><Trash2 size={15}/> Delete</button></td></tr>)}</tbody></table></div></section>}
      {tab==='reports'&&<section className="admin-panel"><h2>Trust &amp; Safety reports</h2>
        {reports.filter(r=>r.status==='pending').length===0&&<p className="admin-empty">No pending reports.</p>}
        <div className="admin-table-wrap"><table><thead><tr><th>Reported item</th><th>Reason</th><th>Reporter</th><th>Submitted</th><th>Action</th></tr></thead><tbody>
          {reports.filter(r=>r.status==='pending').map(r=><tr key={r.id}>
            <td><b>{r.target_type.toUpperCase()}</b><small>{r.target_id}</small>{r.details&&<small>{r.details}</small>}</td>
            <td>{r.reason}</td><td><small>{r.reporter_id}</small></td><td>{new Date(r.created_at).toLocaleString()}</td>
            <td className="admin-actions"><button onClick={()=>void reviewReport(r.id,'reviewed')}>Reviewed</button><button className="admin-primary" onClick={()=>void reviewReport(r.id,'actioned')}>Take action</button><button className="danger" onClick={()=>void reviewReport(r.id,'dismissed')}>Dismiss</button></td>
          </tr>)}
        </tbody></table></div>
      </section>}
      {tab==='requests'&&<section className="admin-panel"><h2>Human approval required</h2>{requests.length===0&&<p className="admin-empty">No pending AI requests.</p>}{requests.map(r=><article className="admin-request" key={r.id}><div className="admin-request-top"><span className={r.priority==='high'?'status-bad':'status-good'}>{r.priority} priority</span><small>{new Date(r.created_at).toLocaleString()}</small></div><h3>{r.action.toUpperCase()} · {r.target_user_id}</h3><p>{r.recommendation}</p><details><summary>Review submitted evidence <ChevronDown size={15}/></summary><pre>{JSON.stringify(r.evidence,null,2)}</pre></details><div className="admin-actions"><button className="admin-primary" onClick={()=>void decide(r.id,'approve')}><Check size={15}/> Approve</button><button className="danger" onClick={()=>void decide(r.id,'reject')}><X size={15}/> Reject</button></div></article>)}</section>}
            {tab==='logs'&&<section className="admin-panel"><h2>Recent administrator activity</h2>{logs.map(l=><div className="admin-log" key={l.id}><b>{l.action}</b><span>{l.target||'—'}</span><small>{new Date(l.created_at).toLocaleString()}</small></div>)}</section>}
      {tab==='settings'&&<section className="admin-panel"><h2>Platform controls</h2><p>Changes are saved immediately and recorded in the administrator activity log.</p>{settings.map(s=><label className="admin-setting" key={s.key}><span><b>{s.key.replaceAll('_',' ')}</b><small>{s.description}</small></span><input type="checkbox" role="switch" checked={s.value===true} onChange={e=>void changeSetting(s.key,e.target.checked)}/></label>)}</section>}
      {tab==='support'&&<RecoveryAdmin />}
      {tab==='support'&&<section className="admin-panel"><div className="admin-panel-head"><h2>Customer support requests</h2><select defaultValue="all" onChange={async e=>{try{setSupportTickets((await helpAdminFetch<{tickets:SupportTicket[]}>('/admin/tickets?status='+e.target.value)).tickets)}catch(err){setError((err as Error).message)}}}><option value="all">All tickets</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="waiting_user">Waiting for user</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></div>
        {!selectedTicket?<div className="admin-table-wrap"><table><thead><tr><th>Request</th><th>Category</th><th>Priority</th><th>Status</th><th>Submitted</th><th></th></tr></thead><tbody>{supportTickets.map(t=><tr key={t.id}><td><b>{t.subject}</b><small>{t.user_id}</small></td><td>{t.category}</td><td>{t.priority}</td><td>{t.status.replace('_',' ')}</td><td>{new Date(t.created_at).toLocaleString()}</td><td><button onClick={()=>void openSupportTicket(t)}>Open</button></td></tr>)}</tbody></table></div>
        :<div className="admin-support-detail"><button onClick={()=>setSelectedTicket(null)} className="admin-back"><ArrowLeft size={15}/> Back to tickets</button><h3>{selectedTicket.subject}</h3><p>{selectedTicket.description}</p><div className="admin-support-meta"><span>{selectedTicket.category}</span><span>{selectedTicket.priority} priority</span><select value={selectedTicket.status} onChange={e=>void updateSupportStatus(e.target.value)}><option value="open">Open</option><option value="in_progress">In progress</option><option value="waiting_user">Waiting for user</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></div><div className="admin-support-thread">{supportMessages.map(m=><article key={m.id}><small>{m.sender_role==='admin'?'Admin':'User'} · {new Date(m.created_at).toLocaleString()}</small><p>{m.body}</p></article>)}</div><form className="admin-support-reply" onSubmit={sendSupportReply}><textarea required value={supportReply} onChange={e=>setSupportReply(e.target.value)} placeholder="Write a reply to the user…"/><button className="admin-primary"><MessageSquare size={15}/> Send reply</button></form></div>}
      </section>}
      {tab==='announcements'&&<section className="admin-panel"><h2>Publish a platform announcement</h2><form className="admin-announcement" onSubmit={publish}><label>Title<input required minLength={3} maxLength={120} value={announcement.title} onChange={e=>setAnnouncement({...announcement,title:e.target.value})}/></label><label>Message<textarea required maxLength={4000} value={announcement.body} onChange={e=>setAnnouncement({...announcement,body:e.target.value})}/></label><label>Severity<select value={announcement.severity} onChange={e=>setAnnouncement({...announcement,severity:e.target.value})}><option value="info">Information</option><option value="success">Success</option><option value="warning">Warning</option><option value="critical">Critical</option></select></label><button className="admin-primary">Publish announcement</button></form></section>}
    </main>
  </div>
}
