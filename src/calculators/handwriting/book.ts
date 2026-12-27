/** Las capas de la hoja, en carpetas. Lo que se escribe va a la capa actual. No sabe de pantallas. */
import type { KeyValueStore } from '@/core/contracts';
import { pageCodec } from './codecs';
import { emptyPage, reduce as change, type Action as PageAction, type Page } from './engine';

export interface Layer {
  readonly id: number;
  readonly name: string;
  readonly hidden: boolean;
  /** Dentro de la carpeta que tiene más cerca por encima. */
  readonly inside: boolean;
  readonly page: Page;
}
/** Una carpeta es una fila más de la lista: contiene las capas que la siguen y van dentro. */
export interface Folder { readonly id: number; readonly name: string; readonly hidden: boolean; readonly folder: true }
export type Item = Layer | Folder;
export interface Book { readonly items: readonly Item[]; readonly current: number }

export interface State {
  readonly book: Book;
  /** La de la capa actual. */
  readonly page: Page;
  readonly past: readonly Book[];
  readonly next: readonly Book[];
}
export type Action = PageAction
  | { readonly type: 'layer'; readonly name: string; readonly page?: Page }
  | { readonly type: 'folder'; readonly name: string }
  | { readonly type: 'use' | 'hide' | 'drop' | 'indent'; readonly id: number }
  | { readonly type: 'rename'; readonly id: number; readonly name: string }
  | { readonly type: 'shift'; readonly id: number; readonly by: 1 | -1 }
  | { readonly type: 'import'; readonly items: readonly Item[] }
  /** En lugar de lo que hay. */
  | { readonly type: 'open'; readonly book: Book };

export const ITEMS = 60, NAME = 60;
const UNDO = 100;

export const isLayer = (item: Item): item is Layer => !('folder' in item);
const first: Layer = { id: 1, name: '', hidden: false, inside: false, page: emptyPage };
export const layersOf = ({ items }: Book): Layer[] => items.filter(isLayer);
export const currentOf = (book: Book): Layer => layersOf(book).find(({ id }) => id === book.current) ?? layersOf(book)[0]!;
const stateOf = (book: Book, past: readonly Book[], next: readonly Book[]): State => ({ book, page: currentOf(book).page, past, next });
export const initialState: State = stateOf({ items: [first], current: 1 }, [], []);

/** Las que se ven, de abajo arriba: ni ocultas ni en una carpeta oculta. */
export function visibleOf({ items }: Book): Layer[] {
  let closed = false;
  const seen = items.flatMap((item) => {
    if (!isLayer(item)) { closed = item.hidden; return []; }
    if (!item.inside) closed = false;
    return item.hidden || closed ? [] : [item];
  });
  return seen.reverse();
}

/** Una fila con lo que lleva dentro, si es una carpeta. */
export function blockOf(items: readonly Item[], id: number): readonly Item[] {
  const from = items.findIndex((item) => item.id === id), rest = items.slice(from + 1);
  if (from < 0) return [];
  const out = isLayer(items[from]!) ? 0 : rest.findIndex((item) => !isLayer(item) || !item.inside);
  return [items[from]!, ...rest.slice(0, out < 0 ? undefined : out)];
}

/** Sin una carpeta encima, nada puede estar dentro. */
function tidyUp(items: readonly Item[]): Item[] {
  let open = false;
  return items.map((item) => {
    if (!isLayer(item)) { open = true; return item; }
    if (!item.inside) { open = false; return item; }
    return open ? item : { ...item, inside: false };
  });
}
const nextId = (items: readonly Item[]): number => Math.max(...items.map(({ id }) => id)) + 1;

