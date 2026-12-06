// Strona zawsze z sieci (nic nie zostaje stare). Pamięć służy tylko wtedy, gdy sieci nie ma.
const CACHE = 'zakupy-strona';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return; // GitHub API przechodzi bez zmian
  e.respondWith((async () => {
    try {
      const res = await fetch(r.url, { cache: 'no-store' });
      if (res.ok) { const c = await caches.open(CACHE); await c.put(r, res.clone()); }
      return res;
    } catch (err) {
      const c = await caches.open(CACHE);
      return (await c.match(r)) || (r.mode === 'navigate' ? await c.match('./') : undefined) || Response.error();
    }
  })());
});
