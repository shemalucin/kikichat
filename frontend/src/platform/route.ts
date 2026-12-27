import { useEffect, useState } from 'react'

/** Small hash router: gives every screen, profile and post its own address and a working Back button. */
export type Route = { page: string; arg: string }

// Supabase also uses the hash (email links), so only "#/..." belongs to the app.
const parse = (hash: string): Route => {
  const [page = '', ...rest] = hash.startsWith('#/') ? hash.slice(2).split('/') : []
  let arg = rest.join('/')
  try { arg = decodeURIComponent(arg) } catch { /* keep the raw text */ }
  return { page: page || 'home', arg }
}

export const href = (page: string, arg = '') => `#/${page}${arg ? `/${encodeURIComponent(arg)}` : ''}`

// Each history entry is numbered, so closing a post knows whether "Back" stays inside the app.
let position: number = window.history.state?.position ?? 0
window.history.replaceState({ position }, '')
window.addEventListener('hashchange', () => {
  const known: number | undefined = window.history.state?.position
  if (known === undefined) window.history.replaceState({ position: ++position }, '')
  else position = known
})

export function go(page: string, arg = '') {
  window.location.hash = href(page === 'home' ? '' : page, arg)
}

export const openPost = (id: string) => go('p', id)
export function closePost() {
  if (position > 0) window.history.back()
  else go('home')
}

export function useRoute() {
  const [state, setState] = useState(() => {
    const route = parse(window.location.hash)
    return { route, base: route.page === 'p' ? { page: 'home', arg: '' } : route }
  })
  useEffect(() => {
    const update = () => {
      const route = parse(window.location.hash)
      // A post opens on top of the page you were on.
      setState((current) => ({ route, base: route.page === 'p' ? current.base : route }))
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  return state
}
