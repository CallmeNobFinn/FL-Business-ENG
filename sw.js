const CACHE = "business-travel-english-v11";
const ASSETS = ["./", "./index.html", "./styles.css", "./app.js?v=10", "./data/lessons.js", "./data/lessons-day-2-3.js", "./data/lessons-day-4-8.js", "./data/glossary.js", "./manifest.webmanifest"];
self.addEventListener("install", (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener("activate", (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (event) => event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request))));
