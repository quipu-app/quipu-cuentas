// ===== Quipu Cuentas: modo sin conexión =====
// Guarda la app en el celu o la compu para que abra sin internet.
// Cuando hay internet, siempre baja lo último del repo y actualiza lo guardado.

// Subí este número cuando publiques una versión nueva
const CACHE_NAME = 'quipu-cuentas-v1.0.13';

// Archivos propios que se guardan apenas se abre la app
const ARCHIVOS_APP = [
  './',
  './index.html',
  './manifest.json',
  './img/carcasa-celu.png',
  './img/placa-estudio.png',
  './img/icono-192.png',
  './img/icono-512.png',
  './js/iconos.js',
  './js/datos.js',
  './js/cargar.js',
  './js/cuentas.js',
  './js/tablero.js',
  './js/metas.js',
  './js/presupuesto.js',
  './js/cierre.js',
  './js/ajustes.js',
  './js/importar.js',
  './js/compartidas.js',
  './js/nube.js'
];

// Sitios externos que también se guardan: la librería de Excel y la tipografía
const EXTERNOS = ['cdn.sheetjs.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

// Al instalar: guarda los archivos (si falta alguno, sigue con los demás)
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(ARCHIVOS_APP.map((archivo) => cache.add(archivo).catch(() => {})))
    )
  );
});

// Al activar: borra versiones viejas
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((claves) =>
      Promise.all(claves.map((clave) => clave !== CACHE_NAME && caches.delete(clave)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Excel y tipografía: si ya están guardados se usan; si no, se bajan y se guardan
  if (EXTERNOS.includes(url.hostname)) {
    event.respondWith(
      caches.match(event.request).then((guardado) => guardado ||
        fetch(event.request).then((resp) => {
          const copia = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copia));
          return resp;
        }))
    );
    return;
  }

  // Lo demás de afuera (por ejemplo Google Drive, más adelante) va directo a internet
  if (url.origin !== self.location.origin) return;

  // Archivos propios: siempre le pregunta a GitHub si hay algo nuevo; sin conexión, usa lo guardado
  event.respondWith(
    fetch(event.request.url, { cache: 'no-cache' })
      .then((resp) => {
        if (resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copia));
        }
        return resp;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })
        .then((guardado) => guardado ||
          (event.request.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});
