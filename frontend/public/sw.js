const TILE_CACHE = 'resqnet-map-tiles-v2';
const TILE_HOST_PATTERN = /tile\.openstreetmap\.org/;
const MAX_CACHED_TILES = 1500;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== TILE_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

async function enforceCacheLimit(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_CACHED_TILES) {
    const excess = keys.length - MAX_CACHED_TILES;
    for (let i = 0; i < excess; i += 1) {
      await cache.delete(keys[i]);
    }
  }
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (!TILE_HOST_PATTERN.test(event.request.url)) return;

  event.respondWith(
    caches.open(TILE_CACHE).then(async (cache) => {
      const cached = await cache.match(event.request);
      const networkFetch = fetch(event.request.url, { mode: 'cors' })
        .then(async (response) => {
          if (response && response.ok) {
            await cache.put(event.request, response.clone());
            await enforceCacheLimit(cache);
          }
          return response;
        })
        .catch(() => null);

      return cached || (await networkFetch) || new Response('', { status: 504 });
    })
  );
});
