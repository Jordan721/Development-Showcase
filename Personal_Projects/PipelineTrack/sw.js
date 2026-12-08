/* Versioned static shell only. Never cache private records or external API responses. */
importScripts('./offline-assets.js');
const PT_CACHE_PREFIX = 'pipelinetrack-shell-';
const PT_CACHE = PT_CACHE_PREFIX + self.PT_OFFLINE_VERSION;
const shellURLs = new Set(self.PT_OFFLINE_ASSETS.map(file => new URL(file, self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(PT_CACHE).then(cache => cache.addAll(self.PT_OFFLINE_ASSETS.map(file => new Request(new URL(file, self.registration.scope), { cache: 'reload' })))));
  // Updates wait for existing tabs to close, keeping each open page on one asset version.
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PT_CACHE_PREFIX) && key !== PT_CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  const isEntry = request.mode === 'navigate' && url.origin === scope.origin && (url.pathname === scope.pathname || url.pathname === new URL('index.html', scope).pathname);
  if (!isEntry && !shellURLs.has(url.href)) return;
  // Demo and hash routes use the same HTML, retaining the original URL in the browser.
  event.respondWith((async () => {
    const cache = await caches.open(PT_CACHE);
    const response = await cache.match(isEntry ? new URL('index.html', scope).href : request);
    return response || fetch(request);
  })());
});
