// Consulta la documentación por nodos, sin leer archivos enteros.
//   pnpm ctx                                    índice de secciones
//   pnpm ctx '#rules'                           una sección
//   pnpm ctx '[data-kind=task][data-status=todo]'   cualquier selector CSS
import { globSync, readFileSync } from 'node:fs';
import { Window } from 'happy-dom';

const selector = process.argv[2];
const files = [...globSync('docs/*.html'), ...globSync('src/**/module.html')].sort();
let found = 0;

for (const file of files) {
  const { document } = new Window();
  document.write(readFileSync(file, 'utf8'));
  for (const node of document.querySelectorAll(selector ?? '[id][data-kind]')) {
    found++;
    if (!selector) {
      const title = node.querySelector('h2, h3, strong')?.textContent ?? '';
      console.log(`${file}#${node.id}  [${node.dataset.kind}${node.dataset.status ? `:${node.dataset.status}` : ''}]  ${title}`);
      continue;
    }
    for (const block of node.querySelectorAll('li, tr, p, h2, h3, pre, dt, dd')) block.append('\n');
    for (const cell of node.querySelectorAll('td, th')) cell.append(' | ');
    const text = node.textContent.split('\n').map((line) => line.trim()).filter(Boolean).join('\n');
    console.log(`── ${file}${node.id ? `#${node.id}` : ''}\n${text}\n`);
  }
}
if (!found) {
  console.error(`Sin resultados para ${selector}`);
  process.exitCode = 1;
}
process.exit();
