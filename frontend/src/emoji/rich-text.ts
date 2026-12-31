export const STYLES = [
  { name: 'Bold', before: '**', after: '**', sample: 'bold text' },
  { name: 'Italic', before: '*', after: '*', sample: 'italic text' },
  { name: 'Underline', before: '__', after: '__', sample: 'underlined text' },
  { name: 'Strikethrough', before: '~~', after: '~~', sample: 'crossed out text' },
  { name: 'Code', before: '`', after: '`', sample: 'code' },
  { name: 'Quote', before: '> ', after: '', sample: 'quote' },
] as const
export function safeGifUrl(value: string) {
  try { const url = new URL(value); return url.protocol === 'https:' && /(^|\.)(giphy\.com|tenor\.com)$/.test(url.hostname) && /\.(gif|webp)$/i.test(url.pathname) ? url.href : null } catch { return null }
}
export function gifToken(url: string) { const safe = safeGifUrl(url); return safe ? `![GIF](${safe})` : '' }
export function formatSelection(value: string, start: number, end: number, style: typeof STYLES[number]) {
  const selection = value.slice(start, end) || style.sample
  const quoted = style.name === 'Quote' ? selection.split('\n').map(line => '> ' + line).join('\n') : style.before + selection + style.after
  const prefix = style.name === 'Quote' && start > 0 && value[start - 1] !== '\n' ? '\n' : ''
  return { value: value.slice(0, start) + prefix + quoted + value.slice(end), start: start + prefix.length + style.before.length, end: start + prefix.length + style.before.length + selection.length }
}
export type RichPart = { kind: 'text'|'gif'|'bold'|'italic'|'underline'|'strike'|'code'|'quote'; text: string }
export function parseRichText(text: string): RichPart[] {
  const pattern = /!\[GIF\]\(([^\s)]+)\)|`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|\*([^*\n]+)\*|^> ([^\n]+)/gm
  const parts: RichPart[] = []; let at = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index! > at) parts.push({ kind: 'text', text: text.slice(at, match.index) })
    const i = match.slice(1).findIndex(value => value !== undefined)
    const kind = (['gif','code','bold','underline','strike','italic','quote'] as const)[i]
    parts.push(kind === 'gif' && !safeGifUrl(match[1]) ? {kind:'text',text:match[0]} : {kind,text:match[i + 1]})
    at = match.index! + match[0].length
  }
  if (at < text.length) parts.push({ kind: 'text', text: text.slice(at) })
  return parts
}
export function allowsRichInput(type:string,label:string,placeholder:string) {
 return (type==='text'||type==='textarea') && ![label,placeholder].some(value=>/^\s*(search\b|find\b)/i.test(value))
}
