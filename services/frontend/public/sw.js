const CACHE_NAME = "truevoice-cache-v1";
const ASSETS_TO_CACHE = [
	"/",
	"/manifest.json",
	"/pcm-worklet.js",
	"/icons/icon-192.png",
	"/icons/icon-512.png"
];

// Install Event: cache static resources
self.addEventListener("install", (event) => {
	event.waitUntil(
		caches.open(CACHE_NAME).then((cache) => {
			log("Caching app shell and static assets...");
			return cache.addAll(ASSETS_TO_CACHE);
		}).then(() => self.skipWaiting())
	);
});

// Activate Event: clean old caches
self.addEventListener("activate", (event) => {
	event.waitUntil(
		caches.keys().then((keys) => {
			return Promise.all(
				keys.map((key) => {
					if (key !== CACHE_NAME) {
						log(`Removing old cache: ${key}`);
						return caches.delete(key);
					}
				})
			);
		}).then(() => self.clients.claim())
	);
});

// Fetch Event: Cache first / network fallback for static assets, network first for APIs
self.addEventListener("fetch", (event) => {
	const url = new URL(event.request.url);

	// Exclude API requests and WebSockets from caching
	if (url.pathname.startsWith("/api") || url.pathname.startsWith("/ws")) {
		return;
	}

	event.respondWith(
		caches.match(event.request).then((cachedResponse) => {
			if (cachedResponse) {
				return cachedResponse;
			}
			return fetch(event.request).then((networkResponse) => {
				// Don't cache dynamic pages or external calls
				if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== "basic") {
					return networkResponse;
				}
				const responseToCache = networkResponse.clone();
				caches.open(CACHE_NAME).then((cache) => {
					cache.put(event.request, responseToCache);
				});
				return networkResponse;
			}).catch(() => {
				// Fallback when offline
				if (event.request.mode === "navigate") {
					return caches.match("/");
				}
			});
		})
	);
});

function log(msg) {
	console.log(`[TrueVoice SW] ${msg}`);
}
