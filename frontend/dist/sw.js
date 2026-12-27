const VERSION = '3be1a7859d'
const ASSETS = ["/index.html","/manifest.webmanifest","/logo.png","/icon-192.png","/assets/index-BqQL3hRx.js","/assets/ChatPage-xJd9Faqk.js","/assets/CreatePost-CS68DhaT.js","/assets/EmojiPanel-DEitbwoB.js","/assets/NotificationsPage-ANS0eAjJ.js","/assets/PhotoStudio-GsPj5T-n.js","/assets/Settings-TTEezhmP.js","/assets/Spotlight-DFAKc-NR.js","/assets/Stage-utaaDzD4.js","/assets/VideoStudio-CJDahc8q.js","/assets/arrow-left-CzEsQdrJ.js","/assets/check-check-2iB_Ft6m.js","/assets/copy-SIPMFLCo.js","/assets/ChatPage-BEqdUGEe.css","/assets/CreatePost-BZDHgZ6y.css","/assets/Stage-DZ4_EUH0.css","/assets/VideoStudio-DOaIjSsb.css","/assets/index-B9ofn-ae.css"]
// VERSION and ASSETS are filled in at build time.
const CACHE = 'kikichat-' + VERSION
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
// Only the app's own files are cached. Supabase, the API and media always use the network.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/index.html')))
  else if (ASSETS.includes(url.pathname)) e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)))
})
