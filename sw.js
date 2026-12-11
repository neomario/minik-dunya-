/* Minik Dünya — çevrimdışı çalışma */
const CORE = 'ob-core-v1';
const RT = 'ob-runtime-v1';
const CORE_FILES = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png", "./fonts/baloo-2-latin-600-normal.woff2", "./fonts/baloo-2-latin-700-normal.woff2", "./fonts/baloo-2-latin-800-normal.woff2", "./fonts/baloo-2-latin-ext-600-normal.woff2", "./fonts/baloo-2-latin-ext-700-normal.woff2", "./fonts/baloo-2-latin-ext-800-normal.woff2", "./fonts/fredoka-latin-500-normal.woff2", "./fonts/fredoka-latin-600-normal.woff2", "./fonts/fredoka-latin-700-normal.woff2", "./fonts/fredoka-latin-ext-500-normal.woff2", "./fonts/fredoka-latin-ext-600-normal.woff2", "./fonts/fredoka-latin-ext-700-normal.woff2", "./fonts/sniglet-latin-400-normal.woff2", "./fonts/sniglet-latin-800-normal.woff2", "./fonts/sniglet-latin-ext-400-normal.woff2", "./fonts/sniglet-latin-ext-800-normal.woff2", "./img/menu/animals.jpg", "./img/menu/balloon.jpg", "./img/menu/count.jpg", "./img/menu/memory.jpg", "./img/menu/paint.jpg", "./img/menu/pattern.jpg", "./img/menu/peek.jpg", "./img/menu/piano.jpg", "./img/menu/puzzle.jpg", "./img/menu/shapes.jpg", "./img/menu/size.jpg"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CORE).then((c) => c.addAll(CORE_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CORE && k !== RT).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  // sayfanın kendisi: önce internetten (güncellemeler gelsin), yoksa kayıtlı kopya
  if (r.mode === 'navigate' || r.url.endsWith('/index.html')) {
    e.respondWith(
      fetch(r)
        .then((res) => { const c = res.clone(); caches.open(CORE).then((x) => x.put('./index.html', c)); return res; })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }
  // resimler, yazı tipleri: önce kayıtlı kopya, yoksa indir ve sakla
  e.respondWith(
    caches.match(r, { ignoreSearch: true }).then((m) => m || fetch(r).then((res) => {
      if (res.ok) { const c = res.clone(); caches.open(RT).then((x) => x.put(r, c)); }
      return res;
    }))
  );
});
