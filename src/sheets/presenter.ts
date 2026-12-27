import type { I18n } from '@/core/contracts';
import type { View } from '@/ui/hyper';
import { opened, type Entry, type Sheet, type State } from './model';

/** Traduce el estado a los datos de Sheets.astro. `titleOf` da el nombre de una calculadora, o '' si ya no existe. */
export function createPresenter(i18n: Pick<I18n, 'lang' | 't'>, titleOf: (id: string) => string): (state: State, list: boolean) => View {
  const NONE: readonly View[] = [];
  let cached: { key: string; source: readonly Entry[]; items: View[] } | undefined;

  const nameOf = ({ title }: Sheet): string => title || i18n.t('untitled');

  function entries({ id: sheet, entries: source }: Sheet): View[] {
    const key = `${i18n.lang} ${sheet}`;
    // Las notas no cuentan: rehacer la lista mientras se escribe una quitaría el foco.
    const same = cached?.key === key && cached.source.length === source.length
      && source.every(({ id, calculation, reviewed }, i) => { const old = cached!.source[i]!; return old.id === id && old.calculation === calculation && old.reviewed === reviewed; });
    if (!same) {
      const date = new Intl.DateTimeFormat(i18n.lang, { dateStyle: 'medium', timeStyle: 'short' });
      cached = { key, source, items: source.map((entry) => describe(entry, date)) };
    }
    return cached!.items;
  }

  const describe = ({ id, at, note, calculation, reviewed }: Entry, date: Intl.DateTimeFormat): View => ({
    note,
    id: String(id),
    pictured: calculation?.pictured === true,
    drawn: calculation?.formula !== undefined,
    reviewed: reviewed === true,
    review: `review:${id}`,
    calculated: calculation !== null,
    expression: calculation?.expression,
    result: calculation?.result,
    about: [calculation && titleOf(calculation.calculator), calculation?.detail, date.format(at)].filter(Boolean).join(' · '),
    edit: `note:${id}`,
    remove: `remove:${id}`,
    reopen: `reopen:${id}`,
    canReopen: calculation?.data !== undefined && titleOf(calculation.calculator) !== '',
  });

  return (state, list) => {
    const sheet = opened(state);
    return {
      list,
      title: sheet.title,
      name: nameOf(sheet),
      entries: entries(sheet),
      hasEntries: sheet.entries.length > 0,
      hasAny: state.sheets.some((each) => each.entries.length > 0),
      sheets: !list ? NONE : state.sheets.map((each) => ({
        title: nameOf(each),
        count: each.entries.length ? String(each.entries.length) : i18n.t('count.none'),
        current: each === sheet,
        open: `open:${each.id}`,
      })),
      undo: state.removed !== null,
      full: state.full,
    };
  };
}
