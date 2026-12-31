declare global {
  interface Window { KIKICHAT_API_URL?: string; KIKICHAT_SUPABASE_URL?:string; KIKICHAT_SUPABASE_PUBLISHABLE_KEY?:string; KIKICHAT_ADMIN_URL?:string }
}

/** Backend address: public/config.js wins, then .env.production. Empty means "same origin". */
export const API_URL: string = (window.KIKICHAT_API_URL || import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

/** Address of the dedicated Admin Panel (admin/ folder). Empty hides the shortcut link. */
export const ADMIN_PANEL_URL: string = (window.KIKICHAT_ADMIN_URL || import.meta.env.VITE_ADMIN_URL || '').replace(/\/+$/, '')


/** Retry safe API reads when DNS or an upstream edge briefly drops the connection. */
export async function fetchWithRetry(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') return fetch(input, init)

  const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(input, init)
      if (![502, 503, 504].includes(response.status) || attempt >= 2) return response
    } catch (error) {
      if (signal?.aborted || attempt >= 2) throw error
    }
    if (signal?.aborted) throw new DOMException('The request was aborted.', 'AbortError')
    await new Promise(resolve => window.setTimeout(resolve, 250 * (2 ** attempt)))
  }
}
