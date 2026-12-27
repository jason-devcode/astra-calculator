import { expect, it } from 'vitest';
import { whatsNew } from '../scripts/release-notes.mjs';

it('cuenta lo que nota quien usa la app, agrupado y con su apartado', () => {
  expect(whatsNew(['feat(handwriting): paste an image', 'fix(ui): keep the menu open', 'docs(readme): new screenshots', 'perf(graphing): draw faster', 'feat!: new storage', 'test: wait more', 'ci(android): cache']))
    .toBe('### What\'s new\n\n- **Handwriting:** paste an image\n- New storage\n\n### Fixed\n\n- Keep the menu open\n\n### Faster\n\n- **Graphing:** draw faster');
});
it('debajo de cada cambio van los detalles que lleva el commit, y nada más de su cuerpo', () => {
  expect(whatsNew(['feat(handwriting): stack filters\n\nPor qué se hizo así.\n\n- reorder them\n- remove squared paper,\n  even when tilted\n\nCo-Authored-By: Alguien <a@b.c>', 'fix(ui): keep the menu open\n']))
    .toBe('### What\'s new\n\n- **Handwriting:** stack filters\n  - Reorder them\n  - Remove squared paper, even when tilted\n\n### Fixed\n\n- Keep the menu open');
});
it('si nada de eso ha cambiado, lo dice', () => expect(whatsNew(['docs: more', 'sin formato'])).toBe('Internal changes only: the app works the same.'));
it('lo que parezca una etiqueta o una mención se ve tal cual', () => expect(whatsNew(['fix(core): keep <b> and @someone'])).toBe('### Fixed\n\n- Keep &lt;b> and &#64;someone'));
