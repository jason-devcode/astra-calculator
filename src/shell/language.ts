import type { KeyValueStore, Lang } from '@/core/contracts';
import { LANGS } from '@/core/contracts';
import { translateNodes } from '@/ui/text';
import { nextMode } from './cycle';
import type { createI18n } from './i18n';

/** Traduce la página y conecta los botones `data-lang-toggle`. */
export function initLanguage(storage: KeyValueStore, i18n: ReturnType<typeof createI18n>): { translatePage(): void } {
  const root = document.documentElement;
  const system = root.dataset['systemLang'] as Lang; // validados por public/boot.js
  let mode = root.dataset['langMode'] as Lang | 'auto';
  const buttons = document.querySelectorAll('[data-lang-toggle]');
  const ui = i18n.scope('ui');

  function translatePage(): void {
    root.lang = i18n.lang;
    root.dataset['langMode'] = mode;
    translateNodes(document, i18n.lang, i18n.lookup);
    for (const button of buttons) button.setAttribute('aria-label', ui.t(mode === 'auto' ? 'lang.auto' : 'lang.fixed'));
    delete root.dataset['pending'];
  }

  for (const button of buttons) {
    button.addEventListener('click', async () => {
      mode = nextMode(mode, system, LANGS);
      storage.set('lang', mode);
      await i18n.setLang(mode === 'auto' ? system : mode);
      translatePage();
    });
    button.addEventListener('mousedown', (event) => event.preventDefault()); // no roba el foco a la calculadora
  }
  return { translatePage };
}
