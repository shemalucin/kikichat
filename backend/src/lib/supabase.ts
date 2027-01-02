import { createClient } from '@supabase/supabase-js'
import { env } from '../config/env.js'

// A stalled database call fails after 15 seconds and returns a JSON error instead of hanging.
const timedFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(15_000) })

const options = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: timedFetch },
}

/** Secret-key client. Bypasses row level security, so it never leaves the server. */
export const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, options)

/** A fresh client per request, so one visitor's session can never leak into another's. */
export const publicClient = () => createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, options)

/** A fresh user-scoped client for RLS-aware checks inside authenticated server routes. */
export const authenticatedClient = (accessToken: string) => createClient(
  env.SUPABASE_URL,
  env.SUPABASE_PUBLISHABLE_KEY,
  {
    ...options,
    global: {
      ...options.global,
      headers: { Authorization: 'Bearer ' + accessToken },
    },
  },
)
