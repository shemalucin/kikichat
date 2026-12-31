// VERSION and ASSETS are filled in at build time.
const CACHE = 'kikichat-' + VERSION
const isPage = (res) => (res.headers.get('content-type') || '').includes('text/html')
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(ASSETS.map(async (path) => {
    const res = await fetch(path, { cache: 'reload' })
    // A web page in place of a script or image means the file is missing: never keep it.
    if (res.ok && (path === '/index.html' || !isPage(res))) await c.put(path, res)
  }))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
// Only the app's own files are cached. Supabase, the API and media always use the network.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api') || url.pathname === '/config.js') return
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/index.html')))
  else if (ASSETS.includes(url.pathname)) e.respondWith(caches.match(e.request).then((hit) => (hit && !isPage(hit) ? hit : fetch(e.request))))
})
