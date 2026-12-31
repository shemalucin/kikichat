/** Shared shapes and pure helpers for the Creator dashboard. */

export type InsightKind = 'story' | 'video' | 'image' | 'song' | 'text' | 'link'
export type InsightContentType = 'post' | 'story'
export type InsightSection = 'all' | 'stories' | 'images' | 'videos' | 'songs'

export type InsightContent = {
  id: string
  content_type: InsightContentType
  kind: InsightKind
  media_type: string
  caption: string
  created_at: string
  thumbnail_url: string | null
  artwork_url: string | null
  views: number
  reach: number
  period_views: number
  period_reach: number
  likes: number
  comments: number
  shares: number
  saves: number
}

export type InsightTotals = {
  views: number
  reach: number
  likes: number
  comments: number
  shares: number
  saves: number
  published: number
}

export type InsightGrowth = {
  views: number
  reach: number
  likes: number
  comments: number
  shares: number
  saves: number
}

export type InsightKindTotal = {
  kind: InsightKind
  content: number
  views: number
  reach: number
  all_time_views: number
  likes: number
  comments: number
  shares: number
  saves: number
}

export type InsightSummary = {
  period_days: number
  since?: string
  totals: InsightTotals
  all_time: InsightTotals
  previous: InsightGrowth
  daily: { day: string; views: number; reach: number }[]
  by_kind: InsightKindTotal[]
}

export type InsightDetail = {
  content_type: InsightContentType
  content_id: string
  kind: InsightKind
  media_type: string
  caption: string
  created_at: string
  thumbnail_url: string | null
  artwork_url: string | null
  views: number
  reach: number
  period_views: number
  period_reach: number
  likes: number
  comments: number
  shares: number
  saves: number
  daily_views: { day: string; views: number }[]
}

const KIND_LABELS: Record<string, string> = {
  story: 'Stories', video: 'Videos', image: 'Images', song: 'Songs', text: 'Text', link: 'Links',
}
export const kindLabel = (kind: string) => KIND_LABELS[kind] ?? kind

export const SECTIONS: { key: InsightSection; label: string }[] = [
  { key: 'all', label: 'All content' },
  { key: 'stories', label: 'Stories' },
  { key: 'images', label: 'Images' },
  { key: 'videos', label: 'Videos' },
  { key: 'songs', label: 'Songs' },
]

/** Sections filter the creator's content. Song posts also stay visible under Images or Videos. */
export function inSection(item: Pick<InsightContent, 'content_type' | 'kind' | 'media_type'>, section: InsightSection) {
  if (section === 'all') return true
  if (section === 'stories') return item.content_type === 'story'
  if (section === 'songs') return item.kind === 'song'
  if (section === 'images') return item.content_type === 'post' && item.media_type === 'image'
  if (section === 'videos') return item.content_type === 'post' && item.media_type === 'video'
  return false
}

export const filterContent = (items: InsightContent[], section: InsightSection) => items.filter((item) => inSection(item, section))

/** The type card in the summary jumps to the matching content section. */
export function sectionForKind(kind: InsightKind): InsightSection {
  if (kind === 'story') return 'stories'
  if (kind === 'image') return 'images'
  if (kind === 'video') return 'videos'
  if (kind === 'song') return 'songs'
  return 'all'
}

/**
 * Which pictures a content row shows.
 * - Songs rows show the song cover AND the post's own image/video still.
 * - Images, Videos and Stories rows only show their own media, so switching away from
 *   Songs never leaves the song cover behind.
 */
export function contentImages(
  item: Pick<InsightContent, 'kind' | 'thumbnail_url' | 'artwork_url'>,
  section: InsightSection,
): { artwork: string | null; media: string | null } {
  const isSong = item.kind === 'song'
  return {
    artwork: isSong && (section === 'songs' || section === 'all') ? item.artwork_url || null : null,
    media: item.thumbnail_url || null,
  }
}

export function growthPercent(current: number, previous: number): number | null {
  if (!previous) return null
  return Math.round(((current - previous) / previous) * 100)
}

export function growthLabel(current: number, previous: number) {
  const pct = growthPercent(current, previous)
  if (pct === null) return current > 0 ? 'New this period' : 'No views yet'
  if (pct === 0) return 'Same as previous period'
  return `${pct > 0 ? '+' : ''}${pct}% vs previous`
}

export function sharePercent(value: number, total: number) {
  if (!total) return 0
  return Math.max(0, Math.min(100, Math.round((value / total) * 100)))
}