export function reduce(state: State, action: Action): State {
  const { book, past, next } = state, { items, current } = book;
  const turn = (changed: Partial<Book>): State => { const now = { ...book, ...changed }; return stateOf({ ...now, items: tidyUp(now.items) }, [...past, book].slice(-UNDO), []); };
  const at = (id: number): number => items.findIndex((item) => item.id === id);
  const edit = (id: number, how: (item: Item) => Item): Item[] => items.map((item) => (item.id === id ? how(item) : item));
  switch (action.type) {
    case 'undo': return past.length ? stateOf(past.at(-1)!, past.slice(0, -1), [...next, book]) : state;
    case 'redo': return next.length ? stateOf(next.at(-1)!, [...past, book], next.slice(0, -1)) : state;
    // Encima de la actual, y en su misma carpeta.
    case 'layer': {
      if (items.length >= ITEMS) return state;
      const id = nextId(items), place = at(current), layer: Layer = { id, name: action.name.slice(0, NAME), hidden: false, inside: currentOf(book).inside, page: action.page ?? emptyPage };
      return turn({ items: [...items.slice(0, place), layer, ...items.slice(place)], current: id });
    }
    case 'folder': return items.length >= ITEMS ? state : turn({ items: [{ id: nextId(items), name: action.name.slice(0, NAME), hidden: false, folder: true }, ...items] });
    // Cambiar de capa no es un paso al deshacer.
    case 'use': return at(action.id) >= 0 && action.id !== current && isLayer(items[at(action.id)]!) ? stateOf({ ...book, current: action.id }, past, next) : state;
    case 'hide': return turn({ items: edit(action.id, (item) => ({ ...item, hidden: !item.hidden })) });
    case 'rename': return stateOf({ ...book, items: edit(action.id, (item) => ({ ...item, name: action.name.slice(0, NAME) })) }, past, next);
    case 'indent': return turn({ items: edit(action.id, (item) => (isLayer(item) ? { ...item, inside: !item.inside } : item)) });
    case 'shift': {
      const from = at(action.id), item = items[from];
      if (!item) return state;
      // Una carpeta se mueve con lo que lleva dentro, y salta entero lo que tiene al lado.
      const block = blockOf(items, action.id), rest = [...items.slice(0, from), ...items.slice(from + block.length)];
      let to = from + action.by;
      if (!isLayer(item)) while (to > 0 && to < rest.length && isLayer(rest[to]!) && (rest[to] as Layer).inside) to += action.by;
      if (to < 0 || to > rest.length) return state;
      return turn({ items: [...rest.slice(0, to), ...block, ...rest.slice(to)] });
    }
    case 'drop': {
      const left = items.filter(({ id }) => id !== action.id), layers = left.filter(isLayer);
      if (left.length === items.length) return state;
      const kept = layers.length ? left : [...left, { ...first, id: nextId(items) }];
      return turn({ items: kept, current: layers.some(({ id }) => id === current) ? current : kept.filter(isLayer)[Math.min(at(current), kept.filter(isLayer).length - 1)]?.id ?? kept.filter(isLayer)[0]!.id });
    }
    case 'open': return turn(action.book);
    case 'import': {
      const room = action.items.slice(0, ITEMS - items.length), from = nextId(items), fresh = room.map((item, i) => ({ ...item, id: from + i })), layer = fresh.find(isLayer);
      return layer ? turn({ items: [...fresh, ...items], current: layer.id }) : state;
    }
    default: {
      const { page } = state, after = change({ page, past: [], next: [] }, action);
      if (after.page === page) return state;
      const now: Book = { ...book, items: edit(currentOf(book).id, (item) => ({ ...item, page: after.page })) };
      // Lo que la página no cuenta como un paso, aquí tampoco.
      return stateOf(now, after.past.length ? [...past, book].slice(-UNDO) : past, []);
    }
  }
}

// ── Guardado ──

const isName = (raw: unknown): raw is string => typeof raw === 'string' && raw.length <= NAME;

