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
/** Людина саме дивиться на це нагадування в програмі: вдруге дзвонити нема чого. */
const seenInApp = id => self.clients.matchAll({ type: 'window' }).then(list => Promise.any(list.filter(c => c.focused).map(c => new Promise((yes, no) => {
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = m => (m.data ? yes(true) : no())
  setTimeout(no, 500)
  c.postMessage({ ring: id }, [port2])
}))).catch(() => false))
self.addEventListener('push', e => {
  if (e.notification) return // Safari показує сповіщення сам, з того самого запису
  let m
  try { m = e.data.json() } catch { return }
  const { title, navigate, ...options } = m.notification
  e.waitUntil(seenInApp(m.id).then(seen => (seen ? undefined : self.registration.showNotification(title, { ...options, icon: './icons/icon-192.png', data: { id: m.id } }))))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const id = e.notification.data?.id
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async list => {
    const c = list[0]
    if (!c) return self.clients.openWindow(new URL(id ? `./#remind=${encodeURIComponent(id)}` : './', self.registration.scope).href)
    await c.focus().catch(() => {})
    c.postMessage({ remind: id })
  }))
})
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|mcp|\.well-known)(\/|$)/.test(url.pathname)) return
  const key = e.request.mode === 'navigate' ? './' : e.request
  e.respondWith(caches.open(CACHE).then(c => c.match(key, { ignoreSearch: true })).then(hit => hit ?? fetch(e.request)))
})
