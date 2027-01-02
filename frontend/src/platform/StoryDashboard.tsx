import { useCallback, useEffect, useState } from 'react'
import { Eye, Heart, MessageCircle, RefreshCw, Clock3 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import './story-dashboard.css'

type Viewer = { viewer_id: string; viewed_at: string }
type CommentRow = { id?: string; user_id: string; body: string; created_at: string }
type StoryRow = {
  id: string; created_at: string; expires_at: string; media_type: string; caption: string;
  views: number; likes: number; commentCount: number; viewers: Viewer[]; comments: CommentRow[];
  archived: boolean;
}
type ArchiveRow = {
  story_id: string; created_at: string; expired_at: string; media_type: string; caption: string;
  view_count: number; like_count: number; comment_count: number;
  viewers: Viewer[]; comments: CommentRow[];
}
type Person = { id: string; username: string; avatar_url?: string | null }

const countQuery = async (table: string, id: string, storyId: string) => {
  const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true }).eq('story_id', storyId)
  return error ? 0 : count ?? 0
}
const when = (value: string) => new Date(value).toLocaleString()

export function StoryDashboard() {
  const [rows, setRows] = useState<StoryRow[]>([])
  const [people, setPeople] = useState<Record<string, Person>>({})
  const [expanded, setExpanded] = useState('')
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    const { data: auth } = await supabase.auth.getUser()
    const uid = auth.user?.id
    if (!uid) { setRows([]); setLoading(false); return }
    const [activeResult, archiveResult] = await Promise.all([
      supabase.from('stories').select('id,created_at,expires_at,media_type,caption').eq('user_id', uid).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }),
      supabase.from('story_insights_archive').select('story_id,created_at,expired_at,media_type,caption,view_count,like_count,comment_count,viewers,comments').eq('owner_id', uid).order('created_at', { ascending: false }).limit(100),
    ])
    if (archiveResult.error) { setFailed(true); setLoading(false); return }
    const active = await Promise.all((activeResult.data ?? []).map(async (s) => {
      const [views, likes, comments, viewerRows, commentRows] = await Promise.all([
        countQuery('story_views', 'story_id', s.id),
        countQuery('story_likes', 'story_id', s.id),
        countQuery('story_comments', 'story_id', s.id),
        supabase.from('story_views').select('viewer_id,viewed_at').eq('story_id', s.id).order('viewed_at', { ascending: false }),
        supabase.from('story_comments').select('id,user_id,body,created_at').eq('story_id', s.id).order('created_at', { ascending: false }),
      ])
      return { id:s.id,created_at:s.created_at,expires_at:s.expires_at,media_type:s.media_type,caption:s.caption||'',views,likes,commentCount:comments,viewers:(viewerRows.data??[]) as Viewer[],comments:(commentRows.data??[]) as CommentRow[],archived:false } as StoryRow
    }))
    const archived = ((archiveResult.data ?? []) as unknown as ArchiveRow[]).map((s) => ({
      id:s.story_id,created_at:s.created_at,expires_at:s.expired_at,media_type:s.media_type,caption:s.caption||'',
      views:s.view_count,likes:s.like_count,commentCount:s.comment_count,viewers:s.viewers??[],comments:s.comments??[],archived:true,
    }))
    const all = [...active,...archived].sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime())
    setRows(all)
    const ids = [...new Set(all.flatMap(s=>[...s.viewers.map(v=>v.viewer_id),...s.comments.map(c=>c.user_id)]))]
    if (ids.length) {
      const { data } = await supabase.from('profiles').select('id,username,avatar_url').in('id',ids)
      setPeople(Object.fromEntries((data??[]).map((p)=>[p.id,p as Person])))
    } else setPeople({})
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
    const channel = supabase.channel('my-story-dashboard').on('postgres_changes',{event:'*',schema:'public',table:'stories'},()=>void load())
      .on('postgres_changes',{event:'*',schema:'public',table:'story_views'},()=>void load())
      .on('postgres_changes',{event:'*',schema:'public',table:'story_likes'},()=>void load())
      .on('postgres_changes',{event:'*',schema:'public',table:'story_comments'},()=>void load()).subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [load])

  return <section className="story-dashboard">
    <header className="sd-heading"><div><span>YOUR STORIES</span><h2>Story dashboard</h2><p>See who watched, liked and commented. Expired stories stay in your private archive.</p></div><button onClick={()=>void load()} aria-label="Refresh story dashboard"><RefreshCw size={16}/></button></header>
    {loading ? <p className="sd-muted">Loading your story activity…</p> : failed ? <p className="sd-muted">Story archive is not available yet. Apply the latest Supabase migration, then refresh.</p> : !rows.length ? <p className="sd-muted">You have not shared a story yet.</p> :
      <div className="sd-list">{rows.map(s=><article className="sd-item" key={s.id}>
        <button className="sd-row" onClick={()=>setExpanded(expanded===s.id?'':s.id)} aria-expanded={expanded===s.id}>
          <span className="sd-story-icon">{s.archived?<Clock3 size={18}/>:<Eye size={18}/>}</span>
          <span className="sd-copy"><b>{s.caption||`${s.media_type} story`}</b><small>{when(s.created_at)} · {s.archived?'Expired · archived':'Active story'}</small></span>
          <span className="sd-stat"><Eye size={14}/>{s.views}</span><span className="sd-stat"><Heart size={14}/>{s.likes}</span><span className="sd-stat"><MessageCircle size={14}/>{s.commentCount}</span>
        </button>
        {expanded===s.id&&<div className="sd-detail">
          <section><h3>Viewers ({s.views})</h3>{s.viewers.length?s.viewers.map(v=><p key={v.viewer_id+'-'+v.viewed_at}>@{people[v.viewer_id]?.username??v.viewer_id.slice(0,8)} <small>{when(v.viewed_at)}</small></p>):<p className="sd-muted">No views recorded.</p>}</section>
          <section><h3>Comments ({s.commentCount})</h3>{s.comments.length?s.comments.map((c,i)=><p key={c.id??i}><b>@{people[c.user_id]?.username??c.user_id.slice(0,8)}</b> {c.body}<small>{when(c.created_at)}</small></p>):<p className="sd-muted">No comments.</p>}</section>
        </div>}
      </article>)}</div>}
  </section>
}
