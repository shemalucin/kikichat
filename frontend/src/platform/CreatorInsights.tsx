import { useCallback, useEffect, useState } from 'react'
import { BarChart3, Eye, Heart, MessageCircle, Share2, Bookmark, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Empty } from './ui'
import './creator-insights.css'

type Summary = {
  period_days:number; total_posts:number; views:number; story_views:number; reach:number; likes:number; comments:number; shares:number; saves:number; all_time_views:number; all_time_story_views:number; all_time_reach:number; all_time_likes:number; all_time_comments:number; all_time_shares:number; all_time_saves:number;
  daily_views:{day:string;views:number;reach:number}[];
  top_posts:{id:string;caption:string;media_type:string;views:number;likes:number;comments:number}[];
  top_stories:{id:string;caption:string;media_type:string;views:number}[];
}
type Growth = {current:Record<string,number>;previous:Record<string,number>}
type Detail = {post_id:string;caption:string;media_type:string;views:number;likes:number;comments:number;shares:number;saves:number;daily_views:{day:string;views:number}[]}
const fmt=(n:number)=>new Intl.NumberFormat().format(n||0)
const dateLabel=(v:string)=>new Date(v+'T00:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})
export function CreatorInsights() {
 const [days,setDays]=useState(30),[summary,setSummary]=useState<Summary|null>(null),[growth,setGrowth]=useState<Growth|null>(null),[detail,setDetail]=useState<Detail|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('')
 const load=useCallback(async(silent=false)=>{
  if(!silent)setLoading(true)
  setError('')
  const [summaryResult,growthResult]=await Promise.all([supabase.rpc('creator_insights_summary',{p_days:days}),supabase.rpc('creator_growth_summary',{p_days:days})])
  if(summaryResult.error){setError('Insights are temporarily unavailable. Please try again.');setLoading(false);return}
  setSummary(summaryResult.data as Summary);setGrowth(growthResult.error?null:growthResult.data as Growth);setLoading(false)
 },[days])
 useEffect(()=>{
  void load()
  let active=true, timer:ReturnType<typeof window.setTimeout>|undefined
  let channel:ReturnType<typeof supabase.channel>|undefined
  const refresh=()=>{if(timer)window.clearTimeout(timer);timer=window.setTimeout(()=>{if(active)void load(true)},350)}
  void supabase.auth.getUser().then(({data})=>{
   const uid=data.user?.id
   if(!active||!uid)return
   channel=supabase.channel('creator-insights-'+uid)
    .on('postgres_changes',{event:'*',schema:'public',table:'likes'},refresh)
    .on('postgres_changes',{event:'*',schema:'public',table:'comments'},refresh)
    .on('postgres_changes',{event:'*',schema:'public',table:'posts',filter:'user_id=eq.'+uid},refresh)
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'creator_view_events',filter:'creator_id=eq.'+uid},refresh)
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'creator_share_events',filter:'creator_id=eq.'+uid},refresh)
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'story_views'},refresh)
    .subscribe()
  })
  const fallback=window.setInterval(()=>{if(active)void load(true)},30000)
  return()=>{active=false;window.clearInterval(fallback);if(timer)window.clearTimeout(timer);if(channel)void supabase.removeChannel(channel)}
 },[load])

 const open=async(id:string)=>{
  setDetail(null)
  const {data,error}=await supabase.rpc('creator_item_insights',{p_post_id:id})
  if(error){setError('Could not load insights for this post.');return}
  setDetail(data as Detail)
 }
 const max=Math.max(1,...(summary?.daily_views||[]).map(d=>d.views))
 const growthFor=(key:string)=>{const now=growth?.current?.[key]||0,old=growth?.previous?.[key]||0;if(!growth)return '';if(old===0)return now>0?'New activity':'—';const pct=Math.round((now-old)/old*100);return (pct>0?'+':'')+pct+'% vs previous'}
 const metrics=[['Audience reach',summary?.reach||0,BarChart3,'reach'],['Story views',summary?.story_views||0,Eye,'story_views'],['Likes',summary?.likes||0,Heart,'likes'],['Comments',summary?.comments||0,MessageCircle,'comments'],['Shares',summary?.shares||0,Share2,'shares'],['Saves',summary?.saves||0,Bookmark,'saves']] as const
 return <section className="page creator-insights">
  <header className="ci-heading"><div><span className="ci-eyebrow">CREATOR STUDIO</span><h1>Creator insights</h1><p>Track real views on your photos, videos, Spotlight clips and Stories.</p></div><button className="ci-refresh" onClick={()=>void load()} aria-label="Refresh insights"><RefreshCw size={17}/></button></header>
  <nav className="ci-period" aria-label="Analytics period">{[7,30].map(v=><button key={v} className={days===v?'active':''} onClick={()=>setDays(v)}>{v} days</button>)}</nav>
  {error&&<p className="ci-error" role="status">{error}</p>}
  {loading?<div className="ci-skeleton"><i/><i/><i/><i/><i/><i/></div>:summary&&<>
   <section className="ci-view-hero">
    <div className="ci-view-primary"><span><Eye size={15}/> TOTAL VIEWS · LAST {days} DAYS</span><strong>{fmt(summary.views)}</strong><small>{fmt(summary.story_views)} views came from Stories</small></div>
    <div className="ci-view-secondary"><span>ALL-TIME VIEWS</span><strong>{fmt(summary.all_time_views)}</strong><small>Posts, videos and Stories</small></div>
   </section>
   <div className="ci-total"><span>Content published</span><strong>{fmt(summary.total_posts)}</strong></div>
   <section className="ci-section ci-lifetime"><div className="ci-section-head"><div><h2>All-time performance</h2><p>Totals from the actual likes, comments, shares, saves and view records on your content.</p></div></div><div className="ci-metrics">{[['Views',summary.all_time_views,Eye],['Story views',summary.all_time_story_views,Eye],['Unique audience',summary.all_time_reach,BarChart3],['Likes',summary.all_time_likes,Heart],['Comments',summary.all_time_comments,MessageCircle],['Shares',summary.all_time_shares,Share2],['Saves',summary.all_time_saves,Bookmark]].map(([label,value,Icon])=>{const I=Icon as typeof Eye;return <div className="ci-metric" key={String(label)}><span><I size={16}/>{String(label)}</span><strong>{fmt(Number(value)||0)}</strong></div>})}</div></section>
   <div className="ci-metrics">{metrics.map(([label,value,Icon,key])=><div className="ci-metric" key={label}><span><Icon size={16}/>{label}</span><div><strong>{fmt(value)}</strong><small className="ci-growth">{growthFor(key)}</small></div></div>)}</div>
   <section className="ci-section"><div className="ci-section-head"><div><h2>Views over time</h2><p>Post and video views plus Story views per day. Posts use a 30-minute viewer cooldown; each viewer counts once per Story.</p></div></div>
    {summary.daily_views.length?<div className="ci-chart" role="img" aria-label="Daily views chart">{summary.daily_views.map(d=><div className="ci-bar-col" key={d.day}><strong>{d.views}</strong><i style={{height:Math.max(4,d.views/max*100)+'%'}}/><small>{dateLabel(d.day)}</small></div>)}</div>:<p className="ci-empty">No view activity in this period yet.</p>}
   </section>
   <section className="ci-section"><div className="ci-section-head"><div><h2>Top performing content</h2><p>Ranked by views, likes and comments.</p></div></div>
    {summary.top_posts.length?<div className="ci-top-list">{summary.top_posts.map((p,i)=><button className="ci-top-row" key={p.id} onClick={()=>void open(p.id)}><span className="ci-rank">{i+1}</span><span className="ci-top-copy"><strong>{p.caption||'Untitled post'}</strong><small>{p.media_type} · {fmt(p.views)} views · {fmt(p.likes)} likes · {fmt(p.comments)} comments</small></span><span className="ci-arrow">›</span></button>)}</div>:<Empty title="No content insights yet" text="Publish a post, video or Spotlight clip to start measuring performance."/>}
   </section>
   <section className="ci-section"><div className="ci-section-head"><div><h2>Top Stories by views</h2><p>All-time Story views · each viewer counts once per Story.</p></div></div>
    {summary.top_stories.length?<div className="ci-top-list">{summary.top_stories.map((s,i)=><div className="ci-top-row ci-story-row" key={s.id}><span className="ci-rank">{i+1}</span><span className="ci-top-copy"><strong>{s.caption||'Untitled Story'}</strong><small>{s.media_type} · {fmt(s.views)} views</small></span><span className="ci-story-views"><Eye size={14}/>{fmt(s.views)}</span></div>)}</div>:<p className="ci-empty">Your published Stories will appear here once people view them.</p>}
   </section>
  </>}
  {detail&&<div className="ci-detail-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setDetail(null)}}><section className="ci-detail" role="dialog" aria-modal="true" aria-label="Content insights"><button className="ci-detail-close" onClick={()=>setDetail(null)}>Close</button><span className="ci-eyebrow">CONTENT PERFORMANCE</span><h2>{detail.caption||'Untitled content'}</h2><div className="ci-detail-grid">{[['Views',detail.views],['Likes',detail.likes],['Comments',detail.comments],['Shares',detail.shares],['Saves',detail.saves]].map(([k,v])=><div key={String(k)}><small>{k}</small><strong>{fmt(Number(v))}</strong></div>)}</div><p className="ci-detail-note">Views count qualified view events. Refreshes are deduplicated for 30 minutes per viewer and post.</p></section></div>}
 </section>
}
