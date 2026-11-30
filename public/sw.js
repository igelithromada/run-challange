const CACHE_NAME = "lhota-shell-v10";
const SHELL_URLS = ["/offline.html", "/lhota-brand.svg"];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(SHELL_URLS);
    // The homepage is prerendered without a session. The Firebase client
    // restores the signed-in user before opening that user's local draft.
    const home = await fetch("/", { credentials: "omit", cache: "reload" });
    if (!home.ok || home.redirected || !home.headers.get("content-type")?.includes("text/html")) return;
    const html = await home.clone().text();
    const assets = [...html.matchAll(/(?:src|href)="(\/(?:_next\/static|install)\/[^"]+)"/g)].map(match => match[1].replace(/&amp;/g, "&"));
    await cache.addAll([...new Set(assets)]);
    await cache.put("/", home);
  })());
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("lhota-shell-") && key !== CACHE_NAME).map(key => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname === "/lhota-brand.svg") {
    event.respondWith(fetch(request).then(async response => {
      if (response.ok) await (await caches.open(CACHE_NAME)).put(request, response.clone());
      return response;
    }).catch(() => caches.match(request)));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/install/")) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }))
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      if (url.pathname === "/") {
        const home = await cache.match("/");
        if (home) return home;
      }
      return await cache.match("/offline.html") || Response.error();
    }));
  }
});


self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch {}
  event.waitUntil(self.registration.showNotification(data.title || "Dolní Lhota v pohybu", {
    body: data.body || "",
    icon: "/lhota-icon-192.png",
    badge: "/lhota-brand.svg",
    tag: data.tag || "trainer-plan",
    data: { url: data.url || "/trainer" }
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = event.notification?.data?.url || "/trainer";
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if ("focus" in client) {
        client.navigate(url);
        return client.focus();
      }
    }
    return clients.openWindow(url);
  }));
});
