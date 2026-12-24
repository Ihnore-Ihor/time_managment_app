// Програма відкривається з пам'яті пристрою, мережа потрібна лише для звірки (/api, для Claude /mcp) і нових версій.
const VERSION = '__VERSION__', CACHE = `plavnyk-${VERSION}`, FILES = __FILES__

self.addEventListener('install', e => {
  // cache: reload, щоб стара копія з пам'яті браузера не потрапила в нову версію.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))))
})
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('plavnyk-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting() })
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|mcp|\.well-known)(\/|$)/.test(url.pathname)) return
  const key = e.request.mode === 'navigate' ? './' : e.request
  e.respondWith(caches.open(CACHE).then(c => c.match(key, { ignoreSearch: true })).then(hit => hit ?? fetch(e.request)))
})
