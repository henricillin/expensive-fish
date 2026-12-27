/* 改了任何 App 檔案都要把版本號加一，手機才會拿到新版。 */
const CACHE_VERSION = "expense-tracker-v16";

const FILES = [
  "./index.html",
  "./manifest.json",
  "./css/app.css",
  "./js/app.js",
  "./js/art.js",
  "./js/categories.js",
  "./js/currencies.js",
  "./js/db.js",
  "./js/expenses.js",
  "./js/exportImport.js",
  "./js/home.js",
  "./js/pie.js",
  "./js/records.js",
  "./js/settings.js",
  "./js/ui.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-192.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE_VERSION).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

/* 一律先用快取，訊號差的時候也能馬上打開。新版由 install 整批換上，不會新舊混用。 */
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const key = request.mode === "navigate" ? "./index.html" : request;
      return (await cache.match(key)) || fetch(request);
    })
  );
});
