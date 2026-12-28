import { existsSync, globSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { LANGS } from '../src/core/contracts';

const read = (path: string) => readFileSync(path, 'utf8');
const sources = globSync('src/**/*.{ts,astro}');
const calculators = globSync('src/calculators/*/manifest.ts').map((path) => basename(dirname(path)));

/** Módulo de cada archivo: core, ui, render, shell, pages o calculators/<id>. */
const moduleOf = (path: string) => path.split('/').slice(1, path.startsWith('src/calculators/') ? 3 : 2).join('/');

function importsOf(path: string): string[] {
  const specifiers = [...read(path).matchAll(/(?:from\s+|import\s+|import\()\s*'([^']+)'/g)].map((m) => m[1]!);
  return specifiers
    .filter((s) => s.startsWith('@/') || s.startsWith('.'))
    .map((s) => moduleOf(s.startsWith('@/') ? `src/${s.slice(2)}` : join(dirname(path), s)));
}

const allowed: Record<string, string[]> = {
  core: [],
  ui: ['core'],
  render: ['core'],
  sheets: ['core', 'ui'],
  shell: ['core', 'ui', 'render', 'sheets'],
  pages: ['core', 'ui', 'shell', 'sheets'],
};

describe('límites entre módulos', () => {
  it.each(sources)('%s', (path) => {
    const self = moduleOf(path);
    const permitted = [self, ...(self.startsWith('calculators/') ? ['core', 'ui'] : (allowed[self] ?? []))];
    expect(importsOf(path).filter((target) => !permitted.includes(target))).toEqual([]);
  });

  it('nadie nombra a una calculadora desde fuera de su carpeta', () => {
    const outside = [...sources, ...globSync('src/**/*.css')]
      .filter((path) => !path.startsWith('src/calculators/'));
    const mentions = outside.flatMap((path) =>
      calculators.filter((id) => new RegExp(`\\b${id}\\b`).test(read(path))).map((id) => `${path} → ${id}`));
    expect(mentions).toEqual([]);
  });

  it('ningún HTML lleva `style`: la CSP de la app instalada lo bloquea', () => {
    expect(sources.filter((path) => path.endsWith('.astro') && /\sstyle=/.test(read(path)))).toEqual([]);
  });

  it('cada calculadora tiene los archivos del contrato', () => {
    const missing = calculators.flatMap((id) =>
      ['View.astro', 'client.ts', 'module.html', 'i18n/es.ts', 'i18n/en.ts'].filter((file) => !existsSync(join('src/calculators', id, file))).map((file) => `${id}/${file}`));
    expect(missing).toEqual([]);
  });
});

it('cada texto existe, con los mismos huecos, en todos los idiomas', async () => {
  const folders = new Set(globSync('src/**/i18n/*.ts').filter((path) => !path.includes('.test.')).map(dirname));
  expect(folders.size).toBeGreaterThan(0);
  for (const folder of folders) {
    const shape = async (lang: string) => {
      const { default: words } = await import(/* @vite-ignore */ resolve(folder, `${lang}.ts`)) as { default: Record<string, string> };
      return Object.fromEntries(Object.entries(words).map(([key, text]) => [key, text.match(/\{\w+\}/g)?.sort() ?? []]));
    };
    expect(await shape('en'), folder).toEqual(await shape('es'));
  }
});

it('boot.js conoce los mismos idiomas que el contrato', () => {
  const listed = read('public/boot.js').match(/langs = \[(.*?)\]/)![1]!.match(/\w+/g);
  expect(listed).toEqual([...LANGS]);
});

it('la app instalada solo carga lo suyo, y de lo demás solo admite WebAssembly', () => {
  const { csp } = JSON.parse(read('src-tauri/tauri.conf.json')).app.security as { csp: string };
  const rules = Object.fromEntries(csp.split(';').map((rule) => { const [name, ...sources] = rule.trim().split(' '); return [name, sources]; }));
  // `wasm-unsafe-eval` compila WebAssembly; `unsafe-eval` y `unsafe-inline` ejecutarían texto como código.
  expect(rules).toEqual({
    'default-src': ["'self'"],
    'script-src': ["'self'", "'wasm-unsafe-eval'"],
    'img-src': ["'self'", 'data:'],
    'connect-src': ["'self'", 'ipc:', 'http://ipc.localhost'],
  });
});

it('los tests esperan a fc.assert, que es asíncrono: sin ello un fallo no cuenta', () => {
  const loose = globSync('src/**/*.test.ts').filter((path) => /^\s*fc\.assert\(/m.test(read(path)));
  expect(loose).toEqual([]);
});

it('solo se usa pnpm: ningún comando npm o npx ni sus lockfiles', () => {
  const files = globSync(['package.json', '.github/workflows/*.yml', '*.{md,ts,mjs}', 'docs/*.html', 'scripts/**/*', 'src/**/*.html', 'src-tauri/tauri.conf.json'])
    .filter((path) => /\.\w+$/.test(path) && path !== join('docs', 'index.html')); // index.html enuncia la regla
  expect(files.filter((path) => /\bnp[mx]\b/.test(read(path)))).toEqual([]);
  expect(globSync('{package-lock,npm-shrinkwrap}.json')).toEqual([]);
});

describe('documentación', () => {
  const load = (path: string) => {
    const { document } = new Window();
    document.write(read(path));
    return document;
  };
  const files = [...globSync('docs/*.html'), ...globSync('src/calculators/**/module.html')];
  const pages = new Map(files.map((path) => [resolve(path), load(path)]));
  const versions = (attribute: string) => Object.fromEntries(
    [...pages.get(resolve('docs/dependencies.html'))!.querySelectorAll(`[${attribute}]`)]
      .map((row) => [row.getAttribute(attribute), row.getAttribute('data-version')]));

  it('los paquetes coinciden con package.json', () => {
    const { dependencies = {}, devDependencies } = JSON.parse(read('package.json'));
    expect(versions('data-dep')).toEqual({ ...dependencies, ...devDependencies });
  });

  it('los crates coinciden con Cargo.toml', () => {
    const tables = read('src-tauri/Cargo.toml').split(/^\[/m).filter((t) => /^(build-)?dependencies\]/.test(t));
    const crates = tables.flatMap((t) => [...t.matchAll(/^([\w-]+)\s*=\s*(?:"|\{.*version\s*=\s*")([\d.]+)"/gm)].map((m) => [m[1], m[2]]));
    expect(versions('data-crate')).toEqual(Object.fromEntries(crates));
  });

  it('las acciones de GitHub van fijadas por identificador y coinciden con la documentación', () => {
    const uses = globSync('.github/workflows/*.yml').flatMap((path) => [...read(path).matchAll(/uses:\s*(\S+?)@(\S+)(?:\s*#\s*v(\S+))?/g)]);
    expect(uses.length).toBeGreaterThan(0);
    expect(uses.filter(([, , ref, version]) => !/^[0-9a-f]{40}$/.test(ref!) || !version).map(([line]) => line)).toEqual([]);
    expect(versions('data-action')).toEqual(Object.fromEntries(uses.map(([, name, , version]) => [name, version])));
  });

  it('las barras de Android llevan el fondo de cada tema', () => {
    const surfaces = [...read('src/ui/theme.css').matchAll(/--surface: (#\w{6})/g)].map((m) => m[1]!.toUpperCase());
    const android = ['values', 'values-night'].map((folder) => /astra_surface">(#\w{6})/.exec(read(`src-tauri/android/res/${folder}/astra.xml`))![1]);
    expect(android).toEqual(surfaces);
  });

  it('las ramas de trabajo no compilan: solo main', () => {
    const jobs = read('.github/workflows/tests.yml').split(/^  (?=[\w-]+:$)/m).filter((job) => job.includes('tauri build') || job.includes('tauri android build'));
    expect(jobs).toHaveLength(2);
    for (const job of jobs) expect(job).toMatch(/needs: version\n[^]*next-version\.mjs \$\{\{ needs\.version\.outputs\.number }}/); // con su número
    expect(read('.github/workflows/tests.yml')).toMatch(/^  version:\n.+\n    needs: tests\n    if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'$/m);
  });

  it('la web se comprueba y se publica cuando ha terminado Android, también en el emulador', () => {
    const job = read('.github/workflows/tests.yml').split(/^  (?=[\w-]+:$)/m).find((text) => text.includes('actions/deploy-pages'))!;
    expect(job).toMatch(/^    needs: \[android, android-emulator\]$/m);
    expect(job).not.toMatch(/^    if:/m); // con `always()` se publicaría aunque Android fallase
    expect(job).toMatch(/pnpm build:web && pnpm test:web[^]*actions\/deploy-pages/);
  });

  it('las descargas del README llevan a la última versión, y son los archivos que se publican', () => {
    const readme = read('README.md'), links = [...readme.matchAll(/releases\/latest\/download\/astra-calculator-([\w.-]+?)[)"]/g)].map((m) => m[1]!);
    const workflow = read('.github/workflows/tests.yml'), desktop = [...workflow.matchAll(/name=((?:linux|windows)\S+)/g)].map((m) => m[1]!);
    const phones = /for pair in (.+); do/.exec(workflow)![1]!.split(' ').map((pair) => `android-${pair.split(':')[1]}.apk`);
    expect([...new Set(links)].sort()).toEqual([...desktop, ...phones].sort());
    const { document } = new Window(); // la web, con su botón junto a los de descarga
    document.write(readme.split('\n## ')[0]!);
    expect(document.querySelectorAll('a[href="https://jason-devcode.github.io/astra-calculator/"] > img')).toHaveLength(1);
    expect(readme).not.toMatch(/releases\/download\/v/); // una versión fija se quedaría atrás
  });

  it('la versión visible coincide con el atributo', () => {
    for (const row of pages.get(resolve('docs/dependencies.html'))!.querySelectorAll('[data-version]')) {
      expect(row.children[1]!.textContent).toBe(row.getAttribute('data-version'));
    }
  });

  it('las páginas y secciones son pequeñas, para no leer de más', () => {
    const size = (text: string) => new TextEncoder().encode(text).length;
    const large = [...pages].flatMap(([path, page]) => [
      ...(size(read(path)) > 12_000 ? [path] : []),
      ...[...page.querySelectorAll('section:not(#rules)')].filter((node) => size(node.outerHTML) > 3_500).map((node) => `${path}#${node.id}`),
    ]);
    expect(large).toEqual([]);
  });

  it('los ids son únicos en todo el proyecto y los enlaces existen', () => {
    const ids = [...pages.values()].flatMap((page) => [...page.querySelectorAll('[id]')].map((node) => node.id));
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    const broken: string[] = [];
    for (const [path, page] of pages) {
      for (const link of page.querySelectorAll('a[href]')) {
        const href = link.getAttribute('href')!;
        if (href.startsWith('https://')) continue; // fuentes externas: los tests no usan la red
        const [file, id] = href.split('#') as [string, string?];
        const target = pages.get(file ? resolve(dirname(path), file) : path);
        if (!target || (id && !target.getElementById(id))) broken.push(`${path} → ${file}#${id}`);
      }
    }
    expect(broken).toEqual([]);
  });
});
