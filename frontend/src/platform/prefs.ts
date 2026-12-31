import { useSyncExternalStore } from 'react'

export type Prefs = { accent: string; text: string; feed: string; motion: boolean; autoplay: boolean; theme: 'dark' | 'light' | 'system'; language: string }
export const DEFAULTS: Prefs = { accent: 'orange', text: 'normal', feed: 'standard', motion: true, autoplay: true, theme: 'dark', language: 'en' }
const KEY = 'kikichat.prefs'

const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener) }
const notify = () => listeners.forEach((listener) => listener())

export function normalizeLanguage(value: string | null | undefined) {
  const key = String(value ?? 'en').trim().toLowerCase()
  const aliases: Record<string, string> = { english: 'en', kinyarwanda: 'rw', français: 'fr', french: 'fr', kiswahili: 'sw', swahili: 'sw' }
  return aliases[key] ?? (key.split('-')[0] || 'en')
}

function read(): Prefs {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { ...DEFAULTS, ...stored, language: normalizeLanguage(stored.language ?? DEFAULTS.language) }
  } catch { return DEFAULTS }
}
let current = read()

const device = window.matchMedia('(prefers-color-scheme: light)')
device.addEventListener('change', () => apply())

function apply() {
  const root = document.documentElement
  root.dataset.accent = 'orange'
  root.dataset.text = current.text
  root.dataset.feed = current.feed
  root.dataset.motion = String(current.motion)
  root.dataset.theme = current.theme !== 'system' ? current.theme : device.matches ? 'light' : 'dark'
  root.dataset.language = current.language
  root.lang = current.language
}

apply()
export const getPrefs = () => current
export function setPrefs(next: Prefs) {
  current = { ...next, language: normalizeLanguage(next.language) }
  apply()
  try { localStorage.setItem(KEY, JSON.stringify(current)) } catch { /* storage unavailable: lasts this visit */ }
  notify()
}
export function usePrefs() {
  return useSyncExternalStore(subscribe, () => current, () => DEFAULTS)
}
