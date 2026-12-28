import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Bot, ImagePlus, Send, Sparkles, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { API_URL } from '../config'
import './ai-companion.css'

type Companion={user_id:string;ai_name:string;avatar_url:string|null;avatar_preset:string}
type ChatMessage={id:string;role:'user'|'assistant';content:string;created_at:string}
const presets=['nova','orbit','pixel','aurora','luna','zen']
const avatar=(preset:string)=>'https://api.dicebear.com/9.x/bottts-neutral/svg?seed='+encodeURIComponent(preset)

export function AICompanion({onClose}:{onClose:()=>void}){
 const [companion,setCompanion]=useState<Companion|null>(null)
 const [messages,setMessages]=useState<ChatMessage[]>([])
 const [name,setName]=useState('')
 const [preset,setPreset]=useState('nova')
 const [file,setFile]=useState<File|null>(null)
 const [draft,setDraft]=useState('')
 const [loading,setLoading]=useState(true)
 const [sending,setSending]=useState(false)
 const [saving,setSaving]=useState(false)
 const [error,setError]=useState('')
 const [signedAvatar,setSignedAvatar]=useState('')
 const bottom=useRef<HTMLDivElement>(null)
 const token=useCallback(async()=>{const {data}=await supabase.auth.getSession();return data.session?.access_token||''},[])
 const request=useCallback(async(path:string,init:RequestInit={})=>{const access=await token();if(!access)throw new Error('Please sign in again.');const response=await fetch(API_URL+'/api/ai'+path,{...init,headers:{'Content-Type':'application/json',Authorization:'Bearer '+access,...init.headers}});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.message||'This service is temporarily unavailable.');return data},[token])
 const load=useCallback(async()=>{setLoading(true);setError('');try{const data=await request('/companion');setCompanion(data.companion);setMessages(data.messages||[]);if(data.companion){setName(data.companion.ai_name);setPreset(data.companion.avatar_preset);if(data.companion.avatar_url && !/^https?:\\/\\//i.test(data.companion.avatar_url)){const {data:signed}=await supabase.storage.from('ai-companion-avatars').createSignedUrl(data.companion.avatar_url,3600);setSignedAvatar(signed?.signedUrl||'')}else setSignedAvatar(data.companion.avatar_url||avatar(data.companion.avatar_preset))}}catch(e){setError(e instanceof Error?e.message:'Could not load your AI.')}finally{setLoading(false)}},[request])
 useEffect(()=>{void load()},[load])
 useEffect(()=>{bottom.current?.scrollIntoView({behavior:'smooth'})},[messages,sending])
 useEffect(()=>{if(!companion)return;const channel=supabase.channel('ai-companion-'+companion.user_id).on('postgres_changes',{event:'INSERT',schema:'public',table:'ai_companion_messages',filter:'user_id=eq.'+companion.user_id},({new:row})=>{const m=row as ChatMessage;setMessages(old=>old.some(x=>x.id===m.id)?old:[...old,m])}).subscribe();return()=>{void supabase.removeChannel(channel)}},[companion])
 const create=async()=>{if(!name.trim())return setError('Enter a name for your AI.');setSaving(true);setError('');try{let path:string|null=null;if(file){if(file.size>5*1024*1024)throw new Error('Choose an image under 5 MB.');path=(await supabase.storage.from('ai-companion-avatars').upload((await supabase.auth.getUser()).data.user!.id+'/avatar-'+Date.now(),file,{upsert:true,contentType:file.type})).data?.path||null;if(!path)throw new Error('Could not upload this avatar.')}const data=await request('/companion',{method:'PUT',body:JSON.stringify({ai_name:name.trim(),avatar_url:path,avatar_preset:preset})});setCompanion(data.companion);setSignedAvatar(path?(await supabase.storage.from('ai-companion-avatars').createSignedUrl(path,3600)).data?.signedUrl||avatar(preset):avatar(preset))}catch(e){setError(e instanceof Error?e.message:'Could not create your AI.')}finally{setSaving(false)}}
 const send=async()=>{const content=draft.trim();if(!content||sending)return;setDraft('');setError('');const optimistic:ChatMessage={id:'local-'+Date.now(),role:'user',content,created_at:new Date().toISOString()};setMessages(old=>[...old,optimistic]);setSending(true);try{const data=await request('/companion',{method:'POST',body:JSON.stringify({message:content})});setMessages(old=>[...old.filter(m=>m.id!==optimistic.id),{id:'assistant-'+Date.now(),role:'assistant',content:data.message.content,created_at:new Date().toISOString()}])}catch(e){setMessages(old=>old.filter(m=>m.id!==optimistic.id));setDraft(content);setError(e instanceof Error?e.message:'Your AI could not reply.')}finally{setSending(false)}}
 return <div className="kc-ai-backdrop"><section className="kc-ai-panel" role="dialog" aria-modal="true" aria-label="AI companion">
  <header><button aria-label="Back to messages" onClick={onClose}><ArrowLeft size={20}/></button><span className="kc-ai-head-avatar"><img src={signedAvatar||avatar(companion?.avatar_preset||preset)} alt=""/></span><span className="kc-ai-heading"><strong>{companion?.ai_name||'Your AI Companion'}</strong><small><i/> Personal AI · English & Kinyarwanda</small></span><button aria-label="Close" onClick={onClose}><X size={20}/></button></header>
  {loading?<div className="kc-ai-loading"><Sparkles/> Preparing your AI…</div>:!companion?<div className="kc-ai-onboard"><span className="kc-ai-orb"><Bot size={34}/></span><h2>Create your AI name</h2><p>Give your companion a name and choose an avatar. You can chat in English or Kinyarwanda.</p><label>AI name<input maxLength={32} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Nova"/></label><strong className="kc-ai-label">Choose an avatar</strong><div className="kc-ai-presets">{presets.map(p=><button key={p} className={preset===p?'selected':''} onClick={()=>{setPreset(p);setFile(null)}}><img src={avatar(p)} alt={p}/><small>{p}</small></button>)}</div><label className="kc-ai-upload"><ImagePlus size={18}/>{file?file.name:'Upload optional profile image'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>{error&&<p className="kc-ai-error">{error}</p>}<button className="kc-ai-primary" disabled={saving||!name.trim()} onClick={()=>void create()}>{saving?'Creating…':'Create my AI'}</button></div>:<><div className="kc-ai-messages">{!messages.length&&<div className="kc-ai-welcome"><span className="kc-ai-orb"><Sparkles/></span><h3>Hi! I’m {companion.ai_name}.</h3><p>What would you like to talk about today?</p></div>}{messages.map(m=><div key={m.id} className={'kc-ai-message '+m.role}><p>{m.content}</p><small>{new Date(m.created_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small></div>)}{sending&&<div className="kc-ai-typing">Thinking<span>•••</span></div>}<div ref={bottom}/></div><div className="kc-ai-compose"><textarea value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send()}}} placeholder="Message your AI…" rows={1}/><button aria-label="Send message" disabled={!draft.trim()||sending} onClick={()=>void send()}><Send size={18}/></button></div>{error&&<p className="kc-ai-error kc-ai-bottom-error">{error}</p>}</>}
 </section></div>
}
