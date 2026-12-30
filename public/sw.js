// TouchType service worker: makes repeat visits instant and lets the app work offline.
// - pages: network first (a new version appears as soon as you are online), cached copy when offline
// - build files (hashed names): cache first; files from older builds are removed when a new build activates
// - icons, manifest and theme script: cached copy first, refreshed in the background
// - face model and WebAssembly (about 18 MB): cached the first time eye tracking is used
// Only the app's own files are cached. The two constants are filled in at build time (vite.config.js).
const BUILD_FILES = [/* __BUILD_FILES__ */]
const MODEL_VERSION = '__MODEL_VERSION__'

const APP = 'touchtype-app'
const MODEL = `touchtype-model-${MODEL_VERSION}`

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('touchtype-') && k !== APP && k !== MODEL) await caches.delete(k)
    if (BUILD_FILES.length) {
      const keep = new Set(BUILD_FILES)
      const cache = await caches.open(APP)
      for (const req of await cache.keys()) {
        const { pathname } = new URL(req.url)
        if (pathname.startsWith('/assets/') && !keep.has(pathname)) await cache.delete(req)
      }
    }
    await self.clients.claim()
  })())
})

async function cacheFirst(name, req) {
  const cache = await caches.open(name)
  const hit = await cache.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.status === 200) await cache.put(req, res.clone()).catch(() => {}) // a full disk must not break the page
  return res
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(APP)
      try {
        const res = await fetch(req)
        if (res.status === 200) e.waitUntil(cache.put('/index.html', res.clone()).catch(() => {}))
        return res
      } catch {
        return (await cache.match('/index.html')) ?? Response.error()
      }
    })())
  } else if (url.pathname.startsWith('/assets/')) {
    e.respondWith(cacheFirst(APP, req))
  } else if (/^\/(models|mediapipe)\//.test(url.pathname)) {
    e.respondWith(cacheFirst(MODEL, req))
  } else if (/\.(svg|png|webmanifest)$|^\/theme\.js$/.test(url.pathname)) {
    e.respondWith((async () => {
      const cache = await caches.open(APP)
      const hit = await cache.match(req)
      const fresh = fetch(req).then((res) => {
        if (res.status === 200) cache.put(req, res.clone()).catch(() => {})
        return res
      })
      if (hit) {
        e.waitUntil(fresh.catch(() => {}))
        return hit
      }
      return fresh
    })())
  }
})
