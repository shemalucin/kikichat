declare global {
  interface Window { KIKICHAT_API_URL?: string }
}

/** Backend address: public/config.js wins, then .env.production. Empty means "same origin". */
export const API_URL: string = (window.KIKICHAT_API_URL || import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')
