import { useCallback,useEffect,useState,type FormEvent } from 'react'
import { FileText,Plus,Save,Trash2,RefreshCw } from 'lucide-react'
import { API_URL } from '../config'
import { supabase } from '../lib/supabase'
import { Empty } from './ui'
import './drafts.css'

type Draft={id:string;caption:string;media_type:string;external_url:string|null;created_at:string;updated_at:string}
async function request(path:string,init?:RequestInit){const {data}=await supabase.auth.getSession();if(!data.session)throw new Error('Please sign in again.');const response=await fetch(API_URL+'/api/content'+path,{...init,headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token,...init?.headers}});const body=await response.json().catch(()=>null);if(!response.ok)throw new Error(body?.error?.message||'Could not complete this action.');return body}
export function DraftsPage(){const [items,setItems]=useState<Draft[]>([]),[caption,setCaption]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const load=useCallback(async()=>{setError('');try{const result=await request('/drafts');setItems(result.drafts||[])}catch(e){setError((e as Error).message)}},[])
 useEffect(()=>{void load()},[load])
 const create=async(e:FormEvent)=>{e.preventDefault();if(!caption.trim()||busy)return;setBusy(true);try{await request('/drafts',{method:'POST',body:JSON.stringify({caption:caption.trim(),mediaType:'text'})});setCaption('');await load()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const remove=async(id:string)=>{if(busy)return;setBusy(true);try{await request('/drafts/'+id,{method:'DELETE'});setItems(old=>old.filter(x=>x.id!==id))}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <section className="page drafts-page"><header className="drafts-heading"><div><span>CREATOR STUDIO</span><h1><FileText size={26}/> Your drafts</h1><p>Save ideas privately and come back to them before publishing.</p></div><button onClick={()=>void load()} aria-label="Refresh drafts"><RefreshCw size={17}/></button></header>
 <form className="drafts-compose" onSubmit={create}><label htmlFor="draft-caption">New text draft</label><textarea id="draft-caption" value={caption} maxLength={5000} onChange={e=>setCaption(e.target.value)} placeholder="Write an idea, caption or post draft…"/><div><small>{caption.length}/5000 · Only you can see your drafts</small><button disabled={busy||!caption.trim()}><Plus size={16}/> Save draft</button></div></form>
 {error&&<p className="drafts-error" role="alert">{error}</p>}
 <div className="drafts-list">{items.map(item=><article className="draft-item" key={item.id}><div><span>TEXT DRAFT · {new Date(item.updated_at).toLocaleString()}</span><p>{item.caption}</p></div><button aria-label="Delete draft" disabled={busy} onClick={()=>void remove(item.id)}><Trash2 size={17}/></button></article>)}</div>
 {items.length===0&&!error&&<Empty title="No drafts saved" text="Save a caption or idea here before publishing it."/>}
 </section>
}
