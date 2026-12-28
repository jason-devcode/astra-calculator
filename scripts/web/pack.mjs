// Escribe `sw.js` en la web compilada, con la lista de sus archivos.
import { createHash } from 'node:crypto';
import { globSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dist = resolve(import.meta.dirname, '../../dist-web');
const HEAVY = 1e6; // bytes: por encima están los modelos de escritura a mano y lo que los ejecuta
const worker = readFileSync(join(import.meta.dirname, 'sw.js'), 'utf8');

const files = globSync('**/*', { cwd: dist }).map((path) => path.replaceAll('\\', '/')).filter((path) => path !== 'sw.js' && statSync(join(dist, path)).isFile()).sort();
const hash = createHash('sha256').update(worker);
for (const path of files) hash.update(path).update(readFileSync(join(dist, path)));
const isHeavy = (path) => statSync(join(dist, path)).size > HEAVY;
const values = { VERSION: hash.digest('hex').slice(0, 12), LIGHT: files.filter((path) => !isHeavy(path)), HEAVY: files.filter(isHeavy) };

writeFileSync(join(dist, 'sw.js'), Object.entries(values).map(([name, value]) => `const ${name} = ${JSON.stringify(value)};\n`).join('') + worker);
console.log(`sw.js ${values.VERSION}: ${values.LIGHT.length} archivos ligeros y ${values.HEAVY.length} pesados`);
