/* Service worker de «Escríbelos todos»: funciona sin conexión.
   - Páginas: red primero (siempre la versión nueva) y copia local si no hay red.
   - Archivos propios (iconos, manifiesto): caché primero.
   - Imágenes, fuentes y scripts externos (sprites, tipografías, PeerJS): se guardan
     al verlos y se sirven al instante, actualizándose en segundo plano. */
const V = "escribelos-v1";
const SHELL = V + "-shell";
const RUNTIME = V + "-runtime";
const MAX_RUNTIME = 1500; // límite de elementos externos guardados
const PRECACHE = ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/favicon.svg"];

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(SHELL)
      .then(c => Promise.all(PRECACHE.map(u => c.add(new Request(u, { cache: "reload" })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith("escribelos-") && k !== SHELL && k !== RUNTIME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trim(cache) {
  const ks = await cache.keys();
  for (let i = 0; i < ks.length - MAX_RUNTIME; i++) await cache.delete(ks[i]);
}

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  const url = new URL(r.url);
  if (!/^https?:$/.test(url.protocol)) return;

  // Páginas: red primero, caché si no hay conexión
  if (r.mode === "navigate") {
    e.respondWith(
      fetch(r).then(res => {
        const copy = res.clone();
        caches.open(SHELL).then(c => c.put("index.html", copy));
        return res;
      }).catch(() => caches.match("index.html").then(m => m || caches.match("./")))
    );
    return;
  }

  // Archivos propios: caché primero
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.match(r).then(m => m || fetch(r).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(SHELL).then(c => c.put(r, copy)); }
        return res;
      }))
    );
    return;
  }

  // Externos (sprites, fuentes, scripts): guardar y actualizar en segundo plano
  if (["image", "font", "script", "style"].includes(r.destination)) {
    e.respondWith(
      caches.open(RUNTIME).then(async c => {
        const m = await c.match(r);
        const net = fetch(r).then(res => {
          if (res && (res.ok || res.type === "opaque")) { c.put(r, res.clone()).then(() => trim(c)); }
          return res;
        }).catch(() => m);
        return m || net;
      })
    );
  }
});
