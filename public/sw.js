const CACHE_NAME = 'bloom-pwa-v13';
const OFFLINE_URL = '/offline.html';

const PRECACHE_ASSETS = [
  '/',
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/icon-maskable-512x512.png',
  '/icons/apple-touch-icon.png',
  '/icons/favicon-32x32.png',
  '/icons/icon.svg',
  '/icons/milanesa.png'
];

// Install: precache critical assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS);
    }).then(() => {
      return self.skipWaiting();
    })
  );
});

// Activate: clean up older caches and claim clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key.startsWith('bloom-pwa-') && key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => {
      return self.clients.claim();
    })
  );
});

// Fetch: Strategy based on request type
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Do NOT intercept non-GET, API calls, Supabase, Mercado Pago or WebSockets
  if (
    request.method !== 'GET' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/dashboard') ||
    url.pathname.startsWith('/cuenta') ||
    url.pathname.startsWith('/mi-pedido') ||
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('mercadopago.com') ||
    url.protocol === 'ws:' ||
    url.protocol === 'wss:'
  ) {
    return;
  }

  // Video/audio y pedidos con Range: el navegador los resuelve solo. Si el service worker los intercepta,
  // Safari en iPhone no reproduce el video (necesita respuestas 206 propias del servidor).
  if (
    request.headers.has('range') ||
    request.destination === 'video' ||
    request.destination === 'audio' ||
    url.pathname.startsWith('/videos/') ||
    /\.(mp4|webm|mov|m4v)$/i.test(url.pathname)
  ) {
    return;
  }

  // 1. Navigation requests (HTML pages) -> Network-First, fallback to offline.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const offline = await caches.match(OFFLINE_URL);
          return offline || new Response('Sin conexión', { status: 503, statusText: 'Offline' });
        })
    );
    return;
  }

  // 2. Static Next.js assets (_next/static), fonts, icons, images -> Stale-While-Revalidate / Cache-First
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/images/') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.ico')
  ) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        const fetchPromise = fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        }).catch(() => {
          // ignore static fetch failure if cached exists
        });

        return cachedResponse || fetchPromise;
      })
    );
    return;
  }

  // Default: Network with Cache fallback
  event.respondWith(
    fetch(request)
      .then((response) => {
        return response;
      })
      .catch(() => {
        return caches.match(request);
      })
  );
});


// Avisos del pedido
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title || 'Bloom', {
      body: data.body || 'Hay novedades de tu pedido',
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-192x192.png',
      tag: data.tag || 'bloom-pedido',
      renotify: true,
      requireInteraction: Boolean(data.requireInteraction),
      vibrate: [200, 100, 200],
      data: { url: data.url || '/mi-pedido' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/mi-pedido', self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      // Aviso del personal: se trae al frente la pestaña del panel que ya esté abierta (el aviso del pedido está ahí).
      if (target.pathname.startsWith('/dashboard')) {
        const panel = clients.find((c) => new URL(c.url).pathname.startsWith('/dashboard'));
        if (panel) return panel.focus();
      }
      const abierta = clients.find((c) => new URL(c.url).pathname === target.pathname);
      return abierta ? abierta.focus() : self.clients.openWindow(target.href);
    })
  );
});
