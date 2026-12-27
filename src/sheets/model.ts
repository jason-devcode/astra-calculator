import type { Calculation } from '@/core/contracts';
import { listCodec, type Codec } from '@/core/persist';

/** La imagen va aparte, en `images.ts`: aquí solo consta que la hay. */
export type Saved = Omit<Calculation, 'image' | 'exact'> & { readonly calculator: string; readonly pictured?: true };

export interface Entry {
  readonly id: number;
  /** Milisegundos desde 1970. */
  readonly at: number;
  readonly note: string;
  /** null en una nota suelta. */
  readonly calculation: Saved | null;
  /** El usuario dice que lo leído es exacto. */
  readonly reviewed?: true;
}

export interface Sheet {
  readonly id: number;
  /** Vacío mientras no se le ponga nombre. */
  readonly title: string;
  readonly entries: readonly Entry[];
}

type Content = Pick<State, 'sheets' | 'current'>;

export interface State {
  readonly sheets: readonly Sheet[];
  /** La hoja abierta, donde se guarda lo nuevo. */
  readonly current: number;
  /** Cómo estaba todo antes de borrar; null si ya no se puede deshacer. */
  readonly removed: Content | null;
  /** No cabe más en la hoja: se avisa en vez de tirar una nota antigua. */
  readonly full: boolean;
}

export type Action =
  | { type: 'add'; at: number; calculation: Saved; reviewed?: true }
  | { type: 'replace'; id: number; calculation: Saved }
  | { type: 'review'; id: number }
  | { type: 'write'; at: number }
  | { type: 'note'; id: number; text: string }
  | { type: 'title'; text: string }
  | { type: 'create' | 'removeSheet' | 'undo' }
  | { type: 'open' | 'remove'; id: number };

export const ENTRY_LIMIT = 500;
export const NOTE_LIMIT = 5000;
/** Caracteres de `data`: el almacenamiento es de unos 5 MB para toda la app. */
export const DATA_LIMIT = 50_000;
const SHEET_LIMIT = 100;
const TITLE_LIMIT = 100;

export const initialState: State = { sheets: [{ id: 1, title: '', entries: [] }], current: 1, removed: null, full: false };

export const nextId = (sheets: readonly Sheet[]): number =>
  1 + sheets.reduce((most, { id, entries }) => entries.reduce((top, entry) => Math.max(top, entry.id), Math.max(most, id)), 0);

/** Cambia la hoja abierta; con otro cambio ya no se puede deshacer lo anterior. */
const edit = (state: State, change: (sheet: Sheet) => Partial<Sheet>): State => ({
  ...state, removed: null, full: false,
  sheets: state.sheets.map((sheet) => (sheet.id === state.current ? { ...sheet, ...change(sheet) } : sheet)),
});

/** Cambia una nota, esté en la hoja que esté. */
const change = (state: State, id: number, next: (entry: Entry) => { calculation?: Saved; reviewed: true | undefined }): State => ({
  ...state, removed: null, full: false,
  sheets: state.sheets.map((sheet) => (sheet.entries.some((entry) => entry.id === id)
    ? { ...sheet, entries: sheet.entries.map((entry) => { if (entry.id !== id) return entry; const { reviewed, ...changes } = next(entry), { reviewed: _, ...rest } = entry; return { ...rest, ...changes, ...(reviewed && { reviewed }) }; }) }
    : sheet)),
});

const insert = (state: State, entry: Omit<Entry, 'id'>): State =>
  opened(state).entries.length >= ENTRY_LIMIT
    ? { ...state, full: true }
    : edit(state, ({ entries }) => ({ entries: [{ id: nextId(state.sheets), ...entry }, ...entries] }));

export const opened = ({ sheets, current }: Content): Sheet => sheets.find(({ id }) => id === current)!;

