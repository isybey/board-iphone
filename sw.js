// Tiene una copia dell'app sul telefono, così si apre anche senza internet.
// Con la rete prende sempre i file nuovi; senza, usa la copia. I dati non passano da qui.
const COPIA = 'board-iphone-1';
const FILE = ['./', 'index.html', 'stile.css', 'nucleo.js', 'dati-finti.js', 'app.js', 'manifest.webmanifest', 'board.svg', 'apple-touch-icon.png',
  'inter-latin-400-normal.woff2', 'inter-latin-500-normal.woff2', 'inter-latin-600-normal.woff2', 'jetbrains-mono-latin-500-normal.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(COPIA).then((c) => c.addAll(FILE.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Solo le copie di Board: sullo stesso indirizzo c'è anche Arceus.
  e.waitUntil(caches.keys()
    .then((nomi) => Promise.all(nomi.filter((n) => n.startsWith('board-iphone-') && n !== COPIA).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const copia = await caches.open(COPIA);
    try {
      const r = await fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
      if (r.ok) await copia.put(e.request, r.clone());
      return r;
    } catch {
      return (await copia.match(e.request, { ignoreSearch: true })) || Response.error();
    }
  })());
});
