// Comprueba la web ya compilada (`pnpm build:web`) como la usa la gente: se abre, se instala y se apaga el servidor.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { globSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';

const dist = resolve(import.meta.dirname, '../../dist-web');
const BASE = '/astra-calculator/'; // la dirección que le da GitHub Pages
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
const files = globSync('**/*', { cwd: dist }).filter((path) => statSync(join(dist, path)).isFile() && path !== 'sw.js');
const large = files.filter((path) => statSync(join(dist, path)).size > 1e6);

const missing = [], served = [];
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const path = pathname === BASE ? 'index.html' : pathname.slice(BASE.length);
  // Fuera de su carpeta no hay nada: una ruta que empiece por «/» falla aquí igual que publicada.
  if (!pathname.startsWith(BASE) || !(files.includes(path) || path === 'sw.js')) {
    missing.push(pathname);
    return response.writeHead(404).end();
  }
  served.push(path);
  response.writeHead(200, { 'content-type': mime[extname(path)] ?? 'application/octet-stream' }).end(readFileSync(join(dist, path)));
});
await new Promise((ready) => server.listen(0, 'localhost', ready));
const url = `http://localhost:${server.address().port}${BASE}`;
const browser = await chromium.launch({ channel: 'chrome' });

/** Abre todas las calculadoras, una a una. */
async function tour(page) {
  await page.goto(url);
  const ids = await page.locator('[data-calculator]').evaluateAll((all) => all.map((node) => node.dataset.calculator));
  assert.ok(ids.length > 0);
  for (const id of ids) {
    await page.evaluate((hash) => { location.hash = hash; }, id);
    await page.locator(`[data-calculator="${id}"][data-mounted]`).waitFor();
  }
}
const cached = (page) => page.evaluate(async () => {
  const keys = await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).keys()));
  return keys.flat().map((request) => request.url);
});
const until = async (what, done) => {
  for (let i = 0; i < 300; i++) { if (await done()) return; await new Promise((next) => setTimeout(next, 100)); }
  throw new Error(`No llegó a pasar: ${what}`);
};
const urlsOf = (paths) => paths.map((path) => new URL(path, url).href);

try {
  const context = await browser.newContext({ locale: 'es-ES' }), page = await context.newPage(), errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  // Lo que mira Safari al añadirla a la pantalla de inicio.
  await page.goto(url);
  const manifest = await page.evaluate(async () => {
    const { href } = document.querySelector('link[rel=manifest]'), data = await (await fetch(href)).json();
    return { ...data, start: new URL(data.start_url, href).href, icons: data.icons.map((icon) => ({ ...icon, src: new URL(icon.src, href).href })) };
  });
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start, url);
  const icons = [...manifest.icons, { src: await page.locator('link[rel=apple-touch-icon]').evaluate((link) => link.href), sizes: '180x180' }];
  for (const { src, sizes } of icons) {
    const width = await page.evaluate(async (from) => { const image = new Image(); image.src = from; await image.decode(); return image.naturalWidth; }, src);
    assert.equal(`${width}x${width}`, sizes, src);
  }
  console.log('✓ se puede instalar');

  // De visita, en el navegador, no se gastan los megas de los modelos.
  await until('guardar lo ligero', async () => (await cached(page)).length >= files.length - large.length);
  assert.deepEqual((await cached(page)).sort(), urlsOf(files.filter((path) => !large.includes(path))).sort());
  assert.deepEqual(served.filter((path) => large.includes(path)), []);
  console.log('✓ de visita solo baja lo ligero');

  // Instalada lo guarda todo.
  await context.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query) => (query === '(display-mode: standalone)' ? { ...real('all'), matches: true } : real(query));
  });
  await page.reload();
  await until('guardar también los modelos', async () => (await cached(page)).length === files.length);
  console.log('✓ instalada lo guarda todo');

  await new Promise((closed) => { server.close(closed); server.closeAllConnections(); });
  await tour(page);
  const broken = await page.evaluate(async (all) => {
    const results = await Promise.all(all.map(async (file) => [file, await fetch(file).then((response) => response.ok, () => false)]));
    return results.filter(([, ok]) => !ok).map(([file]) => file);
  }, urlsOf(files));
  assert.deepEqual(broken, []);
  assert.deepEqual(errors, []);
  assert.deepEqual(missing.filter((path) => path !== '/favicon.ico'), []);
  console.log('✓ sin conexión abre todas las calculadoras');
} finally {
  await browser.close();
  server.close();
}
