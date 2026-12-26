import type { I18n, KeyValueStore } from '@/core/contracts';
import { nextMode } from './cycle';

type Theme = 'light' | 'dark';

/** Conecta los botones `data-theme-toggle`. En automático sigue al escritorio, también en marcha. */
export function initTheme(storage: KeyValueStore, i18n: I18n): void {
  const root = document.documentElement;
  const desktop = matchMedia('(prefers-color-scheme: dark)');
  const system = (): Theme => (desktop.matches ? 'dark' : 'light');
  const buttons = document.querySelectorAll('[data-theme-toggle]');
  let mode = root.dataset['themeMode'] as Theme | 'auto'; // validado por public/boot.js

  function apply(): void {
    root.dataset['themeMode'] = mode;
    root.dataset['theme'] = mode === 'auto' ? system() : mode;
    for (const button of buttons) button.setAttribute('aria-label', i18n.t(`theme.${mode}`));
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      mode = nextMode<Theme>(mode, system(), ['light', 'dark']);
      storage.set('theme', mode);
      apply();
    });
    button.addEventListener('mousedown', (event) => event.preventDefault()); // no roba el foco a la calculadora
  }
  desktop.addEventListener('change', apply);
  i18n.subscribe(apply);
  apply();
}
