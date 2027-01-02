import { EmojiField } from '../emoji/EmojiField'
import { RichText } from '../emoji/RichText'
import { AiAssist } from './AiAssist'
import { useCallback,useEffect,useRef,useState,type ChangeEvent,type FormEvent } from 'react'
import { FileText,Trash2,RefreshCw,CalendarClock,Edit2,Save,X,ExternalLink,ImagePlus,Video,Film,Clock3,Send,Images,Layers3,LoaderCircle } from 'lucide-react'
import { API_URL, fetchWithRetry } from '../config'
import { supabase } from '../lib/supabase'
import { Empty } from './ui'
import { getGoogleDriveStatus, uploadDriveMedia, deleteDriveMedia, useResolvedDriveMediaUrl } from './driveMedia'
import { GoogleDriveGate } from './GoogleDriveGate'
import { href } from './route'
import './drafts.css'

type Draft={id:string;caption:string;media_type:'text'|'image'|'video'|'link'|'voice';target_type:'post'|'story';media_url:string|null;media_urls:string[]|null;external_url:string|null;background_style:string|null;audience:'followers'|'close_friends';status:'draft'|'scheduled'|'publishing'|'published'|'failed';scheduled_at:string|null;published_post_id:string|null;published_story_id:string|null;last_error:string|null;created_at:string;updated_at:string}
type EditorState={caption:string;targetType:'post'|'story';mediaType:'text'|'image'|'video'|'link'|'voice';mediaUrl:string|null;mediaUrls:string[];externalUrl:string;audience:'followers'|'close_friends';scheduledAt:string}
const blank:EditorState={caption:'',targetType:'post',mediaType:'text',mediaUrl:null,mediaUrls:[],externalUrl:'',audience:'followers',scheduledAt:''}
const localDate=(value:string)=>{const date=new Date(value);date.setMinutes(date.getMinutes()-date.getTimezoneOffset());return date.toISOString().slice(0,16)}
async function request(path:string,init?:RequestInit){const {data}=await supabase.auth.getSession();if(!data.session)throw new Error('Please sign in again.');const response=await fetchWithRetry(API_URL+'/api/content'+path,{...init,headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token,...init?.headers}});const body=await response.json().catch(()=>null);if(!response.ok)throw new Error(body?.error?.message||'Could not complete this action.');return body}
function DraftMediaTile({url,video,alt,controls=false,muted=false}:{url:string;video:boolean;alt:string;controls?:boolean;muted?:boolean}) {
 const src=useResolvedDriveMediaUrl(url)
 return video?<video src={src||undefined} controls={controls} muted={muted} playsInline/>:<img src={src||undefined} alt={alt}/>
}

