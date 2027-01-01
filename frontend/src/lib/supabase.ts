import { createClient } from '@supabase/supabase-js'

export const supabaseUrl = window.KIKICHAT_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL
export const supabaseKey = window.KIKICHAT_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const supabaseProjectRef = new URL(supabaseUrl || 'https://unconfigured.invalid').hostname.split('.')[0]
export const supabaseStorageResumableEndpoint = `https://${supabaseProjectRef}.storage.supabase.co/storage/v1/upload/resumable`

export const connectionConfigured = Boolean(supabaseUrl && supabaseKey)
// This inert client is never queried while public configuration is missing.

/** Read the email-link parameters before the client consumes and clears them. */
const linkParams = new URLSearchParams(window.location.hash.slice(1))
export const openedFromRecoveryLink = linkParams.get('type') === 'recovery'
export const linkError = linkParams.get('error_description') ?? new URLSearchParams(window.location.search).get('error_description')

const REMEMBER_KEY = 'lucin.remember'

/**
 * "Remember me" decides where the session lives:
 * ticked   -> localStorage (survives closing the browser)
 * unticked -> sessionStorage (ends when the tab closes)
 */
export const setRememberMe = (remember: boolean) =>
  localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0')

const sessionStore = {
  getItem: (key: string) => sessionStorage.getItem(key) ?? localStorage.getItem(key),
  setItem: (key: string, value: string) => {
    const [keep, drop] = localStorage.getItem(REMEMBER_KEY) === '0'
      ? [sessionStorage, localStorage]
      : [localStorage, sessionStorage]
    keep.setItem(key, value)
    drop.removeItem(key)
  },
  removeItem: (key: string) => {
    localStorage.removeItem(key)
    sessionStorage.removeItem(key)
  },
}

const retryableMethods = new Set(['GET', 'HEAD'])
const transientStatuses = new Set([502, 503, 504])
const delay = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms))

/** Retry only safe reads when a short ISP/DNS or upstream interruption occurs. */
const resilientFetch: typeof fetch = async (input, init) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (!retryableMethods.has(method)) return fetch(input, init)

  const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(input, init)
      if (!transientStatuses.has(response.status) || attempt >= 2) return response
    } catch (error) {
      if (signal?.aborted || attempt >= 2) throw error
    }
    if (signal?.aborted) throw new DOMException('The request was aborted.', 'AbortError')
    await delay(250 * (2 ** attempt))
  }
}

export const supabase = createClient(supabaseUrl || 'https://unconfigured.invalid', supabaseKey || 'unconfigured-public-key', {
  auth: { storage: sessionStore },
  global: { fetch: resilientFetch },
})
