import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY before building')
}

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

export const supabase = createClient(supabaseUrl, supabaseKey, { auth: { storage: sessionStore } })
