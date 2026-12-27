/**
 * El número de la próxima versión: siempre mayor que las publicadas, para que al instalarla
 * el sistema la reconozca como una actualización.
 *
 *   node scripts/next-version.mjs          lo escribe por pantalla
 *   node scripts/next-version.mjs 0.2.3    lo pone en package.json, de donde lo leen Tauri y Android
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const parts = (version) => version.split('.').map(Number);
const compare = (a, b) => parts(a).map((value, i) => value - parts(b)[i]).find(Boolean) ?? 0;

/** La de package.json, si aún no se ha publicado ninguna igual o mayor; si no, la última más uno. */
export function nextVersion(base, tags) {
  const last = tags.flatMap((tag) => /^v(\d+\.\d+\.\d+)$/.exec(tag)?.[1] ?? []).sort(compare).at(-1);
  if (!last || compare(base, last) > 0) return base;
  const [major, minor, patch] = parts(last);
  return `${major}.${minor}.${patch + 1}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('../package.json', import.meta.url), text = readFileSync(file, 'utf8'), [, , chosen] = process.argv;
  if (chosen) {
    if (!/^\d+\.\d+\.\d+$/.test(chosen)) throw new Error(`No es una versión: ${chosen}`);
    writeFileSync(file, text.replace(/"version": "[^"]+"/, `"version": "${chosen}"`));
  } else {
    const tags = execFileSync('git', ['ls-remote', '--tags', '--refs', 'origin'], { encoding: 'utf8' }).split('\n').map((line) => line.split('refs/tags/')[1] ?? '');
    console.log(nextVersion(JSON.parse(text).version, tags));
  }
}
