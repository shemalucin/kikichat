export type Prefs = { accent: string; text: string; feed: string; motion: boolean; autoplay: boolean; theme: 'dark' | 'light' | 'system'; language: string }
export const DEFAULTS: Prefs = { accent: 'orange', text: 'normal', feed: 'standard', motion: true, autoplay: true, theme: 'dark', language: 'English' }
const KEY = 'kikichat.prefs'

function read(): Prefs {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULTS }
}
let current = read()
function apply() {
  const data = document.documentElement.dataset
  data.accent = current.accent; data.text = current.text; data.feed = current.feed; data.motion = String(current.motion); data.theme = current.theme
}
apply()
export const getPrefs = () => current
export function setPrefs(next: Prefs) {
  current = next
  apply()
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* storage unavailable: lasts this visit */ }
}
