/* App shell: network first, so a new version arrives on the next open. Hashed files and audio: cache first. */
const SHELL = 'shell-v1', AUDIO = 'audio-v2', EARS = 'ears-v1'
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(SHELL), r = await fetch('/', { cache: 'no-cache' }), html = await r.clone().text()
  await c.put('/', r)
  await c.addAll([...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m => m[1]))])
  await self.skipWaiting()
})()))
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== SHELL && k !== AUDIO && k !== EARS) await caches.delete(k)
  await self.clients.claim()
})()))
/* Safari asks for audio in byte ranges and rejects a plain 200, so cut the range from the stored file. */
async function ranged(req, res) {
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') || '')
  if (!m) return res
  const b = await res.arrayBuffer(), a = +m[1], z = Math.min(m[2] ? +m[2] : b.byteLength - 1, b.byteLength - 1)
  if (a > z) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${b.byteLength}` } })
  return new Response(b.slice(a, z + 1), { status: 206, headers: { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Content-Length': String(z - a + 1), 'Content-Range': `bytes ${a}-${z}/${b.byteLength}` } })
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|auth)\//.test(u.pathname)) return
  if (u.pathname.startsWith('/audio2/')) e.respondWith((async () => {
    const c = await caches.open(AUDIO), hit = await c.match(u.pathname)
    if (hit) return ranged(e.request, hit)
    const r = await fetch(u.pathname)
    if (r.status !== 200 || !(r.headers.get('content-type') || '').startsWith('audio')) return r.ok ? new Response(null, { status: 404 }) : r
    e.waitUntil(c.put(u.pathname, r.clone()).catch(() => {}))
    return ranged(e.request, r)
  })())
  else if (u.pathname.startsWith('/assets/')) e.respondWith((async () => {
    const c = await caches.open(SHELL), hit = await c.match(e.request)
    if (hit) return hit
    const r = await fetch(e.request); if (r.ok) e.waitUntil(c.put(e.request, r.clone())); return r
  })())
  else if (e.request.mode === 'navigate') e.respondWith((async () => {
    const c = await caches.open(SHELL)
    try { const r = await fetch(e.request); if (r.ok && u.pathname === '/') e.waitUntil(c.put('/', r.clone())); return r } catch { return (await c.match('/')) || Response.error() }
  })())
})

self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json() } catch {}
  e.waitUntil(self.registration.showNotification('Fieldwork', { body: d.body || 'Your next lesson takes ten minutes.', tag: d.tag || 'daily', icon: '/icon-192.png', data: { url: d.url || '/#/today' } }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const to = new URL(e.notification.data?.url || '/', location.origin)
  e.waitUntil((async () => { if (to.origin !== location.origin) return; const w = (await clients.matchAll({ type: 'window', includeUncontrolled: true }))[0]; if (w) { await w.focus(); return w.navigate(to.href).catch(() => {}) } return clients.openWindow(to.href) })())
})
