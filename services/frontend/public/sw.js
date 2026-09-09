const CACHE_NAME = "vitalvoice-cache-v1";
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
	// Only handle GET requests (caching POST, PUT, DELETE, etc. is not supported by Cache API)
	if (event.request.method !== "GET") {
		return;
	}

	const url = new URL(event.request.url);

	// Only handle HTTP and HTTPS requests to ignore browser extensions, data URLs, etc.
	if (url.protocol !== "http:" && url.protocol !== "https:") {
		return;
	}

	// Exclude API requests, WebSockets, dev hot-reloads, and webpack HMR from caching
	if (
		url.pathname.startsWith("/api") || 
		url.pathname.startsWith("/ws") ||
		url.pathname.includes("webpack-hmr") ||
		url.pathname.includes("hot-update")
	) {
		return;
	}

	// Network First strategy for main document navigations to avoid build hash mismatches (blank page bugs)
	if (event.request.mode === "navigate" || url.pathname === "/") {
		event.respondWith(
			fetch(event.request)
				.then((networkResponse) => {
					if (networkResponse && networkResponse.status === 200) {
						const responseToCache = networkResponse.clone();
						caches.open(CACHE_NAME).then((cache) => {
							cache.put(event.request, responseToCache);
						});
					}
					return networkResponse;
				})
				.catch(() => {
					return caches.match(event.request);
				})
		);
		return;
	}

	// Cache First strategy for images, icons, and local static scripts
	event.respondWith(
		caches.match(event.request).then((cachedResponse) => {
			if (cachedResponse) {
				return cachedResponse;
			}
			return fetch(event.request).then((networkResponse) => {
				// Don't cache dynamic pages, non-200, or external calls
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
	console.log(`[VITALVOICE SW] ${msg}`);
}

// Push Notification Event: handles background notifications
self.addEventListener("push", (event) => {
	log("Push notification received");
	let data = { title: "🚨 Emergency Notification", body: "New urgent alert from VITALVOICE" };
	if (event.data) {
		try {
			data = event.data.json();
		} catch (e) {
			data.body = event.data.text();
		}
	}

	const options = {
		body: data.body || data.message || "Emergency notification received",
		icon: "/icons/icon-192.png",
		badge: "/icons/icon-192.png",
		vibrate: [200, 100, 200, 100, 400],
		tag: data.tag || "emergency-alert",
		renotify: true,
		data: {
			url: data.url || "/dashboard"
		}
	};

	event.waitUntil(self.registration.showNotification(data.title || "VITALVOICE Alert", options));
});

// Notification Click Event: focus or open dashboard
self.addEventListener("notificationclick", (event) => {
	log("Notification clicked");
	event.notification.close();

	const targetUrl = (event.notification.data && event.notification.data.url) || "/dashboard";

	event.waitUntil(
		clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
			for (let i = 0; i < windowClients.length; i++) {
				const client = windowClients[i];
				if (client.url.includes("/dashboard") && "focus" in client) {
					return client.focus();
				}
			}
			if (clients.openWindow) {
				return clients.openWindow(targetUrl);
			}
		})
	);
});

