// Deja la web guardada en el dispositivo para abrirla sin conexión.
// `pack.mjs` escribe delante VERSION, LIGHT y HEAVY: qué archivos hay y cuáles pesan.
const PREFIX = 'astra-calculator-', NAME = PREFIX + VERSION; // el dominio se comparte con otras webs del autor
const urlOf = (path) => new URL(path, registration.scope).href;
const heavy = new Set(HEAVY.map(urlOf));

/** Lo de `_astro/` lleva su huella en el nombre: si ya estaba en la versión anterior, no se vuelve a bajar. */
async function keep(cache, path) {
  const url = urlOf(path);
  if (await cache.match(url)) return;
  const response = (path.startsWith('_astro/') && await caches.match(url)) || await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  await cache.put(url, response);
}

async function install() {
  const cache = await caches.open(NAME);
  await Promise.all(LIGHT.map((path) => keep(cache, path)));
  for (const path of HEAVY) if (await caches.match(urlOf(path))) await keep(cache, path);
}

async function activate() {
  const old = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== NAME);
  await Promise.all(old.map((name) => caches.delete(name)));
  await clients.claim();
}

async function keepAll() {
  const cache = await caches.open(NAME);
  for (const path of HEAVY) await keep(cache, path);
}

async function answer(event) {
  const cache = await caches.open(NAME), { origin, pathname } = new URL(event.request.url);
  const url = event.request.mode === 'navigate' ? urlOf('index.html') : origin + pathname;
  const saved = await cache.match(url);
  if (saved) return saved;
  const response = await fetch(event.request);
  // Si no cabe, se usa igual: solo se queda sin guardar.
  if (response.ok && heavy.has(url)) event.waitUntil(cache.put(url, response.clone()).catch(() => {}));
  return response;
}

// Sin `skipWaiting`: la versión nueva entra al cerrar la app, para no mezclar archivos de dos versiones.
addEventListener('install', (event) => event.waitUntil(install()));
addEventListener('activate', (event) => event.waitUntil(activate()));
addEventListener('message', (event) => { if (event.data === 'keep-all') event.waitUntil(keepAll()); });
addEventListener('fetch', (event) => {
  if (event.request.method === 'GET' && event.request.url.startsWith(registration.scope)) event.respondWith(answer(event));
});
