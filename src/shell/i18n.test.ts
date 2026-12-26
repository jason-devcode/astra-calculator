import { describe, expect, it } from 'vitest';
import type { Dictionary, Lang } from '@/core/contracts';
import { nextMode } from './cycle';
import { createI18n } from './i18n';

function setup(lang: Lang = 'es') {
  const requests: string[] = [];
  const waiting = new Map<string, () => void>();
  const words: Record<Lang, Dictionary> = { es: { hi: 'Hola, {name}' }, en: { hi: 'Hello, {name}' } };
  const i18n = createI18n((ns, wanted) => {
    requests.push(`${ns}/${wanted}`);
    return new Promise((resolve) => waiting.set(`${ns}/${wanted}`, () => resolve(words[wanted])));
  }, lang);
  const release = async (id: string) => {
    waiting.get(id)!();
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { i18n, requests, release };
}

describe('createI18n', () => {
  it('descarga solo el idioma en uso', async () => {
    const { i18n, requests, release } = setup('en');
    void i18n.use('a');
    await release('a/en');
    expect(requests).toEqual(['a/en']);
    expect(i18n.scope('a').t('hi', { name: 'Ada' })).toBe('Hello, Ada');
  });
  it('al cambiar, avisa cuando los textos ya están listos', async () => {
    const { i18n, release } = setup();
    void i18n.use('a');
    await release('a/es');
    const seen: string[] = [];
    i18n.scope('a').subscribe(() => seen.push(i18n.scope('a').t('hi', { name: 'Ada' })));
    void i18n.setLang('en');
    expect(i18n.lang).toBe('es');
    await release('a/en');
    expect(seen).toEqual(['Hello, Ada']);
  });
  it('si se cambia dos veces seguidas gana la última', async () => {
    const { i18n, release } = setup();
    void i18n.use('a');
    await release('a/es');
    void i18n.setLang('en');
    void i18n.setLang('es');
    await release('a/es');
    await release('a/en');
    expect(i18n.lang).toBe('es');
  });
  it('una calculadora abierta durante el cambio recibe el idioma nuevo', async () => {
    const { i18n, release } = setup();
    void i18n.setLang('en');
    void i18n.use('b');
    await release('b/en');
    expect(i18n.scope('b').t('hi', { name: 'Ada' })).toBe('Hello, Ada');
  });
  it('un texto que la calculadora no tiene se busca en los comunes', async () => {
    const dictionaries: Record<string, Dictionary> = { ui: { yes: 'Sí', both: 'común' }, a: { both: 'propio' } };
    const i18n = createI18n(async (ns) => dictionaries[ns]!, 'es');
    await Promise.all([i18n.use('ui'), i18n.use('a')]);
    expect([i18n.scope('a').t('yes'), i18n.scope('a').t('both')]).toEqual(['Sí', 'propio']);
  });
  it('un texto que falta muestra su clave en vez de romper', () => {
    expect(setup().i18n.scope('a').t('nada')).toBe('nada');
  });
});

describe('nextMode', () => {
  it('de automático pasa a algo distinto y recorre todos antes de volver', () => {
    const lap = (system: string) => {
      const seen: string[] = [];
      for (let mode = nextMode('auto', system, ['es', 'en', 'fr']); mode !== 'auto'; mode = nextMode(mode, system, ['es', 'en', 'fr'])) seen.push(mode);
      return seen;
    };
    expect(lap('es')).toEqual(['en', 'fr', 'es']);
    expect(lap('en')).toEqual(['es', 'fr', 'en']);
  });
});