export function DraftsPage(){
 const [items,setItems]=useState<Draft[]>([])
 const [form,setForm]=useState<EditorState>(blank)
 const [editing,setEditing]=useState<string|null>(null)
 const [busy,setBusy]=useState(false),[uploading,setUploading]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [driveGate,setDriveGate]=useState(()=>new URLSearchParams(window.location.search).has('drive'))
 const fileRef=useRef<HTMLInputElement>(null)
 const pendingDriveUploads=useRef<string[]>([])
 const load=useCallback(async()=>{setError('');try{const result=await request('/drafts');setItems(result.drafts||[])}catch(e){setError((e as Error).message)}},[])
 useEffect(()=>{void load()},[load])
 const patch=(next:Partial<EditorState>)=>setForm(old=>({...old,...next}))
 const uploadFiles=async(files:FileList|null)=>{
  if(!files?.length)return
  const chosen=Array.from(files)
  const type=chosen[0].type.startsWith('video/')?'video':chosen[0].type.startsWith('image/')?'image':'invalid'
  if(type==='invalid'||chosen.some(f=>type==='video'?!f.type.startsWith('video/'):!f.type.startsWith('image/'))){setError('Choose image files together or one video file.');return}
  if(type==='video'&&(chosen.length!==1||form.targetType==='story'&&chosen[0].size>25*1024*1024)){setError('Choose one video. Story videos must be 25 MB or smaller.');return}
  if(form.targetType==='story'&&chosen.length!==1){setError('Choose one image or video for a story.');return}
  if(type==='image'&&chosen.length>10){setError('You can add up to 10 images to one post.');return}
  const max= form.targetType==='story'?25*1024*1024:100*1024*1024
  if(chosen.some(f=>f.size>max)){setError('A selected file is too large for this destination.');return}
  setError('');setNotice('')
  try {
   const drive=await getGoogleDriveStatus()
   if(!drive.connected){setDriveGate(true);return}
  } catch {
   setDriveGate(true)
   return
  }
  setUploading(true)
  const urls:string[]=[]
  try{
   for(const file of chosen){
    const safe=file.name.normalize('NFKD').replace(/[^\w.-]/g,'_').slice(-90)
    const path='drafts/'+crypto.randomUUID()+'-'+safe
    const url=await uploadDriveMedia(file,path,'private')
    urls.push(url)
   }
   pendingDriveUploads.current.push(...urls)
   patch({mediaType:type,mediaUrl:urls[0],mediaUrls:type==='image'&&form.targetType==='post'?urls:[],targetType:form.targetType})
   setNotice(chosen.length>1?chosen.length+' images uploaded to your private Google Drive and attached.':'Media uploaded to your private Google Drive and attached.')
  }catch(e){
   if(urls.length)await Promise.all(urls.map(deleteDriveMedia))
   setError((e as Error).message||'Google Drive upload failed.')
  }
  finally{setUploading(false);if(fileRef.current)fileRef.current.value=''}
 }
 const reset=(cleanup=true)=>{if(cleanup){const unused=[...pendingDriveUploads.current];pendingDriveUploads.current=[];void Promise.all(unused.map(deleteDriveMedia))}setForm(blank);setEditing(null);setNotice('');if(fileRef.current)fileRef.current.value=''}
 const beginEdit=(item:Draft)=>{
  setEditing(item.id);setForm({caption:item.caption,targetType:item.target_type,mediaType:item.media_type,mediaUrl:item.media_url,mediaUrls:item.media_urls??[],externalUrl:item.external_url??'',audience:item.audience??'followers',scheduledAt:item.scheduled_at?localDate(item.scheduled_at):''})
  setNotice('');setError('')
  window.scrollTo({top:0,behavior:'smooth'})
 }
 const save=async(e:FormEvent,publishNow=false)=>{
  e.preventDefault();if(busy||uploading)return
  if(!form.caption.trim()&&!form.mediaUrl&&!form.mediaUrls.length)return setError('Add a caption or attach media before saving.')
  if(!publishNow&&form.scheduledAt&&new Date(form.scheduledAt).getTime()<=Date.now())return setError('Choose a publishing time in the future.')
  setBusy(true);setError('');setNotice('')
  const body={caption:form.caption.trim(),mediaType:form.mediaType,targetType:form.targetType,mediaUrl:form.mediaUrl,mediaUrls:form.targetType==='story'?[]:form.mediaUrls,externalUrl:form.externalUrl||undefined,audience:form.audience,scheduledAt:!publishNow&&form.scheduledAt?new Date(form.scheduledAt).toISOString():null}
  try{
   const previous=editing?items.find(item=>item.id===editing):undefined
   const result=await request(editing?'/drafts/'+editing:'/drafts',{method:editing?'PATCH':'POST',body:JSON.stringify(body)})
   const keep=new Set([body.mediaUrl,...body.mediaUrls].filter((value):value is string=>!!value))
   const oldUrls=[previous?.media_url,...(previous?.media_urls??[])].filter((value):value is string=>!!value&&!keep.has(value)&&value.includes('/api/drive/google/media/'))
   if(oldUrls.length)await Promise.all(oldUrls.map(deleteDriveMedia))
   const abandoned=pendingDriveUploads.current.filter(url=>!keep.has(url))
   if(abandoned.length)await Promise.all(abandoned.map(deleteDriveMedia))
   pendingDriveUploads.current=[]
   if(publishNow)await request('/drafts/'+result.draft.id+'/publish',{method:'POST'})
   const message=publishNow?'Your content is published.':form.scheduledAt?'Your content is scheduled.':'Your draft is safely saved.'
   reset(false);await load();setNotice(message)
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const publish=async(id:string)=>{if(busy)return;setBusy(true);setError('');try{await request('/drafts/'+id+'/publish',{method:'POST'});await load();setNotice('Your content is published.')}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const remove=async(id:string)=>{if(busy)return;setBusy(true);try{const item=items.find(x=>x.id===id);await request('/drafts/'+id,{method:'DELETE'});const media=[item?.media_url,...(item?.media_urls??[])].filter((url):url is string=>!!url&&url.includes('/api/drive/google/media/'));if(media.length)await Promise.all(media.map(deleteDriveMedia));setItems(old=>old.filter(x=>x.id!==id));if(editing===id)reset()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const mediaList=(item:Draft)=>item.media_urls?.length?item.media_urls:item.media_url?[item.media_url]:[]
 const statusLabel=(item:Draft)=>item.status==='scheduled'&&item.scheduled_at?'Scheduled · '+new Date(item.scheduled_at).toLocaleString():item.status==='publishing'?'Publishing now':item.status==='published'?'Published successfully':item.status==='failed'?'Publishing failed':'Saved draft'
 const onFiles=(e:ChangeEvent<HTMLInputElement>)=>void uploadFiles(e.target.files)
 return <section className="page drafts-page">
  <header className="drafts-heading"><div><span>CREATOR STUDIO</span><h1><FileText size={26}/> Draft studio</h1><p>Create, edit and schedule posts or stories. Your work stays saved until you publish it.</p></div><button className="draft-refresh" onClick={()=>void load()} aria-label="Refresh drafts"><RefreshCw size={17}/></button></header>
  <div className="drafts-studio-grid">
   <form className="drafts-compose" onSubmit={save}>
    <div className="draft-compose-top"><div><span className="draft-kicker">{editing?'CONTINUE YOUR WORK':'CREATE SOMETHING'}</span><h2>{editing?'Edit your draft':'New content draft'}</h2></div><span className="draft-private"><Layers3 size={14}/> Private</span></div>
    <div className="draft-target-tabs"><button type="button" className={form.targetType==='post'?'active':''} onClick={()=>patch({targetType:'post',mediaType:form.mediaType==='voice'?'text':form.mediaType})}><Images size={16}/> Post</button><button type="button" className={form.targetType==='story'?'active':''} onClick={()=>patch({targetType:'story',mediaType:form.mediaType==='link'?'text':form.mediaType,mediaUrls:[]})}><Film size={16}/> Story</button></div>
    <label className="draft-caption-label" htmlFor="draft-caption">Caption or story text</label>
    <EmojiField><textarea id="draft-caption" value={form.caption} maxLength={5000} onChange={e=>patch({caption:e.target.value})} placeholder={form.targetType==='story'?'Add a story caption or a short message…':'What would you like to share with your community?'} /></EmojiField>
<AiAssist value={form.caption} onChange={v=>patch({caption:v})} context="caption" limit={5000} />
    <div className="draft-upload-zone" onClick={()=>fileRef.current?.click()} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const dt=e.dataTransfer;if(dt.files.length)void uploadFiles(dt.files)}} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter'||e.key===' ')fileRef.current?.click()}}>
     {uploading?<LoaderCircle className="draft-spin" size={25}/>:<div className="draft-upload-icon"><ImagePlus size={22}/><Video size={20}/></div>}
     <strong>{uploading?'Uploading your media…':'Add photos or video'}</strong><span>Drop files here or browse · JPG, PNG, WEBP, MP4, WEBM</span><small>{form.targetType==='story'?'Story media up to 25 MB':'Post media up to 100 MB · Up to 10 photos'}</small>
    </div>
    <input ref={fileRef} hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" multiple={form.targetType==='post'} onChange={onFiles}/>
    {(form.mediaUrl||form.mediaUrls.length>0)&&<div className="draft-media-preview"><div className="draft-preview-head"><b>Attached media</b><button type="button" onClick={()=>patch({mediaType:'text',mediaUrl:null,mediaUrls:[]})}><X size={14}/> Remove media</button></div><div className="draft-preview-grid">{(form.mediaUrls.length?form.mediaUrls:[form.mediaUrl!]).map((url,i)=><div className="draft-preview-tile" key={url}><DraftMediaTile url={url} video={form.mediaType==='video'} controls alt={'Draft media '+(i+1)}/></div>)}</div><button type="button" className="draft-replace" onClick={()=>fileRef.current?.click()}><ImagePlus size={15}/> Replace media</button></div>}
    {form.targetType==='story'&&<label className="draft-select-label">Story audience<select value={form.audience} onChange={e=>patch({audience:e.target.value as EditorState['audience']})}><option value="followers">Followers</option><option value="close_friends">Close friends</option></select></label>}
    <div className="draft-schedule-panel"><div><CalendarClock size={18}/><span><b>Publish automatically</b><small>Time zone: {Intl.DateTimeFormat().resolvedOptions().timeZone}</small></span></div><input aria-label="Schedule publishing date and time" type="datetime-local" min={localDate(new Date(Date.now()+60000).toISOString())} value={form.scheduledAt} onChange={e=>patch({scheduledAt:e.target.value})}/></div>
    <button type="button" className="draft-save draft-publish-now" disabled={busy||uploading} onClick={e=>void save(e,true)}><Send size={16}/> Publish now</button>
    <div className="draft-form-footer"><small>{form.caption.length}/5000 · {form.targetType==='story'?'Stories expire 24 hours after publishing':'Posts stay on your profile'}</small><div><button type="button" className="draft-cancel" onClick={()=>reset()}>Clear</button><button type="submit" className="draft-save" disabled={busy||uploading||(!form.caption.trim()&&!form.mediaUrl&&!form.mediaUrls.length)}>{busy?<LoaderCircle className="draft-spin" size={16}/>:form.scheduledAt?<CalendarClock size={16}/>:<Save size={16}/>} {busy?'Saving…':form.scheduledAt?'Schedule':'Save draft'}</button></div></div>
   </form>
   <aside className="drafts-side-info"><div className="draft-side-card"><span className="draft-side-icon"><Clock3 size={20}/></span><h3>Plan your publishing</h3><p>Schedules use your device time zone and are stored in UTC. The always-on backend checks due content every second; publishing can be delayed by network or service outages.</p></div><div className="draft-side-card"><span className="draft-side-icon"><ImagePlus size={20}/></span><h3>Keep media with your ideas</h3><p>Uploaded photos and videos stay attached when you return to edit your draft.</p></div><div className="draft-side-card"><span className="draft-side-icon"><Send size={20}/></span><h3>One studio, two formats</h3><p>Prepare a full post or a 24-hour story from the same editor.</p></div></aside>
  </div>
  {error&&<p className="drafts-error" role="alert">{error}</p>}{notice&&<p className="drafts-notice" role="status">{notice}</p>}
  <GoogleDriveGate enabled={driveGate} onCancel={()=>setDriveGate(false)} />
  <div className="drafts-list-heading"><div><span>YOUR LIBRARY</span><h2>Saved content <small>{items.length}</small></h2></div><button onClick={()=>void load()}><RefreshCw size={15}/> Refresh</button></div>
  <div className="drafts-list">{items.map(item=><article className="draft-item" key={item.id}><div className="draft-item-media">{mediaList(item).length>0?(<DraftMediaTile url={mediaList(item)[0]!} video={item.media_type==='video'} muted alt="Draft preview"/>):<span><FileText size={25}/></span>}</div><div className="draft-item-content"><div className="draft-item-meta"><span className={'draft-status '+item.status}>{statusLabel(item)}</span><span className="draft-kind">{item.target_type==='story'?'STORY':'POST'} · {item.media_type.toUpperCase()}</span></div><p><RichText text={item.caption||'Media draft'}/></p>{item.last_error&&<small className="draft-error-detail">{item.last_error}</small>}{item.status==='published'&&item.published_post_id&&<a href={href('p',item.published_post_id)}>View published post <ExternalLink size={13}/></a>}</div>{item.status!=='published'&&item.status!=='publishing'&&<div className="draft-item-actions"><button aria-label="Publish draft now" disabled={busy} onClick={()=>void publish(item.id)}><Send size={16}/></button><button aria-label="Edit draft" disabled={busy} onClick={()=>beginEdit(item)}><Edit2 size={16}/></button><button aria-label="Delete draft" disabled={busy} onClick={()=>void remove(item.id)}><Trash2 size={17}/></button></div>}</article>)}</div>
  {items.length===0&&!error&&<Empty title="Your creative space is ready" text="Save your first post or story here. You can attach images, videos and schedule publishing."/>}
 </section>
}
