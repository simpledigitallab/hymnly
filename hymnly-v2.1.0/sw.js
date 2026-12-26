const CACHE_PREFIX = "hymnly-shell-";
const CACHE_NAME = `${CACHE_PREFIX}__RELEASE_VERSION__`;
const shellPaths = [
  "./",
  "./index.html",
  "./styles.css",
  "./config.js",
  "./manifest.webmanifest",
  "./icons/hymnly.svg",
  "./icons/apple-touch-icon.png",
  "./src/app.mjs",
  "./src/catalog.mjs",
  "./src/cloud.mjs",
  "./src/online-search.mjs",
  "./src/personal-library.mjs",
  "./src/sources/index.mjs",
  "./src/public-catalog.mjs",
  "./data/public-hymns.json",
  "./src/updates.mjs",
];
const shellUrls = new Set(shellPaths.map((path) => new URL(path, self.registration.scope).href));
const appUrl = new URL("./", self.registration.scope);
const indexUrl = new URL("./index.html", self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(shellPaths.map((path) => new Request(new URL(path, self.registration.scope), { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== appUrl.origin) return;

  const isAppNavigation = request.mode === "navigate" &&
    (url.pathname === appUrl.pathname || url.pathname === new URL(indexUrl).pathname);
  if (!isAppNavigation && (url.search || !shellUrls.has(url.href))) return;
  const cachedUrl = isAppNavigation ? indexUrl : url.href;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(cachedUrl)) || fetch(request);
  })());
});
