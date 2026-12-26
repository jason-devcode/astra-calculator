import type es from './es';

export default {
  'nav.open': 'Switch calculator',
  'nav.label': 'Calculators',
  'theme.auto': 'Theme: automatic',
  'theme.light': 'Theme: light',
  'theme.dark': 'Theme: dark',
  'theme.hint': 'Change theme: automatic, light or dark',
  'theme.short.light': 'Light',
  'theme.short.dark': 'Dark',
  'lang.auto': 'Language: automatic',
  'lang.fixed': 'Language: English',
  'lang.hint': 'Change language: automatic, Spanish or English',
} satisfies Record<keyof typeof es, string>;
