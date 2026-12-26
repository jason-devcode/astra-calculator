// pnpm new:calculator <id> "<Título>" ["<Title>"] — crea src/calculators/<id> a partir de scripts/template.
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [id, title, titleEn = title] = process.argv.slice(2);
if (!/^[a-z][a-z0-9-]*$/.test(id ?? '') || !title) {
  console.error('Uso: pnpm new:calculator <id-en-minusculas> "<Título>" ["<título en inglés>"]');
  process.exit(1);
}
const target = join('src/calculators', id);
if (existsSync(target)) {
  console.error(`Ya existe ${target}`);
  process.exit(1);
}
cpSync(join(import.meta.dirname, 'template'), target, { recursive: true });
for (const file of readdirSync(target, { recursive: true }).filter((name) => /\.\w+$/.test(name))) {
  const path = join(target, file);
  writeFileSync(path, readFileSync(path, 'utf8').replaceAll('__ID__', id).replaceAll('__TITLE_EN__', titleEn).replaceAll('__TITLE__', title));
}
console.log(`Creada ${target}`);