export function reduce(state: State, action: Action): State {
  const { sheets, current } = state;
  switch (action.type) {
    case 'add': return insert(state, { at: action.at, note: '', calculation: action.calculation, ...(action.reviewed && { reviewed: true }) });
    // Quien vuelve para corregir ya lo ha mirado. La imagen sigue siendo la misma.
    case 'replace': return change(state, action.id, ({ calculation }) => ({ calculation: { ...action.calculation, ...(calculation?.pictured && { pictured: true }) }, reviewed: true }));
    case 'review': return change(state, action.id, ({ reviewed }) => ({ reviewed: reviewed ? undefined : true }));
    case 'write': return insert(state, { at: action.at, note: '', calculation: null });
    case 'note': return edit(state, ({ entries }) => ({
      entries: entries.map((entry) => (entry.id === action.id ? { ...entry, note: action.text.slice(0, NOTE_LIMIT) } : entry)),
    }));
    case 'title': return edit(state, () => ({ title: action.text.slice(0, TITLE_LIMIT) }));
    case 'create': {
      const { title, entries } = opened(state);
      if ((!title && !entries.length) || sheets.length >= SHEET_LIMIT) return state; // ya hay una por estrenar
      const id = nextId(sheets);
      return { sheets: [{ id, title: '', entries: [] }, ...sheets], current: id, removed: null, full: false };
    }
    case 'open': return sheets.some(({ id }) => id === action.id) ? { ...state, current: action.id, full: false } : state;
    case 'remove': {
      if (!opened(state).entries.some(({ id }) => id === action.id)) return state;
      return { ...edit(state, ({ entries }) => ({ entries: entries.filter(({ id }) => id !== action.id) })), removed: { sheets, current } };
    }
    case 'removeSheet': {
      const rest = sheets.filter(({ id }) => id !== current);
      const left = rest.length ? rest : [{ id: nextId(sheets), title: '', entries: [] }];
      return { sheets: left, current: left[0]!.id, removed: { sheets, current }, full: false };
    }
    case 'undo': return state.removed ? { ...state.removed, removed: null, full: false } : state;
  }
}

// ── Guardado ──

const isId = (raw: unknown): raw is number => Number.isSafeInteger(raw) && (raw as number) > 0;
const isText = (raw: unknown, limit: number): raw is string => typeof raw === 'string' && raw.length <= limit;

const fits = (data: unknown): boolean => data !== undefined && JSON.stringify(data).length <= DATA_LIMIT;

function readCalculation(raw: unknown): Entry['calculation'] | undefined {
  if (raw === null) return null;
  const { calculator, expression, result, detail, data, formula, pictured } = (raw ?? {}) as Record<string, unknown>;
  if (![calculator, expression, result, detail ?? ''].every((text) => isText(text, 100_000))) return undefined;
  return { calculator: calculator as string, expression: expression as string, result: result as string, ...(detail !== undefined && { detail: detail as string }), ...(fits(data) && { data }), ...(fits(formula) && { formula }), ...(pictured === true && { pictured }) };
}

const entryCodec: Codec<Entry> = {
  encode: (entry) => entry,
  decode(raw) {
    const { id, at, note, calculation, reviewed } = (raw ?? {}) as Record<string, unknown>;
    const read = readCalculation(calculation);
    return isId(id) && Number.isFinite(at) && isText(note, NOTE_LIMIT) && read !== undefined ? { id, at: at as number, note, calculation: read, ...(reviewed === true && { reviewed }) } : undefined;
  },
};
const entries = listCodec(entryCodec, ENTRY_LIMIT);

const sheets = listCodec<Sheet>({
  encode: (sheet) => ({ ...sheet, entries: entries.encode(sheet.entries) }),
  decode(raw) {
    const { id, title, entries: list } = (raw ?? {}) as Record<string, unknown>;
    const read = entries.decode(list);
    return isId(id) && isText(title, TITLE_LIMIT) && read ? { id, title, entries: read } : undefined;
  },
}, SHEET_LIMIT);

export const codec: Codec<State> = {
  encode: (state) => ({ sheets: sheets.encode(state.sheets), current: state.current }),
  decode(raw) {
    const { sheets: list, current } = (raw ?? {}) as Record<string, unknown>;
    const read = sheets.decode(list);
    if (!read?.length) return undefined;
    return { sheets: read, current: read.some(({ id }) => id === current) ? (current as number) : read[0]!.id, removed: null, full: false };
  },
};
