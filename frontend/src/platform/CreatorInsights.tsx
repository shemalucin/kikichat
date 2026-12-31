import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BarChart3, Bookmark, Eye, ExternalLink, FileText, Heart, Image as ImageIcon, Link2, MessageCircle,
  Music2, RefreshCw, Share2, Sparkles, Users, Video, X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { openPost } from './route'
import { Empty } from './ui'
import { mediaUrl } from './stories/Stories'
import {
  SECTIONS, contentImages, filterContent, growthLabel, kindLabel, sectionForKind, sharePercent,
  type InsightContent, type InsightContentType, type InsightDetail, type InsightSection, type InsightSummary,
} from './insights'
import './creator-insights.css'

type MetricKey = 'views' | 'reach' | 'likes' | 'comments' | 'shares' | 'saves'

const fmt = (n: number) => new Intl.NumberFormat().format(n || 0)
const dateLabel = (v: string) => new Date(v + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const fullDate = (v: string) => new Date(v).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const shortDate = (v: string) => new Date(v).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const missingFunction = (error: { code?: string } | null) => error?.code === 'PGRST202' || error?.code === '42883'

const METRICS: { key: MetricKey; label: string; icon: typeof Eye; hint: string }[] = [
  { key: 'views', label: 'Views', icon: Eye, hint: 'Qualified view events in this period' },
  { key: 'reach', label: 'Unique reach', icon: Users, hint: 'Different people who viewed your content' },
  { key: 'likes', label: 'Likes', icon: Heart, hint: 'Likes on your posts in this period' },
  { key: 'comments', label: 'Comments', icon: MessageCircle, hint: 'Comments on your posts in this period' },
  { key: 'shares', label: 'Shares', icon: Share2, hint: 'Completed shares in this period' },
  { key: 'saves', label: 'Saves', icon: Bookmark, hint: 'Saves by other people in this period' },
]

const KIND_ICONS: Record<string, typeof Eye> = { story: Sparkles, video: Video, image: ImageIcon, song: Music2, text: FileText, link: Link2 }
function KindIcon({ kind }: { kind: string }) {
  const Icon = KIND_ICONS[kind] ?? FileText
  return <Icon size={16} aria-hidden="true" />
}

/** Stories store a storage path; posts store a full public URL. */
const picture = (item: { content_type: InsightContentType; thumbnail_url: string | null }) =>
  item.thumbnail_url ? (item.content_type === 'story' ? mediaUrl(item.thumbnail_url) : item.thumbnail_url) : null

const emptyHint = (section: InsightSection) =>
  section === 'songs' ? 'Add a song to an image or video post and it will appear here.'
    : section === 'stories' ? 'Share a story from Create to see its views here.'
      : section === 'images' ? 'Publish an image post to see its views here.'
        : section === 'videos' ? 'Publish a video to see its views here.'
          : 'Publish a story, image or video to start measuring performance.'

type LegacySummary = {
  period_days: number; total_posts: number; views: number; reach: number; likes: number; comments: number; shares: number; saves: number
  all_time_views: number; all_time_reach: number; all_time_likes: number; all_time_comments: number; all_time_shares: number; all_time_saves: number
  daily_views: { day: string; views: number; reach?: number }[]
}
type LegacyGrowth = { current: Record<string, number>; previous: Record<string, number> }

export function CreatorInsights() {
  const [days, setDays] = useState(30)
  const [summary, setSummary] = useState<InsightSummary | null>(null)
  const [content, setContent] = useState<InsightContent[] | null>(null)
  const [section, setSection] = useState<InsightSection>('all')
  const [detail, setDetail] = useState<InsightDetail | null>(null)
  const [detailBusy, setDetailBusy] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [needsMigration, setNeedsMigration] = useState(false)

  /** Keeps the dashboard useful on a database that has not run the unified views migration yet. */
  const loadLegacy = useCallback(async () => {
    const [summaryResult, growthResult] = await Promise.all([
      supabase.rpc('creator_insights_summary', { p_days: days }),
      supabase.rpc('creator_growth_summary', { p_days: days }),
    ])
    if (summaryResult.error) { setError('The dashboard is temporarily unavailable. Please try again.'); return }
    const old = summaryResult.data as LegacySummary
    const growth = growthResult.error ? null : growthResult.data as LegacyGrowth
    const zero = { views: 0, reach: 0, likes: 0, comments: 0, shares: 0, saves: 0 }
    setSummary({
      period_days: old.period_days,
      totals: { views: old.views, reach: old.reach, likes: old.likes, comments: old.comments, shares: old.shares, saves: old.saves, published: old.total_posts },
      all_time: { views: old.all_time_views, reach: old.all_time_reach, likes: old.all_time_likes, comments: old.all_time_comments, shares: old.all_time_shares, saves: old.all_time_saves, published: old.total_posts },
      previous: { ...zero, ...(growth?.previous ?? {}) },
      daily: (old.daily_views ?? []).map((day) => ({ day: day.day, views: day.views, reach: day.reach ?? 0 })),
      by_kind: [],
    })
    setContent(null)
    setNeedsMigration(true)
  }, [days])

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setError('')
    const [summaryResult, contentResult] = await Promise.all([
      supabase.rpc('creator_views_summary', { p_days: days }),
      supabase.rpc('creator_content_list', { p_days: days, p_limit: 200 }),
    ])
    if (summaryResult.error) {
      if (missingFunction(summaryResult.error)) await loadLegacy()
      else setError('The dashboard is temporarily unavailable. Please try again.')
      setLoading(false)
      return
    }
    setNeedsMigration(false)
    setSummary(summaryResult.data as InsightSummary)
    setContent(contentResult.error ? null : ((contentResult.data as InsightContent[] | null) ?? []))
    setLoading(false)
  }, [days, loadLegacy])

  useEffect(() => {
    void load()
    let active = true
    let timer: ReturnType<typeof window.setTimeout> | undefined
    let channel: ReturnType<typeof supabase.channel> | undefined
    const refresh = () => { if (timer) window.clearTimeout(timer); timer = window.setTimeout(() => { if (active) void load(true) }, 400) }
    void supabase.auth.getUser().then(({ data }) => {
      const uid = data.user?.id
      if (!active || !uid) return
      // A fresh topic per effect run, so a remount never reuses a channel that is already subscribed.
      channel = supabase.channel(`creator-dashboard-${uid}-${crypto.randomUUID()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'likes' }, refresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, refresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'replies' }, refresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'story_likes' }, refresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'story_comments' }, refresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'posts', filter: 'user_id=eq.' + uid }, refresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'stories', filter: 'user_id=eq.' + uid }, refresh)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'content_view_events', filter: 'creator_id=eq.' + uid }, refresh)
        .subscribe()
    })
    const fallback = window.setInterval(() => { if (active) void load(true) }, 30000)
    return () => { active = false; window.clearInterval(fallback); if (timer) window.clearTimeout(timer); if (channel) void supabase.removeChannel(channel) }
  }, [load])

  const open = async (item: InsightContent) => {
    if (detailBusy) return
    setDetailBusy(item.id)
    const { data, error: detailError } = await supabase.rpc('creator_content_detail', { p_content_type: item.content_type, p_content_id: item.id })
    setDetailBusy('')
    if (detailError) { setError('Could not load insights for this item.'); return }
    setDetail(data as InsightDetail)
  }

  const counts = useMemo(
    () => Object.fromEntries(SECTIONS.map((s) => [s.key, content ? filterContent(content, s.key).length : 0])) as Record<InsightSection, number>,
    [content],
  )
  const rows = useMemo(() => (content ? filterContent(content, section) : []), [content, section])
  const sectionName = SECTIONS.find((s) => s.key === section)?.label ?? 'content'

  const chartMax = Math.max(1, ...(summary?.daily || []).map((d) => d.views))
  const chartTotal = (summary?.daily || []).reduce((sum, day) => sum + day.views, 0)
  const labelEvery = (summary?.daily.length || 0) > 10 ? 5 : 1

  return (
    <section className="page creator-insights">
      <header className="ci-heading">
        <div>
          <span className="ci-eyebrow">CREATOR STUDIO</span>
          <h1>Dashboard</h1>
          <p>Accurate views, reach and engagement across your stories, images, videos and songs.</p>
        </div>
        <div className="ci-heading-actions">
          <nav className="ci-period" aria-label="Dashboard period">
            {[7, 30].map((value) => (
              <button key={value} type="button" className={days === value ? 'active' : ''} aria-pressed={days === value} onClick={() => setDays(value)}>{value} days</button>
            ))}
          </nav>
          <button className="ci-refresh" onClick={() => void load()} aria-label="Refresh dashboard" title="Refresh dashboard"><RefreshCw size={17} /></button>
        </div>
      </header>

      {needsMigration && (
        <p className="ci-notice" role="status">Per-content sections and content types appear after applying <code>backend/supabase/migrations/20270139000000_unified_content_views.sql</code>. The totals below already use your recorded views.</p>
      )}
      {error && <p className="ci-error" role="status">{error}</p>}

      {loading && !summary ? (
        <div className="ci-skeleton" aria-label="Loading dashboard" role="status"><i /><i /><i /><i /><i /><i /></div>
      ) : summary && (
        <>
          <section className="ci-hero" aria-label="Views overview">
            <div className="ci-hero-main">
              <span className="ci-eyebrow">VIEWS · LAST {summary.period_days} DAYS</span>
              <strong className="ci-hero-number">{fmt(summary.totals.views)}</strong>
              <span className={`ci-hero-growth ${summary.totals.views >= summary.previous.views ? 'up' : 'down'}`}>{growthLabel(summary.totals.views, summary.previous.views)}</span>
              <p>A view is one qualified view event: a signed-in person other than you, counted once per 30 minutes. Repeat views after the cooldown count again; reach always counts people.</p>
            </div>
            <dl className="ci-hero-points">
              <div><dt>Unique reach</dt><dd>{fmt(summary.totals.reach)}</dd></div>
              <div><dt>Content published</dt><dd>{fmt(summary.totals.published)}</dd></div>
              <div><dt>All-time views</dt><dd>{fmt(summary.all_time.views)}</dd></div>
              <div><dt>All-time reach</dt><dd>{fmt(summary.all_time.reach)}</dd></div>
            </dl>
          </section>

          <div className="ci-metrics">
            {METRICS.map(({ key, label, icon: Icon, hint }) => (
              <div className="ci-metric" key={key} title={hint}>
                <span><Icon size={16} aria-hidden="true" />{label}</span>
                <div>
                  <strong>{fmt(summary.totals[key])}</strong>
                  <small className="ci-growth">{growthLabel(summary.totals[key], summary.previous[key])}</small>
                </div>
              </div>
            ))}
          </div>

          <section className="ci-section" aria-labelledby="ci-over-time-title">
            <div className="ci-section-head">
              <div>
                <h2 id="ci-over-time-title">Views over time</h2>
                <p>Qualified views per day for the last {summary.period_days} days · {fmt(chartTotal)} views in total.</p>
              </div>
            </div>
            {summary.daily.length ? (
              <div className="ci-chart" role="img" aria-label={`Daily views for the last ${summary.daily.length} days, ${fmt(chartTotal)} views in total.`}>
                {summary.daily.map((day, index) => (
                  <div className="ci-bar-col" key={day.day} title={`${dateLabel(day.day)}: ${fmt(day.views)} views · ${fmt(day.reach)} reach`}>
                    {(index % labelEvery === 0 || index === summary.daily.length - 1) && <strong>{day.views ? fmt(day.views) : ''}</strong>}
                    <i style={{ height: `${Math.max(3, (day.views / chartMax) * 100)}%` }} aria-hidden="true" />
                    {(index % labelEvery === 0 || index === summary.daily.length - 1) && <small>{dateLabel(day.day)}</small>}
                  </div>
                ))}
              </div>
            ) : <p className="ci-empty">No view activity in this period yet.</p>}
          </section>

          <section className="ci-section" aria-labelledby="ci-types-title">
            <div className="ci-section-head">
              <div>
                <h2 id="ci-types-title">Views by content type</h2>
                <p>Every piece of content sits in one type, so these rows add up to your total views. Song posts count under Songs.</p>
              </div>
            </div>
            {summary.by_kind.length ? (
              <ul className="ci-kinds">
                {summary.by_kind.map((kind) => (
                  <li key={kind.kind}>
                    <button type="button" className="ci-kind" onClick={() => setSection(sectionForKind(kind.kind))} aria-label={`Show ${kindLabel(kind.kind)} in content performance`}>
                      <span className="ci-kind-icon"><KindIcon kind={kind.kind} /></span>
                      <span className="ci-kind-copy"><strong>{kindLabel(kind.kind)}</strong><small>{fmt(kind.content)} {kind.content === 1 ? 'item' : 'items'}</small></span>
                      <span className="ci-kind-bar" aria-hidden="true"><i style={{ width: `${sharePercent(kind.views, summary.totals.views)}%` }} /></span>
                      <span className="ci-kind-figures"><strong>{fmt(kind.views)}</strong><small>views · {fmt(kind.reach)} reach</small></span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="ci-empty">No content to break down yet.</p>}
          </section>

          <section className="ci-section" aria-labelledby="ci-content-title">
            <div className="ci-section-head">
              <div>
                <h2 id="ci-content-title">Content performance</h2>
                <p>Pick a section to see each story, image, video or song. Period views follow the same 30-minute rule as the totals.</p>
              </div>
            </div>
            {content === null ? (
              <p className="ci-empty">{needsMigration ? 'Per-content insights appear after the latest database migration is applied.' : 'Per-content insights are unavailable right now. Please refresh.'}</p>
            ) : (
              <>
                <nav className="ci-sections" aria-label="Content sections">
                  {SECTIONS.map((s) => (
                    <button key={s.key} type="button" className={section === s.key ? 'active' : ''} aria-pressed={section === s.key} onClick={() => setSection(s.key)}>
                      {s.label}<small>{fmt(counts[s.key] ?? 0)}</small>
                    </button>
                  ))}
                </nav>
                {rows.length ? (
                  <ul className="ci-content-list" key={section}>
                    {rows.map((item) => {
                      const images = contentImages(item, section)
                      const media = picture(item)
                      const caption = item.caption || `Untitled ${kindLabel(item.kind).toLowerCase()}`
                      return (
                        <li key={`${item.content_type}:${item.id}`}>
                          <button type="button" className="ci-row" disabled={Boolean(detailBusy)} onClick={() => void open(item)} aria-label={`Open insights for ${caption}`}>
                            <span className="ci-row-visual">
                              {images.artwork && <img className="ci-row-artwork" src={images.artwork} alt={`${caption} song cover`} loading="lazy" />}
                              {media ? <img className="ci-row-media" src={media} alt={caption} loading="lazy" /> : !images.artwork && <span className="ci-row-fallback"><KindIcon kind={item.kind} /></span>}
                            </span>
                            <span className="ci-row-copy">
                              <strong>{caption}</strong>
                              <small><i className={`ci-chip kind-${item.kind}`}>{kindLabel(item.kind)}</i> {shortDate(item.created_at)} · {fmt(item.period_views)} views this period</small>
                            </span>
                            <span className="ci-row-stats">
                              <span><b>{fmt(item.period_views)}</b><small>period views</small></span>
                              <span><b>{fmt(item.views)}</b><small>all-time</small></span>
                              <span><b>{fmt(item.reach)}</b><small>reach</small></span>
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <Empty title={`No ${sectionName.toLowerCase()} yet`} text={emptyHint(section)} />
                )}
              </>
            )}
          </section>

          <section className="ci-section ci-lifetime" aria-labelledby="ci-lifetime-title">
            <div className="ci-section-head">
              <div>
                <h2 id="ci-lifetime-title">All-time performance</h2>
                <p>Totals from every view event, like, comment, share and save on your content.</p>
              </div>
            </div>
            <div className="ci-lifetime-grid">
              {([
                ['Views', summary.all_time.views, Eye], ['Unique reach', summary.all_time.reach, Users],
                ['Likes', summary.all_time.likes, Heart], ['Comments', summary.all_time.comments, MessageCircle],
                ['Shares', summary.all_time.shares, Share2], ['Saves', summary.all_time.saves, Bookmark],
                ['Published', summary.all_time.published, BarChart3],
              ] as const).map(([label, value, Icon]) => (
                <div className="ci-lifetime-item" key={label}>
                  <span><Icon size={15} aria-hidden="true" />{label}</span>
                  <strong>{fmt(value)}</strong>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {detail && (
        <div className="ci-detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetail(null) }}>
          <section className="ci-detail" role="dialog" aria-modal="true" aria-label="Content insights">
            <button className="ci-detail-close" onClick={() => setDetail(null)} aria-label="Close content insights"><X size={18} /></button>
            <span className="ci-eyebrow">{kindLabel(detail.kind).toUpperCase()} · CONTENT PERFORMANCE</span>
            <h2>{detail.caption || `Untitled ${kindLabel(detail.kind).toLowerCase()}`}</h2>
            <small className="ci-detail-date">Published {fullDate(detail.created_at)}</small>
            {(() => {
              const artwork = detail.kind === 'song' ? detail.artwork_url : null
              const media = picture(detail)
              if (!artwork && !media) return null
              return (
                <div className="ci-detail-media">
                  {artwork && <img className="ci-detail-artwork" src={artwork} alt="Song cover" />}
                  {media && <img className="ci-detail-thumb" src={media} alt={detail.caption || 'Content media'} />}
                </div>
              )
            })()}
            <div className="ci-detail-grid">
              {([
                ['Views this period', detail.period_views], ['Views all-time', detail.views], ['Reach', detail.reach],
                ['Likes', detail.likes], ['Comments', detail.comments], ['Shares', detail.shares], ['Saves', detail.saves],
              ] as const).map(([label, value]) => (
                <div key={label}><small>{label}</small><strong>{fmt(value)}</strong></div>
              ))}
            </div>
            {detail.daily_views.length > 0 && (
              <div className="ci-detail-chart" role="img" aria-label={`Daily views for the last 30 days, ${fmt(detail.daily_views.reduce((sum, day) => sum + day.views, 0))} views in total.`}>
                {detail.daily_views.map((day) => (
                  <i key={day.day} style={{ height: `${Math.max(4, (day.views / Math.max(1, ...detail.daily_views.map((d) => d.views))) * 100)}%` }} title={`${dateLabel(day.day)}: ${fmt(day.views)} views`} />
                ))}
              </div>
            )}
            <p className="ci-detail-note">Views count qualified view events. Refreshes are deduplicated for 30 minutes per viewer and item; your own views never count. {detail.content_type === 'story' ? 'Stories expire 24 hours after publishing.' : ''}</p>
            {detail.content_type === 'post' && (
              <button type="button" className="ci-detail-link" onClick={() => { setDetail(null); openPost(detail.content_id) }}>Open post <ExternalLink size={14} aria-hidden="true" /></button>
            )}
          </section>
        </div>
      )}
    </section>
  )
}
