// MakerVault Mobile offline support: the app's own files are kept on the phone, so it opens with no connection.
// Google sign-in and Google Drive always go to the network (never stored here).
const CACHE = "makervault-mobile-v22";
const FILES = ["./", "index.html", "app.css", "config.js", "sync-tables.js", "engine.js", "bambu-colours.js", "brand-colours.js", "store.js", "drive.js", "app.js", "check.js", "supplyscan.js", "zxing.min.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "home.html", "privacy.html", "site.css"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Network first (so updates arrive), the kept copy when offline.
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => { const copy = r.clone(); if (r.ok) caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
});
