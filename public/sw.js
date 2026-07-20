// Minimal service worker for PWA installability (required for TWA / "Add to Home Screen").
// This app is force-dynamic with server-side auth, so we deliberately do NOT cache
// navigations, API responses, or any authenticated content. We only precache the
// static app icons and pass everything else straight through to the network.

const CACHE = 'recetas-static-v1';
const STATIC_ASSETS = [
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
  '/favicon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(STATIC_ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only ever serve GETs for our known static icons from cache; never touch
  // navigations, API calls, auth, or anything cross-origin.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin === self.location.origin && STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request))
    );
  }
  // Everything else: fall through to the network (default browser behavior).
});
