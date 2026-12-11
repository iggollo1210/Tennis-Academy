// Service worker de «IG Tennis». Solo toca SUS PROPIOS archivos y SU PROPIA caché.
//  - Prefijo exclusivo "cobros-": al actualizar, solo borra versiones antiguas de este prefijo
//    (las otras apps de este mismo dominio no se ven afectadas).
//  - Solo guarda en caché GET del mismo dominio de esta app y de los módulos compartidos que usa.
//    Las peticiones a Supabase (otro dominio: login y datos) NO pasan por aquí ni se guardan nunca.
//  - Sin conexión: la pantalla principal solo se sirve como respaldo de una NAVEGACIÓN;
//    para cualquier otro recurso que falte se devuelve un error normal (no index.html).
const PREFIX = 'cobros-';
const VERSION = 'v7';
const CACHE = PREFIX + VERSION;
const SCOPE = self.registration.scope;            // carpeta de esta app
const ROOT = new URL('./', SCOPE).href;     // raíz del sitio de la academia
const SHARED = [ROOT + 'shared/', ROOT + 'data/common.js', ROOT + 'data/cobros.js'];
const OTHER_APPS = [ROOT + 'horas/', ROOT + 'finanzas/'];

function isOwn(url) {
  if (url.origin !== self.location.origin) return false;
  const h = url.href;
  if (h.startsWith(SCOPE) && !OTHER_APPS.some((o) => h.startsWith(o)) && !h.startsWith(ROOT + 'data/') && !h.startsWith(ROOT + 'shared/')) return true;
  return SHARED.some((p) => h.startsWith(p));
}

const PRECACHE = [SCOPE, SCOPE + 'index.html', SCOPE + 'manifest.webmanifest', SCOPE + 'icon-192.png', SCOPE + 'icon-512.png', SCOPE + 'apple-touch-icon.png', ROOT + 'shared/config.js', ROOT + 'shared/store.js', ROOT + 'shared/auth-ui.js', ROOT + 'shared/biometric-lock.js', ROOT + 'shared/supabase-client.js', ROOT + 'shared/vendor/supabase.js', ROOT + 'data/common.js', ROOT + 'data/cobros.js'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(PRECACHE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!isOwn(url)) return;                        // no interceptar nada ajeno (Supabase, otras apps...)
  e.respondWith((async () => {
    try {
      const res = await fetch(req, { cache: 'no-store' });
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { cacheName: CACHE });
      if (hit) return hit;
      if (req.mode === 'navigate') { const page = await caches.match(SCOPE + 'index.html', { cacheName: CACHE }); if (page) return page; }
      return Response.error();
    }
  })());
});
