import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Compass, Users, CalendarDays, Image as ImageIcon, Plus, Search, Lock, Globe2, Check, Clock3, MapPin, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { avatarOf, nameOf, timeAgo, type Profile } from './data'
import { href } from './route'
import { Empty } from './ui'
import { VerifiedName } from './VerifiedBadge'
import './explore.css'

type Tab = 'posts' | 'people' | 'communities' | 'events'
type Community = { id:string; creator_id:string; name:string; slug:string; description:string; privacy:'public'|'private'; member_count:number; creator:Pick<Profile,'username'|'full_name'|'avatar_url'> }
type EventItem = { id:string; title:string; description:string; starts_at:string; ends_at:string|null; location:string; visibility:string; created_by:string; creator:Pick<Profile,'username'|'full_name'|'avatar_url'> }
type Person = Pick<Profile,'id'|'username'|'full_name'|'avatar_url'|'biography'>
type JoinRequest = { id:string; user_id:string; joined_at:string; user:Pick<Profile,'username'|'full_name'|'avatar_url'> }
type PostItem = { id:string; caption:string; media_type:string; media_url:string|null; created_at:string; profiles:Pick<Profile,'username'|'full_name'|'avatar_url'> }

export function ExplorePage({ me }: { me:string }) {
  const [tab,setTab]=useState<Tab>('posts')
  const [query,setQuery]=useState('')
  const [posts,setPosts]=useState<PostItem[]>([])
  const [people,setPeople]=useState<Person[]>([])
  const [communities,setCommunities]=useState<Community[]>([])
  const [events,setEvents]=useState<EventItem[]>([])
  const [joined,setJoined]=useState<Record<string,string>>({})
  const [rsvps,setRsvps]=useState<Record<string,string>>({})
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [showCommunity,setShowCommunity]=useState(false)
  const [showEvent,setShowEvent]=useState(false)
  const [manageRequests,setManageRequests]=useState<Community|null>(null)
  const [pendingRequests,setPendingRequests]=useState<JoinRequest[]>([])
  const [loadingRequests,setLoadingRequests]=useState(false)
  const [communityForm,setCommunityForm]=useState({name:'',description:'',privacy:'public' as 'public'|'private'})
  const [eventForm,setEventForm]=useState({title:'',description:'',starts_at:'',location:''})

  const load=useCallback(async()=>{
    setError('')
    const [p,peopleResult,c,m,e,r]=await Promise.all([
      supabase.from('posts').select('id,caption,media_type,media_url,created_at,profiles!posts_user_id_fkey(username,full_name,avatar_url)').order('created_at',{ascending:false}).limit(18),
      supabase.from('profiles').select('id,username,full_name,avatar_url,biography').neq('id',me).order('created_at',{ascending:false}).limit(30),
      supabase.from('communities').select('id,name,slug,description,privacy,member_count,creator:profiles!communities_creator_id_fkey(username,full_name,avatar_url)').order('member_count',{ascending:false}).limit(30),
      supabase.from('community_members').select('community_id,status').eq('user_id',me),
      supabase.from('platform_events').select('id,title,description,starts_at,ends_at,location,visibility,created_by,creator:profiles!platform_events_created_by_fkey(username,full_name,avatar_url)').eq('status','published').gte('starts_at',new Date().toISOString()).order('starts_at').limit(30),
      supabase.from('event_rsvps').select('event_id,response').eq('user_id',me)
    ])
    if(p.error||peopleResult.error||c.error||m.error||e.error||r.error){setError('Some Explore content could not be loaded. Check your database migrations and try again.');return}
    setPosts((p.data??[]) as unknown as PostItem[])
    setPeople((peopleResult.data??[]) as Person[])
    setCommunities((c.data??[]) as unknown as Community[])
    setJoined(Object.fromEntries((m.data??[]).map(x=>[x.community_id,x.status])))
    setEvents((e.data??[]) as unknown as EventItem[])
    setRsvps(Object.fromEntries((r.data??[]).map(x=>[x.event_id,x.response])))
  },[me])

  useEffect(()=>{void load();const channel=supabase.channel('explore-live-'+me)
    .on('postgres_changes',{event:'*',schema:'public',table:'communities'},()=>void load())
    .on('postgres_changes',{event:'*',schema:'public',table:'community_members',filter:'user_id=eq.'+me},()=>void load())
    .on('postgres_changes',{event:'*',schema:'public',table:'platform_events'},()=>void load())
    .on('postgres_changes',{event:'*',schema:'public',table:'event_rsvps',filter:'user_id=eq.'+me},()=>void load())
    .subscribe();return()=>{void supabase.removeChannel(channel)}},[load,me])

  const createCommunity=async(e:FormEvent)=>{
    e.preventDefault();if(busy)return
    const name=communityForm.name.trim()
    const slug=name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+Math.random().toString(36).slice(2,6)
    setBusy('community');setError('')
    const {error}=await supabase.from('communities').insert({creator_id:me,name,slug,description:communityForm.description.trim(),privacy:communityForm.privacy})
    setBusy('')
    if(error){setError(error.code==='23505'?'That community name is already in use.':'Could not create the community. Please check the details and try again.');return}
    setShowCommunity(false);setCommunityForm({name:'',description:'',privacy:'public'});await load()
  }
  const join=async(c:Community)=>{
    if(busy)return;setBusy(c.id)
    const status=c.privacy==='public'?'active':'pending'
    const {error}=await supabase.from('community_members').upsert(
      {community_id:c.id,user_id:me,role:'member',status},
      {onConflict:'community_id,user_id',ignoreDuplicates:true},
    )
    setBusy('')
    if(error){setError('Could not update your membership. Please try again.');return}
    await load()
  }
  const leave=async(c:Community)=>{
    if(busy)return;setBusy(c.id)
    const {error}=await supabase.from('community_members').delete().eq('community_id',c.id).eq('user_id',me)
    setBusy('')
    if(error){setError('Could not leave this community.');return}
    setJoined(old=>{const next={...old};delete next[c.id];return next});await load()
  }
  const openRequests=async(community:Community)=>{
    setManageRequests(community);setPendingRequests([]);setLoadingRequests(true)
    const {data,error}=await supabase.from('community_members').select('id,user_id,joined_at,user:profiles!community_members_user_id_fkey(username,full_name,avatar_url)').eq('community_id',community.id).eq('status','pending').order('joined_at')
    setLoadingRequests(false)
    if(error){setError('Could not load join requests.');return}
    setPendingRequests((data??[]) as unknown as JoinRequest[])
  }
  const reviewRequest=async(request:JoinRequest,approve:boolean)=>{
    if(!manageRequests||busy)return
    setBusy(request.id)
    const result=approve
      ? await supabase.from('community_members').update({status:'active'}).eq('id',request.id).eq('community_id',manageRequests.id).eq('status','pending')
      : await supabase.from('community_members').delete().eq('id',request.id).eq('community_id',manageRequests.id).eq('status','pending')
    setBusy('')
    if(result.error){setError('Could not update this join request.');return}
    setPendingRequests(old=>old.filter(item=>item.id!==request.id))
    await load()
  }

  const createEvent=async(e:FormEvent)=>{
    e.preventDefault();if(busy)return
    const start=new Date(eventForm.starts_at)
    if(!Number.isFinite(start.getTime())||start.getTime()<=Date.now()){setError('Choose a future date and time.');return}
    setBusy('event');setError('')
    const {error}=await supabase.from('platform_events').insert({created_by:me,title:eventForm.title.trim(),description:eventForm.description.trim(),starts_at:start.toISOString(),location:eventForm.location.trim(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'})
    setBusy('')
    if(error){setError('Could not publish the event. Please try again.');return}
    setShowEvent(false);setEventForm({title:'',description:'',starts_at:'',location:''});await load()
  }
  const respond=async(ev:EventItem)=>{
    if(busy)return;setBusy(ev.id)
    const existing=rsvps[ev.id]
    const result=existing
      ? await supabase.from('event_rsvps').delete().eq('event_id',ev.id).eq('user_id',me)
      : await supabase.from('event_rsvps').insert({event_id:ev.id,user_id:me,response:'going'})
    setBusy('')
    if(result.error){setError('Could not update your event response.');return}
    setRsvps(old=>{const next={...old};if(existing)delete next[ev.id];else next[ev.id]='going';return next});await load()
  }

  const q=query.trim().toLowerCase()
  const filteredPosts=posts.filter(x=>(x.caption||'').toLowerCase().includes(q)||(x.profiles?.username||'').toLowerCase().includes(q))
  const filteredPeople=people.filter(x=>(x.username+' '+x.full_name+' '+(x.biography||'')).toLowerCase().includes(q))
  const filteredCommunities=communities.filter(x=>(x.name+' '+x.description).toLowerCase().includes(q))
  const filteredEvents=events.filter(x=>(x.title+' '+x.description+' '+x.location).toLowerCase().includes(q))
  const tabs:[Tab,string,typeof Compass,number][]=[['posts','Posts',ImageIcon,posts.length],['people','People',Users,people.length],['communities','Communities',Globe2,communities.length],['events','Events',CalendarDays,events.length]]

  return <section className="page explore-page">
    <header className="explore-heading"><div><span className="explore-kicker">KIKICHAT COMMUNITY</span><h1><Compass size={27}/> Explore</h1><p>Find people, conversations, communities and things happening around you.</p></div></header>
    <div className="explore-search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search people, posts, communities and events"/></div>
    <nav className="explore-tabs" aria-label="Explore categories">{tabs.map(([key,label,Icon,count])=><button key={key} className={tab===key?'active':''} onClick={()=>setTab(key)}><Icon size={17}/>{label}<small>{count}</small></button>)}</nav>
    {error&&<p className="explore-error" role="alert">{error}</p>}
    {tab==='posts'&&<div className="explore-post-grid">{filteredPosts.map(post=><a className="explore-post" href={href('p',post.id)} key={post.id}>{post.media_url&&post.media_type==='image'?<img src={post.media_url} alt=""/>:post.media_url&&post.media_type==='video'?<video src={post.media_url} muted playsInline preload="metadata"/>:<span className="explore-post-placeholder"><ImageIcon size={24}/></span>}<div><strong>{post.caption||'Shared a post'}</strong><small>@{post.profiles?.username} · {timeAgo(post.created_at)}</small></div></a>)}</div>}
    {tab==='people'&&<div className="explore-people">{filteredPeople.map(person=><article className="explore-person" key={person.id}><img src={avatarOf(person)} alt=""/><div><strong><VerifiedName userId={person.id}>{nameOf(person)}</VerifiedName></strong><small>@{person.username}</small><p>{person.biography||'KikiChat member'}</p></div><a href={href('u',person.username)}>View profile</a></article>)}</div>}
    {tab==='communities'&&<><div className="explore-section-head"><div><h2>Find your community</h2><p>Join a public space or request access to a private one.</p></div><button className="explore-primary" onClick={()=>setShowCommunity(true)}><Plus size={16}/> Create community</button></div><div className="explore-community-grid">{filteredCommunities.map(c=><article className="explore-community" key={c.id}><div className="explore-community-mark"><Users size={22}/></div><div className="explore-community-copy"><h3>{c.name}</h3><p>{c.description||'A place for people with shared interests.'}</p><small>{c.privacy==='private'?<Lock size={12}/>:<Globe2 size={12}/>} {c.privacy} · {c.member_count.toLocaleString()} members · by @{c.creator?.username}</small></div>{c.creator_id===me?<button className="explore-secondary" onClick={()=>void openRequests(c)}>Manage requests</button>:joined[c.id]==='active'?<button className="explore-secondary" disabled={busy===c.id} onClick={()=>void leave(c)}>Joined</button>:joined[c.id]==='pending'?<button className="explore-secondary" disabled>Requested</button>:<button className="explore-primary" disabled={busy===c.id} onClick={()=>void join(c)}>{busy===c.id?'Please wait':c.privacy==='private'?'Request to join':'Join'}</button>}</article>)}</div></>}
    {tab==='events'&&<><div className="explore-section-head"><div><h2>Upcoming events</h2><p>Meet, learn and take part in community events.</p></div><button className="explore-primary" onClick={()=>setShowEvent(true)}><Plus size={16}/> Create event</button></div><div className="explore-event-list">{filteredEvents.map(ev=><article className="explore-event" key={ev.id}><div className="explore-event-date"><strong>{new Date(ev.starts_at).toLocaleDateString(undefined,{day:'2-digit'})}</strong><span>{new Date(ev.starts_at).toLocaleDateString(undefined,{month:'short'})}</span></div><div className="explore-event-info"><h3>{ev.title}</h3><p>{ev.description||'Community event'}</p><small><Clock3 size={13}/> {new Date(ev.starts_at).toLocaleString()} {ev.location&&<>· <MapPin size={13}/> {ev.location}</>}</small><small>Upcoming event · by @{ev.creator?.username}</small></div><button className={rsvps[ev.id]?'explore-secondary':'explore-primary'} disabled={busy===ev.id} onClick={()=>void respond(ev)}>{rsvps[ev.id]?<><Check size={15}/> Going</>:'I’m going'}</button></article>)}</div></>}
    {((tab==='posts'&&!filteredPosts.length)||(tab==='people'&&!filteredPeople.length)||(tab==='communities'&&!filteredCommunities.length)||(tab==='events'&&!filteredEvents.length))&&<Empty title="Nothing here yet" text="Try another search or check back as the community grows."/>}
    {showCommunity&&<div className="explore-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setShowCommunity(false)}}><form className="explore-modal" onSubmit={createCommunity}><button type="button" className="explore-close" onClick={()=>setShowCommunity(false)}><X size={18}/></button><h2>Create a community</h2><label>Community name<input required minLength={3} maxLength={70} value={communityForm.name} onChange={e=>setCommunityForm({...communityForm,name:e.target.value})}/></label><label>Description<textarea maxLength={1200} value={communityForm.description} onChange={e=>setCommunityForm({...communityForm,description:e.target.value})}/></label><label>Privacy<select value={communityForm.privacy} onChange={e=>setCommunityForm({...communityForm,privacy:e.target.value as 'public'|'private'})}><option value="public">Public — anyone can join</option><option value="private">Private — request approval</option></select></label><button className="explore-primary" disabled={busy==='community'}>{busy==='community'?'Creating…':'Create community'}</button></form></div>}
    {manageRequests&&<div className="explore-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setManageRequests(null)}}><section className="explore-modal explore-requests-modal"><button type="button" className="explore-close" onClick={()=>setManageRequests(null)}><X size={18}/></button><h2>Join requests</h2><p className="explore-modal-subtitle">{manageRequests.name}</p>{loadingRequests?<p className="explore-modal-subtitle">Loading requests…</p>:pendingRequests.length===0?<p className="explore-modal-subtitle">There are no pending requests.</p>:pendingRequests.map(request=><div className="explore-request-row" key={request.id}><div><strong>{request.user?.full_name||request.user?.username}</strong><small>@{request.user?.username} · {new Date(request.joined_at).toLocaleDateString()}</small></div><button className="explore-primary" disabled={busy===request.id} onClick={()=>void reviewRequest(request,true)}><Check size={14}/> Approve</button><button className="explore-secondary" disabled={busy===request.id} onClick={()=>void reviewRequest(request,false)}>Decline</button></div>)}</section></div>}
    {showEvent&&<div className="explore-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setShowEvent(false)}}><form className="explore-modal" onSubmit={createEvent}><button type="button" className="explore-close" onClick={()=>setShowEvent(false)}><X size={18}/></button><h2>Create an event</h2><label>Event title<input required minLength={3} maxLength={120} value={eventForm.title} onChange={e=>setEventForm({...eventForm,title:e.target.value})}/></label><label>Description<textarea maxLength={4000} value={eventForm.description} onChange={e=>setEventForm({...eventForm,description:e.target.value})}/></label><label>Date and time<input required type="datetime-local" value={eventForm.starts_at} onChange={e=>setEventForm({...eventForm,starts_at:e.target.value})}/></label><label>Location or meeting link<input maxLength={240} value={eventForm.location} onChange={e=>setEventForm({...eventForm,location:e.target.value})}/></label><button className="explore-primary" disabled={busy==='event'}>{busy==='event'?'Publishing…':'Publish event'}</button></form></div>}
  </section>
}
