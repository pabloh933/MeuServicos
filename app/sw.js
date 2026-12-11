/* Guarda o app no aparelho para abrir sem internet. Ao mudar qualquer arquivo, troque VERSION. */
const VERSION = 'ms-20261207a';
const PREFIX = 'ms-';
const FILES = ["index.html", "sync.js", "manifest.webmanifest", "fonts/geist.woff2", "fonts/geist-mono.woff2", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png"];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll([...FILES, 'config.js'].map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Avisos enviados pelo servidor (Web Push). O texto já chega pronto.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch (_) {}
  e.waitUntil(self.registration.showNotification(d.title || 'Meu Serviço', { body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: d.tag || 'ms-aviso', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { const c = cs.find(w => 'focus' in w); return c ? c.focus() : self.clients.openWindow((e.notification.data || {}).url || './'); }));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const page = e.request.mode === 'navigate';
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(page ? 'index.html' : e.request, { ignoreSearch: true });
    if (hit && !u.pathname.endsWith('/config.js')) return hit;
    // config.js: abre já com a cópia guardada e atualiza para a próxima vez.
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok && hit) c.put(e.request, r.clone()); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});
