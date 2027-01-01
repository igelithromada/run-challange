const CACHE_NAME = "lhota-shell-v15";
const SHELL_URLS = ["/offline.html", "/lhota-brand.svg"];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(SHELL_URLS);
    // The homepage is prerendered without a session. The Firebase client
    // restores the signed-in user before opening that user's local draft.
    for (const path of ["/", "/app"]) {
      const home = await fetch(path, { credentials: "omit", cache: "reload" });
      if (!home.ok || home.redirected || !home.headers.get("content-type")?.includes("text/html")) continue;
      const html = await home.clone().text();
      const assets = [...html.matchAll(/(?:src|href)="(\/(?:_next\/static|install)\/[^"]+)"/g)].map(match => match[1].replace(/&amp;/g, "&"));
      await cache.addAll([...new Set(assets)]);
      await cache.put(path, home);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const old = keys.filter(key => key.startsWith("lhota-shell-") && key !== CACHE_NAME);
      // Keep one previous shell for tabs still running the preceding release.
      old.sort((a,b) => Number(b.split("-v").pop()) - Number(a.split("-v").pop()));
      await Promise.all(old.slice(1).map(key => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname === "/lhota-brand.svg") {
    event.respondWith(fetch(request).then(async response => {
      if (response.ok) await (await caches.open(CACHE_NAME)).put(request, response.clone());
      return response;
    }).catch(async () => await caches.match(request) || Response.error()));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/install/")) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {}));
        }
        return response;
      }))
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      if (url.pathname === "/" || url.pathname === "/app") {
        const home = await cache.match(url.pathname);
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
  let url = "/trainer";
  try { const destination = new URL(event.notification?.data?.url || url, self.location.origin); if (destination.origin === self.location.origin) url = destination.pathname + destination.search + destination.hash; } catch {}
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if ("focus" in client) {
        return client.navigate(url).then(navigated => (navigated || client).focus());
      }
    }
    return clients.openWindow(url);
  }));
});

