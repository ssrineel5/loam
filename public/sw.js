// Big files never change name without a new cache version. Pages are fetched fresh, with the saved copy as a fallback.
const C = "loam-1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("loam-") && x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (e.request.mode === "navigate") { e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(C).then((x) => x.put("/", c)); } return r; }).catch(() => caches.match("/").then((r) => r ?? Response.error()))); return; }
  if (/^\/(m|p|assets)\//.test(u.pathname)) e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then((r) => { if (r.ok && r.status === 200) { const c = r.clone(); caches.open(C).then((x) => x.put(e.request, c)); } return r; })));
});
