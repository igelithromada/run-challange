const CACHE_NAME = "lhota-shell-v17";
const SHELL_URLS = ["/offline.html", "/lhota-brand.svg"];
const PUBLIC_SHELLS = new Set(["/", "/app"]);
const SHELL_REFRESH_MS = 5 * 60 * 1000;
const refreshedAt = new Map();
const refreshing = new Map();
const shellFetch = (url, options) => fetch(url, {
  ...options,
  ...(typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
    ? { signal: AbortSignal.timeout(15000) } : {})
});

function refreshShell(path, force = false) {
  if (!PUBLIC_SHELLS.has(path)) return Promise.resolve();
  if (refreshing.has(path)) return refreshing.get(path);
  if (!force && Date.now() - (refreshedAt.get(path) || 0) < SHELL_REFRESH_MS) return Promise.resolve();
  const task = (async () => {
    refreshedAt.set(path, Date.now());
    // Fetch an anonymous, public shell. Never cache authenticated HTML, API
    // responses, tokens, private data or a redirect to a sign-in screen.
    const response = await shellFetch(path, { credentials: "omit", cache: "no-cache" });
    if (!response.ok || response.redirected || !response.headers.get("content-type")?.includes("text/html")) return;
    const html = await response.clone().text();
    const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/(?:_next\/static|install)\/[^"]+)"/g)].map(match => match[1].replace(/&amp;/g, "&")))];
    const cache = await caches.open(CACHE_NAME);
    // Keep an older usable shell until every referenced asset is available.
    // Avoid downloading immutable chunks that are already cached.
    await Promise.all(assets.map(async asset => {
      if (await cache.match(asset)) return;
      const previous = await caches.match(asset);
      if (previous) { await cache.put(asset, previous); return; }
      const result = await shellFetch(asset, { credentials: "omit" });
      if (!result.ok || result.redirected) throw new Error("Shell asset unavailable");
      await cache.put(asset, result);
    }));
    await cache.put(path, response);
  })().catch(() => { /* Preserve last usable shell; retry after next interval. */ }).finally(() => refreshing.delete(path));
  refreshing.set(path, task);
  return task;
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // A temporary missing file must not prevent a new worker from installing.
    await Promise.allSettled(SHELL_URLS.map(async path => {
      const response = await shellFetch(path, { credentials: "omit", cache: "reload" });
      if (response.ok && !response.redirected) await cache.put(path, response);
    }));
    await Promise.all([...PUBLIC_SHELLS].map(path => refreshShell(path, true)));
    // Do not reload or navigate existing windows (especially a GPS recording).
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter(key => key.startsWith("lhota-shell-") && key !== CACHE_NAME);
    old.sort((a,b) => Number(b.split("-v").pop()) - Number(a.split("-v").pop()));
    const current = await caches.open(CACHE_NAME);
    // Keep the previous two versions while existing tabs may need them. If
    // the anonymous shell refresh failed, also retain the last usable shell.
    const keep = new Set(old.slice(0,2));
    for (const path of PUBLIC_SHELLS) {
      if (await current.match(path)) continue;
      for (const key of old) if (await (await caches.open(key)).match(path)) { keep.add(key); break; }
    }
    await Promise.all(old.filter(key=>!keep.has(key)).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});

async function cachedNavigation(path) {
  try {
  if (PUBLIC_SHELLS.has(path)) {
    const current = await (await caches.open(CACHE_NAME)).match(path);
    if (current) return current;
    // Search newest first so a partial worker installation can recover.
    const old = (await caches.keys()).filter(key=>key.startsWith("lhota-shell-")&&key!==CACHE_NAME)
      .sort((a,b)=>Number(b.split("-v").pop())-Number(a.split("-v").pop()));
    for (const key of old) {
      const cached=await (await caches.open(key)).match(path);
      if (cached) return cached;
    }
  }
  const offline = await caches.match("/offline.html");
  if (offline) return offline;
  } catch { /* Storage can be unavailable or evicted. */ }
  return new Response("Bez připojení. Otevři aplikaci znovu po obnovení internetu.", {status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
}

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname === "/lhota-brand.svg") {
    event.respondWith(fetch(request).then(async response => {
      if (response.ok) await caches.open(CACHE_NAME).then(cache=>cache.put(request,response.clone())).catch(()=>{});
      return response;
    }).catch(async () => await caches.match(request) || Response.error()));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/install/")) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {}));
      }
      return response;
    })));
    return;
  }
  if (request.mode === "navigate") {
    const online = fetch(request);
    event.respondWith(online.then(response => {
      // A server outage can still show the last public shell; never turn
      // authentication errors or missing protected pages into cached content.
      return response.status >= 500 ? cachedNavigation(url.pathname) : response;
    }).catch(() => cachedNavigation(url.pathname)));
    if (PUBLIC_SHELLS.has(url.pathname)) {
      event.waitUntil(online.then(response=>response.ok&&!response.redirected?refreshShell(url.pathname):undefined).catch(()=>{}));
    }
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

