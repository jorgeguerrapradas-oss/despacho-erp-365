/*
 * Service worker del despacho.
 * Solo guarda en caché la "carcasa" de la aplicación (HTML, JS, CSS, iconos) para que abra rápido
 * y se pueda instalar. NUNCA guarda respuestas de /api: los datos personales de clientes y
 * trabajadores no se almacenan en el dispositivo (minimización y seguridad, arts. 5.1.c, 5.1.f y 32 RGPD).
 */
const VERSION = 'despacho-v1';
const CARCASA = ['/', '/sin-conexion.html', '/manifest.webmanifest', '/favicon.svg', '/icono-192.png', '/icono-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(CARCASA)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'saltar-espera') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // Datos: siempre a la red, sin caché
  if (url.pathname.startsWith('/api/')) return;

  // Navegación: red primero; si no hay conexión, la carcasa en caché o la página "sin conexión"
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copia = res.clone();
          caches.open(VERSION).then((c) => c.put('/', copia));
          return res;
        })
        .catch(async () => (await caches.match('/')) || (await caches.match('/sin-conexion.html'))),
    );
    return;
  }

  // Recursos con huella en el nombre (/assets/*) e iconos: caché primero
  if (url.pathname.startsWith('/assets/') || /\.(png|svg|webmanifest|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((enCache) => enCache || fetch(req).then((res) => {
        if (res.ok) { const copia = res.clone(); caches.open(VERSION).then((c) => c.put(req, copia)); }
        return res;
      })),
    );
  }
});
