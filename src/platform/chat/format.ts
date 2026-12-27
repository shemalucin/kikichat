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
