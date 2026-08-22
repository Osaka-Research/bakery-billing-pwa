importScripts("version.js"); // defines APP_VERSION

const CACHE_NAME = `bakery-billing-${APP_VERSION}`;
const ASSETS = ["./", "./index.html", "./manifest.json", "./icon.svg", "./version.js", "./items.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // version.js and index.html decide whether a new version exists at all, so
  // they must never be served stale from cache -- network-first, cache as a
  // fallback only if the network is unreachable (offline support).
  if (url.pathname.endsWith("version.js") || url.pathname.endsWith("index.html") || url.pathname.endsWith("/")) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          return res;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
