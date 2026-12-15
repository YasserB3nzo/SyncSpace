
const CACHE_PREFIX = "syncspace-";
const VERSION = CACHE_PREFIX + "v3";
const APP_SHELL = ["/", "/index.html", "/syncspace-logo.svg", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];
const OFFLINE_HTML =
  "<!doctype html><meta charset='utf-8'><title>Offline — SyncSpace</title><p>You are offline. Reconnect and reload to continue.</p>";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .catch(() => {})
      .then(() => self.clients.claim())
  );
});

async function save(request, response) {
  if (response.ok) {
    try {
      const cache = await caches.open(VERSION);
      await cache.put(request, response.clone());
    } catch {
      // Cache Storage may be unavailable or restricted in private browsing mode.
    }
  }
  return response;
}

async function matchCache(request) {
  try {
    return await caches.match(request, { cacheName: VERSION });
  } catch {
    return undefined;
  }
}

async function offlineFallback(request, cacheKey) {
  const cached = await matchCache(cacheKey);
  if (cached) return cached;
  if (request.mode === "navigate") {
    const root = await matchCache("/");
    if (root) return root;
    return new Response(OFFLINE_HTML, {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
  return Response.error();
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin || /^\/(api|ws|neko)(\/|$)/.test(url.pathname)) return;

  const cacheKey = request.mode === "navigate" ? "/index.html" : request;
  const fetchAndCache = () => fetch(request).then((response) => save(cacheKey, response));
  if (request.mode !== "navigate" && url.pathname.startsWith("/assets/")) {
    event.respondWith(
      matchCache(cacheKey).then((cached) => cached || fetchAndCache().catch(() => Response.error()))
    );
  } else {
    event.respondWith(fetchAndCache().catch(() => offlineFallback(request, cacheKey)));
  }
});
