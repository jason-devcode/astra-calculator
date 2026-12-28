// Comprueba en copias temporales que se puede añadir una calculadora y borrar cualquiera
// de las existentes tocando solo su carpeta, y que la app compilada funciona con la CSP de Tauri.
import { chromium } from '@playwright/test';
import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';

const run = promisify(execFile);
const root = resolve(import.meta.dirname, '..');
const skip = new Set(['node_modules', 'dist', 'dist-web', '.git', '.astro', 'src-tauri', 'test-results', 'playwright-report']);
/** Lo que las herramientas guardan dentro de node_modules mientras trabajan. */
const SCRATCH = new Set(['.astro', '.vite', '.vite-temp', '.vitest', '.vitest-cache', '.cache']);
const existing = readdirSync(join(root, 'src/calculators'));
const csp = JSON.parse(readFileSync(join(root, 'src-tauri/tauri.conf.json'), 'utf8')).app.security.csp;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

const browser = await chromium.launch({ channel: 'chrome' });

async function scenario(name, removed) {
  const dir = mkdtempSync(join(tmpdir(), 'astra-'));
  try {
    cpSync(root, dir, { recursive: true, filter: (path) => path === root || !skip.has(basename(path)) });
    // De lo nativo, solo lo que miran los tests: `target` y `gen` pesan gigas.
    for (const part of ['tauri.conf.json', 'Cargo.toml', 'android']) cpSync(join(root, 'src-tauri', part), join(dir, 'src-tauri', part), { recursive: true });
    // Los paquetes se comparten, pero no lo que Astro y Vite guardan entre ellos: dos copias a la vez se lo borrarían una a otra.
    mkdirSync(join(dir, 'node_modules'));
    for (const name of readdirSync(join(root, 'node_modules'))) if (!SCRATCH.has(name)) symlinkSync(join(root, 'node_modules', name), join(dir, 'node_modules', name));
    if (removed) rmSync(join(dir, 'src/calculators', removed), { recursive: true });
    await run('node', ['scripts/new-calculator.mjs', 'demo', 'Demo'], { cwd: dir });
    const bin = (tool) => join(dir, 'node_modules/.bin', tool);
    await run(bin('astro'), ['build'], { cwd: dir });
    // Son seis suites a la vez: en una máquina pequeña cada prueba tarda más.
    await run(bin('vitest'), ['run', '--exclude', '**/resources.test.ts', '--testTimeout', '30000'], { cwd: dir, maxBuffer: 1e8 });

    const expected = [...existing.filter((id) => id !== removed), 'demo'];
    const page = await browser.newPage({ locale: 'es-ES' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.route('http://astra.test/**', (route) => {
      const { pathname } = new URL(route.request().url());
      const file = join(dir, 'dist', pathname === '/' ? 'index.html' : pathname);
      return route.fulfill({ path: file, contentType: mime[extname(file)], headers: { 'content-security-policy': csp } });
    });
    await page.goto('http://astra.test/');
    const ids = await page.locator('[data-calculator]').evaluateAll((all) => all.map((el) => el.dataset.calculator));
    assert.deepEqual(ids.sort(), expected.sort());
    if (expected.length > 1) {
      await page.getByRole('button', { name: 'Cambiar de calculadora' }).first().click();
      await page.getByRole('link', { name: 'Demo' }).click();
    }
    await page.getByRole('button', { name: 'Sumar uno' }).click();
    assert.equal(await page.locator('[data-calculator=demo] output').textContent(), '1');
    assert.equal(await page.locator('main:visible').count(), 1);
    await page.getByRole('button', { name: /^Idioma:/ }).last().click();
    await page.getByRole('button', { name: 'Add one' }).waitFor();
    assert.deepEqual(errors, []);
    console.log(`✓ ${name}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

try {
  const results = await Promise.allSettled([
    scenario('añadir una calculadora', null),
    ...existing.map((id) => scenario(`borrar «${id}»`, id)),
  ]);
  for (const { reason } of results.filter((r) => r.status === 'rejected')) {
    console.error('✗', reason.message, reason.stdout ?? '');
    // El motivo, a la vista en la página de GitHub: sin cuenta no se puede leer el registro.
    const why = `${reason.message}\n${reason.stdout ?? ''}`.replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((line) => /×|Error|error|expected|ENOTEMPTY|Timeout|timed out/.test(line)).slice(0, 12).join('%0A');
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=Modularity::${why || reason.message}`);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
