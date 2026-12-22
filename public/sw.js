// TouchType service worker: makes repeat visits instant and lets the app work offline.
// - pages: network first (so a new version appears as soon as you are online), cached copy when offline
// - build files (hashed names), fonts: cache first
// - face model and WebAssembly: cache first, loaded once (about 17 MB) the first time eye tracking is used
// Nothing about you is cached: only the app's own files. Bump VERSION to drop old caches.
const VERSION = 'v1'
const CACHE = `touchtype-${VERSION}`

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('touchtype-') && k !== CACHE) await caches.delete(k)
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req)
        if (res.ok) (await caches.open(CACHE)).put('/index.html', res.clone())
        return res
      } catch {
        return (await caches.match('/index.html')) ?? Response.error()
      }
    })())
    return
  }
  if (/^\/(assets|models|mediapipe)\//.test(url.pathname) || /\.(woff2|svg|png|webmanifest)$/.test(url.pathname)) {
    e.respondWith((async () => {
      const cached = await caches.match(req)
      if (cached) return cached
      const res = await fetch(req)
      if (res.ok) (await caches.open(CACHE)).put(req, res.clone())
      return res
    })())
  }
})
