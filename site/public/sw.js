// Γράφω service worker: оболонка застосунку працює без мережі.
// Дані з grapho-data (приватний репозиторій) кешує сам застосунок, сюди вони не потрапляють.
const SHELL = 'grapho-shell-v4';

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const c = await caches.open(SHELL);
      const r = await fetch('./', { cache: 'no-cache' });
      const html = await r.clone().text();
      await c.put('./', r);
      const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
      await Promise.all(assets.map((a) => c.add(a).catch(() => {})));
      self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('grapho-shell-') && k !== SHELL) await caches.delete(k);
      await self.clients.claim();
    })()
  );
});

const scope = new URL(self.registration.scope);
const rel = (url) => url.pathname.slice(scope.pathname.length);

async function networkFirst(req, key = req) {
  const c = await caches.open(SHELL);
  try {
    const r = await fetch(req, { cache: 'no-cache' });
    if (r.ok) c.put(key, r.clone());
    return r;
  } catch (err) {
    const hit = await c.match(key);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req) {
  const c = await caches.open(SHELL);
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) c.put(req, r.clone());
  return r;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (req.mode === 'navigate') return e.respondWith(networkFirst(req, './'));
  const path = rel(url);
  if (path.startsWith('assets/') || path.startsWith('icons/')) return e.respondWith(cacheFirst(req));
  e.respondWith(networkFirst(req));
});

// ---- Сповіщення з сервера Γράφω ----
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data && e.data.text() };
  }
  // Підтвердження серверу: сповіщення дійшло, дубль у Telegram не потрібен
  const ack = d.ack ? fetch('https://grapho.sdhnik.workers.dev/ack', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: d.ack }) }).catch(() => {}) : null;
  e.waitUntil(Promise.all([ack,
    self.registration.showNotification(d.title || 'Γράφω', {
      body: d.body || '',
      icon: './icons/icon-192.png',
      badge: './icons/badge-96.png',
      tag: d.tag || d.url || 'grapho',
      data: { url: d.url || '#/' },
    })
  ]));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL('./' + (e.notification.data?.url || '#/'), self.registration.scope).href;
  e.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of all) {
        if (c.url.startsWith(self.registration.scope)) {
          await c.focus();
          return c.navigate(target);
        }
      }
      return self.clients.openWindow(target);
    })()
  );
});
