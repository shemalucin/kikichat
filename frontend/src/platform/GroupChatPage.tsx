import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Crown, Gift, ImagePlus, Info, MessageCircle, Plus, Search, Send, Smile, Sparkles, Users, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { API_URL } from '../config'
import { backupUploadedMedia } from '../lib/googleDriveBackup'
import { nameOf, searchPeople, type Profile } from './data'
import { useToast } from '../components/toast-context'
import './group-chat.css'

type Group = { id:string; name:string; description:string; avatar_url:string|null; owner_id:string; created_at:string }
type Member = { group_id:string; user_id:string; role:string; profiles:Profile }
type Message = { id:string; group_id:string; sender_id:string; content:string; message_type:string; media_path:string|null; gift_key:string|null; created_at:string; profiles:Profile }
type GiftItem = { gift_key:string; title:string; emoji:string; animation:string }
type Reaction = {message_id:string;user_id:string;emoji:string}
const EMOJIS = ['😀','😂','🥹','😍','🥰','😘','😎','🤩','😭','🤣','😅','🙌','👏','🙏','🔥','❤️','💖','💯','✨','🎉','💀','🤝','👍','👀','🥳','😇','🤗','💪','🌹','🫶']
const GIFS = [
 {label:'Celebrate',url:'https://media.giphy.com/media/g9582DNuQppxC/giphy.gif'},
 {label:'Love',url:'https://media.giphy.com/media/26BRv0ThflsHCqDrG/giphy.gif'},
 {label:'Laugh',url:'https://media.giphy.com/media/10JhviFuU2gWD6/giphy.gif'},
 {label:'Wow',url:'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif'},
 {label:'Clap',url:'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif'},
 {label:'Dance',url:'https://media.giphy.com/media/3o6Zt6D9w8g3G8g4qA/giphy.gif'}
]
const GROUP_AVATARS=[
 {label:'Sunrise',src:'/group-avatars/human-sunrise.svg'},{label:'Ocean',src:'/group-avatars/human-ocean.svg'},
 {label:'Lilac',src:'/group-avatars/human-lilac.svg'},{label:'Forest',src:'/group-avatars/human-forest.svg'},
 {label:'Coral',src:'/group-avatars/human-coral.svg'},{label:'Night',src:'/group-avatars/human-night.svg'}
]
const isGroupImage=(value?:string|null)=>!!value&&(value.startsWith('http')||value.startsWith('/group-avatars/'))
const groupPersonAvatar=(person?:Profile|null)=>person?.avatar_url||GROUP_AVATARS[(person?.username?.charCodeAt(0)??0)%GROUP_AVATARS.length].src

const gifts:GiftItem[] = [
 {gift_key:'rose',title:'Rose',emoji:'🌹',animation:'float'},{gift_key:'heart',title:'Love',emoji:'💖',animation:'pulse'},
 {gift_key:'trophy',title:'Trophy',emoji:'🏆',animation:'sparkle'},{gift_key:'crown',title:'Crown',emoji:'👑',animation:'shine'},
 {gift_key:'diamond',title:'Diamond',emoji:'💎',animation:'sparkle'},{gift_key:'fire',title:'Fire',emoji:'🔥',animation:'flame'},
 {gift_key:'bear',title:'Teddy Bear',emoji:'🧸',animation:'bounce'},{gift_key:'cake',title:'Cake',emoji:'🎂',animation:'confetti'},
 {gift_key:'rocket',title:'Rocket',emoji:'🚀',animation:'launch'},{gift_key:'star',title:'Super Star',emoji:'🌟',animation:'shine'}
]

