/* K'NEX Bouwbox service worker: keeps the app itself available offline.
   The booklets (PDFs) are not stored here but in IndexedDB, so they survive
   app updates. No third-party code. */
const VERSION = '__PRECACHE_VERSION__'
const CACHE = 'bouwbox-' + VERSION
const FILES = [/*__PRECACHE_FILES__*/]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('bouwbox-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  // Booklets from other sites always go to the network; the app stores them itself.
  if (url.origin !== self.location.origin) return

  if (req.mode === 'navigate') {
    // Network first for the page, so updates arrive; the cached copy when offline.
    event.respondWith(
      fetch(req).catch(() => caches.match('./index.html', { ignoreSearch: true, ignoreVary: true }).then((r) => r || caches.match('./'))),
    )
    return
  }
  // Everything else (hashed scripts, pdf.js files, icons): cache first.
  event.respondWith(
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone()
        caches.open(CACHE).then((c) => c.put(req, copy))
      }
      return res
    })),
  )
})
