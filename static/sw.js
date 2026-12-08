const CACHE = "airdrop-v2";
const OFFLINE_URL = "/static/offline.html";

self.addEventListener("install", e => {
    e.waitUntil(caches.open(CACHE).then(c => c.add(OFFLINE_URL)));
    self.skipWaiting();
});

self.addEventListener("activate", e => {
    e.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

// Network first. Only page loads get the offline fallback; JS/CSS always come fresh.
self.addEventListener("fetch", e => {
    if (e.request.mode !== "navigate") return;
    e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE_URL)));
});