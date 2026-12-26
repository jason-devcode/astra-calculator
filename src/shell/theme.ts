import type { KeyValueStore } from '@/core/contracts';

type Mode = 'auto' | 'light' | 'dark';

const NAMES: Record<Mode, string> = { auto: 'automático', light: 'claro', dark: 'oscuro' };

/** Conecta los botones `data-theme-toggle`. En automático sigue al escritorio, también en marcha. */
export function initTheme(storage: KeyValueStore): void {
  const root = document.documentElement;
  const desktop = matchMedia('(prefers-color-scheme: dark)');
  const buttons = document.querySelectorAll('[data-theme-toggle]');
  let mode = root.dataset['themeMode'] as Mode; // validado por public/theme.js

  function apply(): void {
    root.dataset['themeMode'] = mode;
    root.dataset['theme'] = mode === 'auto' ? (desktop.matches ? 'dark' : 'light') : mode;
    for (const button of buttons) button.setAttribute('aria-label', `Tema: ${NAMES[mode]}`);
  }

  /** De automático pasa al contrario del escritorio, para que el primer toque siempre se note. */
  function next(): Mode {
    const [same, opposite]: Mode[] = desktop.matches ? ['dark', 'light'] : ['light', 'dark'];
    return mode === 'auto' ? opposite! : mode === opposite ? same! : 'auto';
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      mode = next();
      storage.set('theme', mode);
      apply();
    });
    button.addEventListener('mousedown', (event) => event.preventDefault()); // no roba el foco a la calculadora
  }
  desktop.addEventListener('change', apply);
  apply();
}
