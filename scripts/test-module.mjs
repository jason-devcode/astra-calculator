// pnpm test:module <nombre> — todos los tests de un módulo, y solo los suyos.
// El nombre es una carpeta de src/calculators/ o de src/: core, ui, render, shell…
import { spawn } from 'node:child_process';
import { existsSync, globSync } from 'node:fs';

const name = process.argv[2];
const folder = [`src/calculators/${name}`, `src/${name}`].find((path) => name && existsSync(path));
if (!folder || name === 'calculators') {
  const names = [...globSync('src/calculators/*'), ...globSync('src/*')].map((path) => path.split('/').at(-1)).filter((module) => module !== 'calculators');
  console.error(`Uso: pnpm test:module <módulo>\nMódulos: ${names.join(', ')}`);
  process.exit(1);
}

const run = (title, ...command) => new Promise((resolve) => {
  const output = [];
  const child = spawn('pnpm', ['exec', ...command]);
  child.stdout.on('data', (data) => output.push(data));
  child.stderr.on('data', (data) => output.push(data));
  child.on('close', (code) => {
    const text = Buffer.concat(output).toString();
    const summary = text.match(/Tests .*|\d+ passed.*|\d+ errors?/g)?.join(', ') ?? '';
    console.log(`${code ? '✗' : '✓'} ${title}  ${summary}`);
    if (code) console.log(text);
    resolve(code === 0);
  });
});

// `core` y `ui` son la base de todos: sus cambios se comprueban también en los tests de unidad de los demás.
const shared = name === 'core' || name === 'ui';
const tests = shared ? ['src', 'tests'] : [folder, 'tests/architecture'];
const results = await Promise.all([
  run('Tipos', 'astro', 'check'),
  run('Unidad, precisión y arquitectura', 'vitest', 'run', ...tests, '--exclude', '**/resources.test.ts'),
  globSync(`${folder}/**/*.e2e.ts`).length ? run('Integración en navegador', 'playwright', 'test', `${folder}/`, '--grep-invert', 'muy por debajo', '--reporter=line') : true,
]);
// Aparte: con la máquina ocupada, los tiempos no significan nada.
if (globSync(`${folder}/**/resources.test.ts`).length) results.push(await run('Memoria y rendimiento', 'vitest', 'run', `${folder}/tests/resources`));
if (results.includes(false)) process.exitCode = 1;
