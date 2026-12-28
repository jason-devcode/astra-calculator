/** Lee las expresiones de la hoja, una a una, y recuerda lo leído: al escribir en una, las demás no se vuelven a mirar. */
import { lookCloser } from './closer';
import { likelier } from './likely';
import { pick, wordOf, type Page } from './engine';
import type { Stroke } from './ink';
import type { createReader } from './reader';
import { blank, fromImage, fromStrokes, fromText, type Reading } from './reading';
import { spansOf } from './spans';
import type { Token } from './vision';
import type { Watcher } from './watcher';

type Look = (strokes: readonly Stroke[], lane: number) => Promise<readonly Token[] | null>;

/** Una línea larga, tramo a tramo; con varios lectores, `lanes`, varios a la vez. */
export async function lookAlong(strokes: readonly Stroke[], look: Look, lanes = 1): Promise<readonly Token[] | null> {
  const spans = spansOf(strokes), parts: (readonly Token[])[] = [];
  let next = 0, failed = false;
  await Promise.all(Array.from({ length: Math.min(lanes, spans.length) }, async (_, lane) => {
    while (next < spans.length && !failed) {
      const at = next++, part = await look(spans[at]!, lane);
      if (part) parts[at] = part; else failed = true;
    }
  }));
  return failed ? null : parts.flat();
}

export interface Scribe {
  /** Las expresiones que hay ahora, la más urgente primero. */
  want(parts: readonly Page[]): void;
  /** Lo leído de una expresión, con lo que el usuario haya dicho de ella; undefined si aún no se ha leído. */
  reading(page: Page, group: readonly number[]): Reading | undefined;
  /** Estos trazos son los mismos que aquellos, en otro sitio. */
  rename(before: readonly Stroke[], after: readonly Stroke[]): void;
  /** Ya se sabe lo que ponen esos trazos. */
  learn(strokes: readonly Stroke[], tokens: readonly Token[]): void;
  /** Lo que leyó el modelo de imagen en esos trazos, si ya lo hizo. */
  tokens(strokes: readonly Stroke[]): readonly Token[] | undefined;
}

export function createScribe(watcher: () => Watcher, reader: () => ReturnType<typeof createReader> | undefined, changed: () => void, recall: (strokes: readonly Stroke[]) => readonly Token[] | undefined = () => undefined): Scribe {
  const names = new WeakMap<Stroke, number>(), known = new Map<string, readonly Token[]>();
  let count = 0, wanted = new Map<string, Page>(), busy = false, doing = '', dropped = false;
  const keyOf = (strokes: readonly Stroke[]): string => strokes.map((stroke) => { let name = names.get(stroke); if (name === undefined) names.set(stroke, name = count++); return name; }).join();
  /** Lo leído en esta sesión o en otra: así, al abrir, no hay que esperar al lector. */
  function tokensOf(strokes: readonly Stroke[]): readonly Token[] | undefined {
    const key = keyOf(strokes), read = known.get(key);
    if (read) return read;
    const before = strokes.length ? recall(strokes) : undefined;
    if (before) known.set(key, before);
    return before;
  }
  const inOrder = ({ nibs }: Page): boolean => !nibs.some((nib) => nib?.photo);

  async function work(): Promise<void> {
    if (busy || !watcher().ready) return;
    busy = true;
    try {
      await readAll();
    } finally {
      busy = false; // pase lo que pase, se puede volver a leer
    }
  }

  async function readAll(): Promise<void> {
    for (;;) {
      const next = [...wanted].find(([key]) => !known.has(key));
      if (!next) break;
      const [key, page] = next;
      doing = key;
      dropped = false;
      const look = async (strokes: readonly Stroke[]): Promise<readonly Token[] | null> => (wanted.has(key) ? watcher().read(strokes) : null);
      const first = await lookAlong(page.strokes, look), read = reader();
      const long = spansOf(page.strokes).length > 1;
      const tokens = first && read && inOrder(page) && !long ? await lookCloser(first, page.strokes, read({ strokes: page.strokes, fixes: [] }).row, look) : first;
      if (tokens) {
        known.set(key, inOrder(page) ? tokens : likelier(tokens));
        changed();
      } else if (wanted.has(key) && !dropped) known.set(key, []); // no se pudo: no se insiste
    }
  }

  return {
    want(parts) {
      wanted = new Map(parts.map((part) => [keyOf(part.strokes), part]));
      for (const { strokes } of parts) tokensOf(strokes);
      if (busy && !wanted.has(doing)) {
        dropped = true;
        watcher().cancel();
      }
      // Lo de hace un momento se conserva por si se deshace.
      if (known.size > 300) for (const key of known.keys()) if (!wanted.has(key)) known.delete(key);
      void work();
    },
    reading(page, group) {
      const word = wordOf(page.words, group);
      if (word?.typed !== undefined) return fromText(word.typed);
      const part = pick(page, group), tokens = tokensOf(part.strokes);
      if (tokens) return fromImage(tokens, word?.said);
      const read = reader();
      // Mientras llega el modelo grande, o si no llega, el de trazos; sin orden de escritura no sirve.
      if (watcher().ready || !inOrder(part)) return undefined;
      return read ? fromStrokes(read(part)) : blank;
    },
    rename(before, after) { before.forEach((stroke, i) => { const name = names.get(stroke); if (name !== undefined) names.set(after[i]!, name); }); },
    learn(strokes, tokens) { known.set(keyOf(strokes), tokens); },
    tokens: tokensOf,
  };
}