export function GroupChatPage({me}:{me:string}) {
 const toast=useToast()
 const [groups,setGroups]=useState<Group[]>([])
 const [selected,setSelected]=useState('')
 const [members,setMembers]=useState<Member[]>([])
 const [messages,setMessages]=useState<Message[]>([])
 const [reactions,setReactions]=useState<Reaction[]>([])
 const [giftItems,setGiftItems]=useState<GiftItem[]>(gifts)
 const [signed,setSigned]=useState<Record<string,string>>({})
 const [composer,setComposer]=useState('')
 const [filter,setFilter]=useState('')
 const [loading,setLoading]=useState(true)
 const [creating,setCreating]=useState(false)
 const [inviteOnly,setInviteOnly]=useState(false)
 const [groupName,setGroupName]=useState('')
 const [groupDescription,setGroupDescription]=useState('')
 const [inviteQuery,setInviteQuery]=useState('')
 const [people,setPeople]=useState<Profile[]>([])
 const [invited,setInvited]=useState<Profile[]>([])
 const [panel,setPanel]=useState<'none'|'emoji'|'gif'|'gift'|'members'>('none')
 const [busy,setBusy]=useState(false)
 const [mobileThread,setMobileThread]=useState(false)
 const [groupAvatar,setGroupAvatar]=useState(GROUP_AVATARS[0].src)
 const fileRef=useRef<HTMLInputElement>(null)
 const tail=useRef<HTMLDivElement>(null)
 const group=groups.find(g=>g.id===selected)
 const loadGroups=useCallback(async()=>{
  const {data,error}=await supabase.from('chat_group_members').select('group:chat_groups(*)').eq('user_id',me).order('joined_at',{ascending:false})
  if(error){toast('error','Could not load groups.');setLoading(false);return}
  const rows=(data??[]).map((row:any)=>row.group).filter(Boolean) as Group[]
  setGroups(rows);setLoading(false)
  if(!selected&&rows[0])setSelected(rows[0].id)
 },[me,selected,toast])
 const loadThread=useCallback(async(id:string)=>{
  if(!id)return
  const [m,ms,rs]=await Promise.all([
   supabase.from('chat_group_members').select('group_id,user_id,role').eq('group_id',id).order('joined_at'),
   supabase.from('chat_group_messages').select('*').eq('group_id',id).is('deleted_at',null).order('created_at',{ascending:true}).limit(120),
   supabase.from('chat_group_message_reactions').select('message_id,user_id,emoji').eq('group_id',id)
  ])
  if(m.error||ms.error||rs.error){toast('error','Could not load this group conversation.');return}
  const memberRows=(m.data??[]) as {group_id:string;user_id:string;role:string}[]
  const rows=(ms.data??[]) as unknown as Message[]
  const userIds=[...new Set([...memberRows.map(x=>x.user_id),...rows.map(x=>x.sender_id)])]
  const {data:people}=userIds.length?await supabase.from('profiles').select('*').in('id',userIds):{data:[]}
  const byId=Object.fromEntries((people??[]).map(p=>[p.id,p]))
  setMembers(memberRows.map(x=>({...x,profiles:byId[x.user_id]})) as Member[])
  const withProfiles=rows.map(x=>({...x,profiles:byId[x.sender_id]}))
  setMessages(withProfiles)
  setReactions((rs.data??[]) as Reaction[])
  const paths=withProfiles.filter(x=>x.media_path).map(x=>x.media_path!)
  if(paths.length){
   const urls=await Promise.all(paths.map(async path=>({path,url:(await supabase.storage.from('group-chat-media').createSignedUrl(path,3600)).data?.signedUrl??''})))
   setSigned(Object.fromEntries(urls.filter(x=>x.url).map(x=>[x.path,x.url])))
  }else setSigned({})
 },[toast])
 useEffect(()=>{void loadGroups()},[loadGroups])
 useEffect(()=>{
  let live=true
  void supabase.from('chat_gift_catalog').select('gift_key,title,emoji,animation').eq('is_active',true).order('sort_order').then(({data})=>{if(live&&data?.length)setGiftItems(data as GiftItem[])})
  return()=>{live=false}
 },[])
 useEffect(()=>{
  if(!selected)return
  void loadThread(selected)
  const channel=supabase.channel('group-thread-'+selected)
   .on('postgres_changes',{event:'*',schema:'public',table:'chat_group_messages',filter:'group_id=eq.'+selected},()=>void loadThread(selected))
   .on('postgres_changes',{event:'*',schema:'public',table:'chat_group_members',filter:'group_id=eq.'+selected},()=>{void loadThread(selected);void loadGroups()})
   .on('postgres_changes',{event:'*',schema:'public',table:'chat_group_message_reactions',filter:'group_id=eq.'+selected},()=>void loadThread(selected))
   .subscribe()
  return()=>{void supabase.removeChannel(channel)}
 },[selected,loadThread,loadGroups])
 useEffect(()=>{tail.current?.scrollIntoView({behavior:'smooth',block:'end'})},[messages.length,selected])
 useEffect(()=>{
  let live=true
  if(inviteQuery.trim().length<2){setPeople([]);return}
  const timer=window.setTimeout(()=>{void searchPeople(inviteQuery,8).then(rows=>{if(live)setPeople(rows.filter(p=>p.id!==me&&!invited.some(x=>x.id===p.id)))}).catch(()=>{if(live)setPeople([])})},250)
  return()=>{live=false;window.clearTimeout(timer)}
 },[inviteQuery,me,invited])
 const createGroup=async()=>{
  if(groupName.trim().length<2)return toast('error','Group name must have at least 2 characters.')
  setBusy(true)
  try {
   const {data:{session}}=await supabase.auth.getSession()
   if(!session)throw new Error('Your session has ended. Please sign in again.')
   const response=await fetch(API_URL+'/api/groups',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({name:groupName.trim(),description:groupDescription.trim(),avatarUrl:groupAvatar,memberIds:invited.map(p=>p.id)})})
   const result=await response.json().catch(()=>null)
   if(!response.ok||!result?.groupId)throw new Error(result?.error?.message||'Could not create group. Please try again.')
   setCreating(false);setGroupName('');setGroupDescription('');setInvited([]);setInviteQuery('')
   await loadGroups();setSelected(result.groupId as string);setMobileThread(true);toast('success','Your group is ready!')
  } catch(error) {
   toast('error',error instanceof Error?error.message:'Could not create group.')
  } finally {setBusy(false)}
 }
 const send=async(type='text',value=composer,gift?:GiftItem)=>{
  if(!selected||busy||(!value.trim()&&type==='text'))return
  setBusy(true);setComposer('');setPanel('none')
  const {error}=await supabase.from('chat_group_messages').insert({group_id:selected,sender_id:me,content:type==='gift'?(gift?.title??'Sent a gift'):value.trim(),message_type:type,media_path:null,gift_key:gift?.gift_key??null})
  setBusy(false)
  if(error){setComposer(value);toast('error','Message could not be sent.')}
 }
 const toggleReaction=async(messageId:string,emoji='❤️')=>{
  const existing=reactions.find(r=>r.message_id===messageId&&r.user_id===me&&r.emoji===emoji)
  if(existing){setReactions(all=>all.filter(r=>!(r.message_id===messageId&&r.user_id===me&&r.emoji===emoji)));const {error}=await supabase.from('chat_group_message_reactions').delete().match({message_id:messageId,user_id:me,emoji});if(error)void loadThread(selected)}
  else{setReactions(all=>[...all,{message_id:messageId,user_id:me,emoji}]);const {error}=await supabase.from('chat_group_message_reactions').insert({message_id:messageId,group_id:selected,user_id:me,emoji});if(error)void loadThread(selected)}
 }
 const upload=async(file:File)=>{
  if(!selected)return
  if(file.size>25*1024*1024)return toast('error','Choose a file smaller than 25 MB.')
  const kind=file.type.startsWith('video/')?'video':file.type.startsWith('image/')?'image':'file'
  if(!['video','image'].includes(kind))return toast('error','Please choose an image or video.')
  setBusy(true)
  const path=selected+'/'+me+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^\w.-]/g,'_')
  const up=await supabase.storage.from('group-chat-media').upload(path,file,{contentType:file.type,upsert:false})
  if(up.error){setBusy(false);return toast('error','Upload failed.')}
  const {error}=await supabase.from('chat_group_messages').insert({group_id:selected,sender_id:me,content:file.name,message_type:kind,media_path:path})
  setBusy(false);if(error)toast('error','File uploaded but message could not be sent.')
  else void backupUploadedMedia([{bucket:'group-chat-media',path}]).then(result=>{if(result.failed)toast('error','The group message is safe in KikiChat Storage, but its Google Drive backup did not finish.')})
 }
 const addMembers=async()=>{
  if(!selected||!invited.length)return
  setBusy(true)
  const {error}=await supabase.from('chat_group_members').insert(invited.map(p=>({group_id:selected,user_id:p.id,role:'member'})))
  setBusy(false)
  if(error)return toast('error','Could not add members. Only group admins can invite people.')
  setInvited([]);setInviteQuery('');setInviteOnly(false);setCreating(false);setPanel('members');void loadThread(selected);toast('success','Members added.')
 }
 const leave=async()=>{
  if(!selected)return
  if(group?.owner_id===me)return toast('error','The group owner cannot leave until ownership is transferred.')
  const {error}=await supabase.from('chat_group_members').delete().eq('group_id',selected).eq('user_id',me)
  if(error)return toast('error','Could not leave this group.')
  setSelected('');setMobileThread(false);void loadGroups()
 }
 const filtered=groups.filter(g=>g.name.toLowerCase().includes(filter.toLowerCase()))
 const profileFor=(id:string)=>members.find(m=>m.user_id===id)?.profiles
 const giftByKey=(key:string)=>giftItems.find(g=>g.gift_key===key)
 return <div className={'group-chat-page '+(mobileThread?'mobile-thread':'')}>
  <aside className="gc-sidebar">
   <div className="gc-sidebar-head"><div><span className="gc-eyebrow">KIKICHAT COMMUNITY</span><h1>Group chats</h1></div><button className="gc-icon-btn gc-create" onClick={()=>setCreating(true)} aria-label="Create a group"><Plus/><span>New group</span></button></div>
   <label className="gc-search"><Search size={17}/><input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Find a group"/></label>
   <div className="gc-group-list">
    {loading?<p className="gc-muted">Loading your groups…</p>:filtered.length?filtered.map(g=><button key={g.id} className={'gc-group-row '+(selected===g.id?'active':'')} onClick={()=>{setSelected(g.id);setMobileThread(true);setPanel('none')}}>
     <span className="gc-group-avatar">{isGroupImage(g.avatar_url)?<img src={g.avatar_url!} alt="Group avatar"/>:g.avatar_url||'👥'}</span><span className="gc-group-copy"><strong>{g.name}</strong><small>{g.description||'Your community conversation'}</small></span><span className="gc-group-arrow">›</span>
    </button>):<div className="gc-empty-list"><Users size={30}/><strong>No groups yet</strong><span>Create a group and invite your people.</span><button onClick={()=>setCreating(true)}>Create your first group</button></div>}
   </div>
   <div className="gc-sidebar-foot"><Sparkles size={16}/> Private conversations. Real people. Your community.</div>
  </aside>
  <section className="gc-thread-panel">
   {group?<><header className="gc-thread-head">
    <button className="gc-back" onClick={()=>setMobileThread(false)} aria-label="Back to groups"><ArrowLeft/></button>
    <span className="gc-thread-avatar">{isGroupImage(group.avatar_url)?<img src={group.avatar_url!} alt="Group avatar"/>:group.avatar_url||'👥'}</span>
    <div className="gc-thread-title"><strong>{group.name}</strong><small>{members.length} members · {members.slice(0,3).map(m=>m.profiles?.username).filter(Boolean).join(', ')}</small></div>
    <button className="gc-icon-btn" onClick={()=>setPanel(panel==='members'?'none':'members')} aria-label="Group members"><Users/></button>
    <button className="gc-icon-btn" onClick={()=>setPanel(panel==='members'?'none':'members')} aria-label="Group information"><Info/></button>
   </header>
   <div className="gc-message-list">
    <div className="gc-welcome"><span className="gc-welcome-emoji">{isGroupImage(group.avatar_url)?<img src={group.avatar_url!} alt=""/>:group.avatar_url||'👥'}</span><h2>Welcome to {group.name}</h2><p>{group.description||'This is the beginning of your group conversation.'}</p><small>{members.length} members</small></div>
    {messages.map(m=>{
     const mine=m.sender_id===me,author=m.profiles??profileFor(m.sender_id),gift=m.gift_key?giftByKey(m.gift_key):undefined
     return <article key={m.id} className={'gc-message '+(mine?'mine':'')}>
      {!mine&&<img className="gc-message-avatar" src={groupPersonAvatar(author)} alt=""/>}
      <div className="gc-message-body">{!mine&&<strong className="gc-author">{nameOf(author)}</strong>}
       {m.message_type==='gift'?<div className={'gc-gift-animation '+(gift?.animation??'pop')}><span>{gift?.emoji??'🎁'}</span><b>{gift?.title??m.content}</b><small>sent a gift</small></div>
        :m.message_type==='gif'?<img className="gc-gif" src={m.content} alt="GIF" loading="lazy"/>
        :m.media_path?<div className="gc-media-msg">{m.message_type==='video'?<video src={signed[m.media_path]} controls playsInline/>:<img src={signed[m.media_path]} alt={m.content} loading="lazy"/>}</div>
        :<p className="gc-bubble">{m.content}</p>}
       <time>{new Date(m.created_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time><div className="gc-message-reactions"><button onClick={()=>void toggleReaction(m.id)} aria-label="React with heart">❤️ {reactions.filter(r=>r.message_id===m.id&&r.emoji==='❤️').length||''}</button></div>
      </div>
     </article>
    })}
    <div ref={tail}/>
   </div>
   {panel==='members'&&<div className="gc-members-panel"><div className="gc-panel-head"><strong>Group members · {members.length}</strong><button onClick={()=>setPanel('none')}><X size={18}/></button></div>
    {members.map(m=><div className="gc-member-row" key={m.user_id}><img src={groupPersonAvatar(m.profiles)} alt=""/><span><b>{nameOf(m.profiles)}</b><small>@{m.profiles?.username}</small></span>{m.role!=='member'&&<span className="gc-role"><Crown size={13}/>{m.role}</span>}</div>)}
    <button className="gc-add-member" onClick={()=>{setInvited([]);setInviteOnly(true);setPanel('none');setCreating(true)}}><Plus size={16}/> Invite people</button>
    {group.owner_id!==me&&<button className="gc-leave" onClick={()=>void leave()}>Leave group</button>}</div>}
   <div className="gc-composer-wrap">
    {panel==='emoji'&&<div className="gc-picker gc-emoji-picker">{EMOJIS.map(e=><button key={e} onClick={()=>setComposer(v=>v+e)}>{e}</button>)}</div>}
    {panel==='gif'&&<div className="gc-picker gc-gif-picker">{GIFS.map(g=><button key={g.label} onClick={()=>void send('gif',g.url)}><img src={g.url} alt=""/><span>{g.label}</span></button>)}</div>}
    {panel==='gift'&&<div className="gc-picker gc-gift-picker">{giftItems.map(g=><button key={g.gift_key} onClick={()=>void send('gift','',g)}><span>{g.emoji}</span><b>{g.title}</b></button>)}</div>}
    <div className="gc-composer-tools">
     <button onClick={()=>fileRef.current?.click()} aria-label="Attach media"><ImagePlus/></button><input ref={fileRef} hidden type="file" accept="image/*,video/mp4,video/webm" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.currentTarget.value=''}}/>
     <button className={panel==='emoji'?'selected':''} onClick={()=>setPanel(panel==='emoji'?'none':'emoji')} aria-label="Emoji"><Smile/></button>
     <button className={panel==='gif'?'selected':''} onClick={()=>setPanel(panel==='gif'?'none':'gif')} aria-label="GIFs"><span className="gc-gif-label">GIF</span></button>
     <button className={panel==='gift'?'selected':''} onClick={()=>setPanel(panel==='gift'?'none':'gift')} aria-label="Send a gift"><Gift/></button>
     <input value={composer} onChange={e=>setComposer(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send()}}} placeholder="Write something kind…" maxLength={10000}/>
     <button className="gc-send" disabled={!composer.trim()||busy} onClick={()=>void send()} aria-label="Send message"><Send size={19}/></button>
    </div><small className="gc-composer-hint">Enter to send · Shift + Enter for a new line</small>
   </div></>:<div className="gc-no-thread"><div className="gc-no-thread-icon"><MessageCircle size={34}/></div><h2>Your people, one conversation.</h2><p>Choose a group or create a new one to start sharing moments.</p><button onClick={()=>setCreating(true)}><Plus size={18}/> Create a group</button></div>}
  </section>
  {creating&&<div className="gc-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setCreating(false)}}><section className="gc-create-modal" role="dialog" aria-modal="true" aria-labelledby="gc-create-title">
   <div className="gc-modal-head"><div><span className="gc-eyebrow">BRING YOUR PEOPLE TOGETHER</span><h2 id="gc-create-title">{inviteOnly?'Invite people':'Create a group'}</h2></div><button onClick={()=>setCreating(false)} aria-label="Close"><X/></button></div>
   {!inviteOnly&&<><label className="gc-avatar-label">Choose a group avatar</label><div className="gc-avatar-options">{GROUP_AVATARS.map(a=><button type="button" className={groupAvatar===a.src?'chosen':''} key={a.src} onClick={()=>setGroupAvatar(a.src)} aria-label={a.label} title={a.label}><img src={a.src} alt={a.label}/><span>{a.label}</span></button>)}</div>
   <label className="gc-form-label">Group name<input value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="e.g. Weekend Crew" maxLength={60}/></label>
   <label className="gc-form-label">Description <small>Optional</small><textarea value={groupDescription} onChange={e=>setGroupDescription(e.target.value)} placeholder="What brings this group together?" maxLength={500}/></label>
   </>}<label className="gc-form-label">Invite members <small>Optional</small><div className="gc-invite-search"><Search size={16}/><input value={inviteQuery} onChange={e=>setInviteQuery(e.target.value)} placeholder="Search people by name or username"/></div></label>
   {people.length>0&&<div className="gc-people-results">{people.map(p=><button key={p.id} onClick={()=>{setInvited(v=>[...v,p]);setPeople([]);setInviteQuery('')}}><img src={groupPersonAvatar(p)} alt=""/><span><b>{nameOf(p)}</b><small>@{p.username}</small></span><Plus size={17}/></button>)}</div>}
   {invited.length>0&&<div className="gc-invited">{invited.map(p=><button key={p.id} onClick={()=>setInvited(v=>v.filter(x=>x.id!==p.id))}><img src={groupPersonAvatar(p)} alt=""/>{p.username}<X size={13}/></button>)}</div>}
   <button className="gc-create-submit" disabled={busy||(!inviteOnly&&groupName.trim().length<2)} onClick={()=>void (inviteOnly?addMembers():createGroup())}>{busy?'Please wait…':<><Users size={18}/> {inviteOnly?'Add members':'Create group'}{invited.length?' · '+invited.length+' selected':''}</>}</button>
  </section></div>}
 </div>
}
