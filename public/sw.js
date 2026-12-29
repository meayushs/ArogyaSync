/* ArogyaSync Offline-First Service Worker (shell + static assets ONLY — never caches /api/ or /e/ tokens). */
const SHELL_CACHE = "arogyasync-shell-v1";
const PRECACHE = ["/", "/manifest.webmanifest", "/favicon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("arogyasync-shell-") && k !== SHELL_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_PRIVATE_CACHES") {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.startsWith("arogyasync-data-"))
              .map((k) => caches.delete(k)),
          ),
        ),
    );
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // NEVER cache API responses, server functions, auth routes, or public emergency/snapshot tokens.
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_serverFn/") ||
    url.pathname.startsWith("/e/") ||
    url.pathname.startsWith("/auth")
  ) {
    return;
  }

  // Static versioned assets: cache-first for fast offline boot.
  if (url.pathname.startsWith("/assets/") || url.pathname === "/favicon.svg" || url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok && res.type === "basic") {
            const copy = res.clone();
            void caches.open(SHELL_CACHE).then((c) => c.put(req, copy).catch(() => undefined));
          }
          return res;
        });
      }),
    );
    return;
  }

  // App navigation: network-first with cached shell fallback for Airplane Mode.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === "basic") {
            const copy = res.clone();
            void caches.open(SHELL_CACHE).then((c) => c.put("/", copy).catch(() => undefined));
          }
          return res;
        })
        .catch(() => caches.match("/").then((cached) => cached || new Response("Offline — please reconnect to load ArogyaSync.", { status: 503, headers: { "Content-Type": "text/plain" } }))),
    );
  }
});
