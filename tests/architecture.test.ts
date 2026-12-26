import { existsSync, globSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';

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
  shell: ['core', 'ui', 'render'],
  pages: ['core', 'ui', 'shell'],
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

  it('cada calculadora tiene los cuatro archivos del contrato', () => {
    const missing = calculators.flatMap((id) =>
      ['View.astro', 'client.ts', 'module.html'].filter((file) => !existsSync(join('src/calculators', id, file))).map((file) => `${id}/${file}`));
    expect(missing).toEqual([]);
  });
});

it('los tests esperan a fc.assert, que es asíncrono: sin ello un fallo no cuenta', () => {
  const loose = globSync('src/**/*.test.ts').filter((path) => /^\s*fc\.assert\(/m.test(read(path)));
  expect(loose).toEqual([]);
});

it('solo se usa pnpm: ningún comando npm o npx ni sus lockfiles', () => {
  const files = globSync(['package.json', '*.{md,ts,mjs}', 'docs/*.html', 'scripts/**/*', 'src/**/*.html', 'src-tauri/tauri.conf.json'])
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
  const files = [...globSync('docs/*.html'), ...globSync('src/calculators/*/module.html')];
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

  it('la versión visible coincide con el atributo', () => {
    for (const row of pages.get(resolve('docs/dependencies.html'))!.querySelectorAll('[data-version]')) {
      expect(row.children[1]!.textContent).toBe(row.getAttribute('data-version'));
    }
  });

  it('los ids son únicos en todo el proyecto y los enlaces existen', () => {
    const ids = [...pages.values()].flatMap((page) => [...page.querySelectorAll('[id]')].map((node) => node.id));
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    const broken: string[] = [];
    for (const [path, page] of pages) {
      for (const link of page.querySelectorAll('a[href]')) {
        const [file, id] = link.getAttribute('href')!.split('#') as [string, string?];
        const target = pages.get(file ? resolve(dirname(path), file) : path);
        if (!target || (id && !target.getElementById(id))) broken.push(`${path} → ${file}#${id}`);
      }
    }
    expect(broken).toEqual([]);
  });
});
