// Service worker source. vite.config.ts fills in the two placeholders at build
// time and emits it as /sw.js; it is never registered in dev.
//
// It makes the app *open* without a connection. It never touches /api/*: list
// data and its offline edits live in localStorage (src/lib/bootCache.ts).
const VERSION = "__SW_VERSION__";
const PRECACHE = __SW_PRECACHE__;

const SHELL_CACHE = `grocery-shell-${VERSION}`;
const FONT_CACHE = "grocery-fonts-v1";
const NAVIGATION_TIMEOUT_MS = 4000;

self.addEventListener("install", (event) => {
  // No skipWaiting here: an open page keeps the worker whose cache holds its
  // own lazy chunks until the user picks "Yenile" (the message below).
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" })))),
  );
});

// The page's "Yenile" (src/lib/swUpdate.ts): take over now; the page reloads
// on controllerchange, so it never runs old chunks against the new cache.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("grocery-shell-") && k !== SHELL_CACHE)
            .map((k) => caches.delete(k)),
        ),
      ),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(font(event));
    return;
  }
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") event.respondWith(page(request));
  else if (PRECACHE.includes(url.pathname)) event.respondWith(precached(request, url.pathname));
});

// The network first, so a deploy shows up at once; the stored page when there is
// no connection or it is too weak to answer in time.
async function page(request) {
  const network = fetch(request);
  network.catch(() => {});
  const timeout = new Promise((_, reject) => setTimeout(reject, NAVIGATION_TIMEOUT_MS));
  try {
    return await Promise.race([network, timeout]);
  } catch {
    return (await (await caches.open(SHELL_CACHE)).match("/")) ?? network;
  }
}

async function precached(request, path) {
  return (await (await caches.open(SHELL_CACHE)).match(path)) ?? fetch(request);
}

// Stored copy at once, refreshed in the background. The stylesheet link blocks
// rendering, so on a weak connection waiting for it would hold a blank page.
async function font(event) {
  const cache = await caches.open(FONT_CACHE);
  const hit = await cache.match(event.request);
  const refresh = fetch(event.request).then((res) => {
    if (res.ok || res.type === "opaque") {
      const copy = res.clone();
      event.waitUntil(cache.put(event.request, copy));
    }
    return res;
  });
  if (!hit) return refresh;
  event.waitUntil(refresh.catch(() => {}));
  return hit;
}
