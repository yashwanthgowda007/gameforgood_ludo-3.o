const cacheName = 'ludo3-offline-v1'
const worker = /** @type {ServiceWorkerGlobalScope & typeof self} */ (self)
const scope = new URL(worker.registration.scope)
function gameResource(url) {
  return url.origin === scope.origin && (
    url.pathname.startsWith(scope.pathname + 'assets/') ||
    ['script.js', 'style.css', 'index.html', ''].some((file) => url.pathname === scope.pathname + file)
  )
}
worker.addEventListener('install', (event) => event.waitUntil(worker.skipWaiting()))
worker.addEventListener('activate', (event) => event.waitUntil(worker.clients.claim()))
worker.addEventListener('message', (event) => {
  if (event.data?.type !== 'cache-game' || !Array.isArray(event.data.files)) return
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName)
      const files = event.data.files.filter((path) => typeof path === 'string' && gameResource(new URL(path, scope)))
      await cache.addAll(files)
      await cache.add(scope.href)
    })().catch(() => {
      // A refresh while offline can still use the last cached game.
    }),
  )
})
worker.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== location.origin) return
  if (!gameResource(url)) return
  event.respondWith(
    fetch(event.request).catch(async () => {
      const cache = await caches.open(cacheName)
      return (await cache.match(event.request)) || Response.error()
    }),
  )
})
