const CACHE_NAME = 'post-editorial-shell-v1.1.0-beta.1';
const APP_SHELL_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never cache API calls (live research, BYOK inference, health probes)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/', clone));
          return response;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(async (cached) => {
      const cachedIsHtml =
        cached?.headers?.get('content-type')?.toLowerCase().includes('text/html') ??
        false;
      const validCached = cached && !cachedIsHtml ? cached : undefined;
      if (cached && cachedIsHtml) {
        caches.open(CACHE_NAME).then((cache) => cache.delete(request)).catch(() => undefined);
      }

      const networkFetch = fetch(request)
        .then((response) => {
          const contentType =
            response.headers.get('content-type')?.toLowerCase() ?? '';
          if (
            response.ok &&
            response.type === 'basic' &&
            !contentType.includes('text/html')
          ) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => validCached || Response.error());

      return validCached || networkFetch;
    }),
  );
});
