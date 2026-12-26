import type { Mount } from '@/core/contracts';
import { createHost, type Slot } from './host';
import { servicesFor } from './services';
import { initTheme } from './theme';

const clients = import.meta.glob<Mount>('/src/calculators/*/client.ts', { import: 'default' });

const slots = new Map<string, Slot>();
for (const root of document.querySelectorAll<HTMLElement>('[data-calculator]')) {
  const id = root.dataset['calculator']!;
  slots.set(id, { root, load: clients[`/src/calculators/${id}/client.ts`]! });
}

initTheme(servicesFor('shell').storage);

const host = createHost(slots, servicesFor);
const nav = document.getElementById('nav')!;

async function route(): Promise<void> {
  const requested = location.hash.slice(1);
  await host.open(slots.has(requested) ? requested : [...slots.keys()][0]!);
  for (const link of nav.querySelectorAll('a')) {
    if (link.hash === `#${host.current}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (nav.matches(':popover-open')) nav.hidePopover();
}

addEventListener('hashchange', route);
void route();
