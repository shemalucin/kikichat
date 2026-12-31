type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

let prompt: InstallPrompt | null = null
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

// Registered on import: the browser may offer installation before React has rendered.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e as InstallPrompt; changed() })
window.addEventListener('appinstalled', () => { prompt = null; changed() })

export const installed = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const canPrompt = () => prompt !== null
export async function promptInstall() {
  const event = prompt
  if (!event) return
  prompt = null
  await event.prompt()
  await event.userChoice
  changed()
}

export function startServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const hadWorker = Boolean(navigator.serviceWorker.controller)
  let stale = false
  // Reload into a new version only while the app is out of sight, so nothing being typed is lost.
  navigator.serviceWorker.addEventListener('controllerchange', () => { stale = hadWorker })
  document.addEventListener('visibilitychange', () => { if (stale && document.hidden) location.reload() })
  void navigator.serviceWorker.register('/sw.js').then((r) => {
    const check = () => void r.update().catch(() => {})
    window.setInterval(check, 30 * 60 * 1000)
    window.addEventListener('focus', check)
  })
}
