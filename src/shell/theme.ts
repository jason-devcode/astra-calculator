import type { KeyValueStore } from '@/core/contracts';

type Theme = 'light' | 'dark';

/** Conecta los botones `data-theme-toggle`. Sin elección guardada, sigue al sistema. */
export function initTheme(storage: KeyValueStore): void {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const systemTheme = (): Theme => (system.matches ? 'dark' : 'light');
  const buttons = document.querySelectorAll('[data-theme-toggle]');

  function apply(theme: Theme): void {
    root.dataset['theme'] = theme; // public/theme.js ya lo fijó antes del primer pintado
    for (const button of buttons) button.setAttribute('aria-pressed', String(theme === 'dark'));
  }

  function toggle(): void {
    const theme: Theme = root.dataset['theme'] === 'dark' ? 'light' : 'dark';
    // Elegir lo mismo que el sistema equivale a volver a seguirlo.
    storage.set('theme', theme === systemTheme() ? null : theme);
    apply(theme);
  }

  for (const button of buttons) {
    button.addEventListener('click', toggle);
    button.addEventListener('mousedown', (event) => event.preventDefault()); // no roba el foco a la calculadora
  }
  system.addEventListener('change', () => {
    if (storage.get('theme') === null) apply(systemTheme());
  });
  apply(root.dataset['theme'] === 'dark' ? 'dark' : 'light');
}
