import type { CalculatorManifest, Dictionary, Lang, Mount } from '@/core/contracts';
import { mountSheets } from '@/sheets/client';
import { createHost, type Slot } from './host';
import { createI18n } from './i18n';
import { initLanguage } from './language';
import { createServices, createStorage } from './services';
import { createSheetsBridge } from './sheets';
import { initTheme } from './theme';

const clients = import.meta.glob<Mount>('/src/calculators/*/client.ts', { import: 'default' });
const manifests = import.meta.glob<CalculatorManifest>('/src/calculators/*/manifest.ts', { eager: true, import: 'default' });
const dictionaries = import.meta.glob<Dictionary>(['/src/calculators/*/i18n/*.ts', '/src/{ui,sheets}/i18n/*.ts'], { import: 'default' });

const SHARED: ReadonlySet<string> = new Set(['ui', 'sheets']);

const i18n = createI18n(
  (namespace, lang) => dictionaries[`/src/${SHARED.has(namespace) ? '' : 'calculators/'}${namespace}/i18n/${lang}.ts`]!(),
  document.documentElement.lang as Lang, // fijado por public/boot.js
);

const slots = new Map<string, Slot>();
for (const root of document.querySelectorAll<HTMLElement>('[data-calculator]')) {
  const id = root.dataset['calculator']!;
  slots.set(id, {
    root,
    async load() {
      const [mount] = await Promise.all([clients[`/src/calculators/${id}/client.ts`]!(), i18n.use(id)]);
      return (element, services) => {
        const dispose = mount(element, services);
        element.dataset['mounted'] = ''; // ya responde a teclas y clics
        return () => {
          delete element.dataset['mounted'];
          dispose();
        };
      };
    },
  });
}

const storage = createStorage('shell');
const language = initLanguage(storage, i18n);
const nav = document.getElementById('nav')!;

async function route(): Promise<void> {
  const candidates = [location.hash.slice(1), storage.get('calculator'), ...slots.keys()];
  const id = candidates.find((candidate): candidate is string => slots.has(candidate as string))!;
  storage.set('calculator', id);
  await host.open(id);
  language.translatePage();
  for (const link of nav.querySelectorAll('a')) {
    if (link.hash === `#${host.current}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (nav.matches(':popover-open')) nav.hidePopover();
}

await Promise.all([i18n.use('ui'), i18n.use('sheets')]);
const sheets = mountSheets(document.querySelector<HTMLElement>('[data-sheets]')!, {
  storage,
  i18n: i18n.scope('sheets'),
  open: (id, data, replace) => bridge.open(id, data, replace),
  titleOf: (id) => manifests[`/src/calculators/${id}/manifest.ts`]?.title[i18n.lang] ?? '',
});
const bridge = createSheetsBridge(sheets.add, (id) => (location.hash = id));
const host = createHost(slots, (id) => createServices(id, i18n.scope(id), bridge.scope(id)));
initTheme(storage, i18n.scope('ui'));
addEventListener('hashchange', route);
// Pulsar la que ya está abierta no cambia la dirección: el menú se cierra aquí.
nav.addEventListener('click', (event) => { if ((event.target as Element).closest('a')) nav.hidePopover(); });
await route();
