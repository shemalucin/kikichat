import type { Message } from '../chatTypes'

export const clock = (at: string) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
export const preview = (m?: Message | null) => !m ? 'Start a conversation' : m.is_deleted ? 'Message deleted' : m.content || { image: 'Photo', video: 'Video', voice: 'Voice message', file: m.attachment_name ?? 'File', text: '' }[m.message_type]
export const dayLabel = (at: string) => {
  const day = new Date(at), today = new Date()
  const ago = Math.round((new Date(today.toDateString()).getTime() - new Date(day.toDateString()).getTime()) / 86400000)
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : day.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', ...(day.getFullYear() !== today.getFullYear() && { year: 'numeric' }) })
}
export const fileSize = (n?: number | null) => !n ? '' : n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`
export const seconds = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Last-message line in the chat list. */
export const listPreview = (m?: Message | null) => m && !m.is_deleted && !m.content && m.message_type !== 'text'
  ? { image: 'Sent a photo', video: 'Sent a video', voice: 'Sent a voice message', file: 'Sent a file' }[m.message_type]
  : preview(m)

/** Compact age: now, 2m, 1h, 3d, 2w. */
export const shortAgo = (at: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(at)) / 1000)
  return s < 60 ? 'now' : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : s < 604800 ? `${Math.floor(s / 86400)}d` : `${Math.floor(s / 604800)}w`
}

export const activeAgo = (time: number) => {
  const s = Math.max(0, (Date.now() - time) / 1000)
  if (s < 3600) return `Active ${Math.max(1, Math.floor(s / 60))}m ago`
  if (s < 86400) return `Active ${Math.floor(s / 3600)}h ago`
  const days = Math.round((new Date(new Date().toDateString()).getTime() - new Date(new Date(time).toDateString()).getTime()) / 86400000)
  return days <= 1 ? 'Active yesterday' : days < 7 ? `Active ${days}d ago` : `Active ${new Date(time).toLocaleDateString([], { month: 'short', day: 'numeric' })}`
}
