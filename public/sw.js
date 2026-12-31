/* 密令 PWA Service Worker：预缓存全部同源静态资源，离线可用；不缓存也不转发任何第三方请求。 */
const PRECACHE_FILES = /* __PRECACHE_MANIFEST__ */ ['index.html', 'manifest.webmanifest'];
const BUILD_ID = '__BUILD_ID__';
const CACHE_NAME = `miling-shell-${BUILD_ID}`;

function scoped(path) {
  return new URL(path, self.registration.scope).href;
}

function coreAssets() {
  return Array.from(new Set(PRECACHE_FILES.map((file) => scoped(file))));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(coreAssets()))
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
            .filter((key) => key.startsWith('miling-shell-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match(scoped('index.html'), { ignoreVary: true }).then(
        (cached) =>
          cached ||
          fetch(request)
            .then((response) => {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(scoped('index.html'), copy));
              return response;
            })
            .catch(() => caches.match(scoped('index.html'), { ignoreVary: true })),
      ),
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreVary: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