/** Una fila guardada; `pageOf` trae lo escrito en ella. */
function readItem(raw: unknown, pageOf: (id: number) => Page | undefined): Item[] {
  const { id, name, hidden, inside, folder } = (raw ?? {}) as Record<string, unknown>;
  if (!Number.isSafeInteger(id) || (id as number) < 1 || !isName(name)) return [];
  const base = { id: id as number, name, hidden: hidden === true };
  return [folder === true ? { ...base, folder: true } : { ...base, inside: inside === true, page: pageOf(base.id) ?? emptyPage }];
}

/** Cada capa se guarda aparte: escribir en una no vuelve a guardar las demás. La primera, donde estaba la hoja de la 0.1. */
const keyOf = (id: number): string => (id === 1 ? 'page' : `page.${id}`);

export function restoreBook(storage: KeyValueStore): State {
  const { items, current } = (storage.get('book') ?? {}) as Record<string, unknown>, load = (id: number): Page | undefined => pageCodec.decode(storage.get(keyOf(id)));
  const read = Array.isArray(items) ? items.flatMap((item) => readItem(item, load)).filter((item, i, all) => all.findIndex(({ id }) => id === item.id) === i) : [];
  if (!read.some(isLayer)) return stateOf({ items: [{ ...first, page: load(1) ?? emptyPage }], current: 1 }, [], []);
  const book: Book = { items: tidyUp(read), current: typeof current === 'number' ? current : 1 };
  return stateOf({ ...book, current: currentOf(book).id }, [], []);
}

/** Guarda lo que haya cambiado. Falso si no cabe. */
export function saveBook(storage: KeyValueStore, before: Book, after: Book): boolean {
  if (before === after) return true;
  const old = new Map(layersOf(before).map((layer) => [layer.id, layer.page]));
  let fits = storage.set('book', { current: after.current, items: after.items.map((item) => (isLayer(item) ? { id: item.id, name: item.name, hidden: item.hidden, inside: item.inside } : item)) });
  for (const { id, page } of layersOf(after)) {
    if (old.get(id) !== page) fits = storage.set(keyOf(id), pageCodec.encode(page)) && fits;
    old.delete(id);
  }
  for (const id of old.keys()) storage.set(keyOf(id), null);
  return fits;
}

/** Cómo está la mesa: papel, vista, herramienta… Cada cosa la comprueba quien la usa. */
export type Desk = Readonly<Record<string, unknown>>;
const written = (items: readonly Item[]): unknown[] => items.map((item) => (isLayer(item) ? { ...item, page: pageCodec.encode(item.page) } : item));

/** Capas en un archivo, para llevarlas a otra hoja. */
export const exportItems = (items: readonly Item[]): string => JSON.stringify({ app: 'astra-handwriting', version: 1, items: written(items) });
/** La sesión entera, para seguir en otro sitio tal como está. */
export const exportSession = ({ items, current }: Book, desk: Desk): string => JSON.stringify({ app: 'astra-handwriting', version: 1, items: written(items), current, desk });

/** Las capas que haya en un archivo; ninguna si no es de los nuestros. Si es una sesión, también lo demás. */
export function importFile(text: string): { items: Item[]; session?: { book: Book; desk: Desk } } {
  try {
    const { app, items, current, desk } = JSON.parse(text) as Record<string, unknown>;
    if (app !== 'astra-handwriting' || !Array.isArray(items)) return { items: [] };
    const read = tidyUp(items.slice(0, ITEMS).flatMap((item) => {
      const page = pageCodec.decode((item as { page?: unknown } | null)?.page), found = readItem(item, () => page);
      return found.length && isLayer(found[0]!) && !page ? [] : found;
    }));
    if (typeof desk !== 'object' || desk === null || !read.some(isLayer) || new Set(read.map(({ id }) => id)).size < read.length) return { items: read };
    const book: Book = { items: read, current: Number(current) };
    return { items: read, session: { book: { ...book, current: currentOf(book).id }, desk: desk as Desk } };
  } catch {
    return { items: [] };
  }
}
