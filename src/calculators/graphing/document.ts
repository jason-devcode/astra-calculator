/** Qué es cada fila —función, número, punto o ecuación— y cómo se usan unas a otras. */
import { compile, FormulaError, namesIn, type Formula } from './formula';
import type { Slider } from './slider';

export interface Slot {
  readonly text: string;
  readonly visible: boolean;
  /** Límites y paso elegidos para una variable. */
  readonly slider?: Slider;
}

export type Item =
  | { readonly kind: 'empty' }
  | { readonly kind: 'error'; readonly code: FormulaError['code']; readonly name: string }
  /** `name` es '' si no le queda ninguno; `typed`, si lo escribió el usuario. */
  | { readonly kind: 'function'; readonly name: string; readonly typed: boolean; readonly formula: Formula }
  /** `slider`: escrito como un número, así que se puede mover. */
  | { readonly kind: 'value'; readonly name: string; readonly value: number; readonly slider: boolean }
  /** `free`: con las coordenadas escritas como números, así que se puede arrastrar. */
  | { readonly kind: 'point'; readonly name: string; readonly x: number; readonly y: number; readonly free: boolean }
  /** Los puntos donde `formula` vale cero. */
  | { readonly kind: 'equation'; readonly formula: Formula };

/** Nombre de la función de cada hueco si no se le da otro, como en GeoGebra. */
const AUTOMATIC = [...'fghpqrstuvwk'];

/** Si `text` usa ese nombre como función: `f(x)` sí; `a(x + 1)`, que es un producto, no. */
export const usesAsFunction = (text: string, name: string): boolean =>
  AUTOMATIC.includes(name) && new RegExp(`${name}\\s*\\(`, 'i').test(text);
const LITERAL = /^\s*[-−]?\s*(\d+([.,]\d*)?|[.,]\d+)\s*$/;

type Row =
  | { readonly kind: 'empty' }
  | { readonly kind: 'function'; readonly name: string; readonly typed: boolean; readonly body: string }
  | { readonly kind: 'value'; readonly name: string; readonly body: string }
  | { readonly kind: 'point'; readonly name: string; readonly body: readonly [string, string] }
  | { readonly kind: 'equation'; readonly sides: readonly [string, string] };

/** `(1, 2)` → las dos coordenadas; null si no es un punto. */
export function coordinates(text: string): [string, string] | null {
  const inside = /^\s*\((.*)\)\s*$/s.exec(text)?.[1];
  if (inside === undefined) return null;
  let depth = 0;
  const commas: number[] = [];
  for (let i = 0; i < inside.length; i++) {
    if (inside[i] === '(') depth++;
    if (inside[i] === ')' && --depth < 0) return null; // `(x)(1,5)`: el primer paréntesis no los abarca
    if (inside[i] === ',' && depth === 0) commas.push(i);
  }
  return commas.length === 1 ? [inside.slice(0, commas[0]), inside.slice(commas[0]! + 1)] : null;
}

function classify(text: string, automatic: string): Row {
  if (!text.trim()) return { kind: 'empty' };
  const [, f, body] = /^\s*([a-z])\s*\(\s*x\s*\)\s*=(.*)$/is.exec(text) ?? [];
  if (f && !/[xye]/i.test(f)) return { kind: 'function', name: f.toLowerCase(), typed: true, body: body! };
  const [, name, value] = /^\s*([a-z])\s*=(.*)$/is.exec(text) ?? [];
  const pair = coordinates(value ?? text);
  if (pair && !/[xy]/i.test(name ?? '')) return { kind: 'point', name: name ?? '', body: pair };
  if (name && !/[xye]/i.test(name)) return { kind: 'value', name: name.toLowerCase(), body: value! };
  if (/^y$/i.test(name ?? '') && !/y/i.test(value!)) return { kind: 'function', name: automatic, typed: true, body: value! };
  const equals = text.indexOf('=');
  if (equals < 0) return { kind: 'function', name: automatic, typed: false, body: text };
  return { kind: 'equation', sides: [text.slice(0, equals), text.slice(equals + 1)] };
}

/** Cada fila ya clasificada y qué fila define cada nombre. */
function classifyAll(slots: readonly (Slot | null)[]): { rows: Row[]; owners: Map<string, number> } {
  const rows = slots.map((slot, i) => classify(slot?.text ?? '', AUTOMATIC[i] ?? ''));
  const owners = new Map<string, number>();
  const own = (typed: boolean): void => rows.forEach((row, i) => {
    if (row.kind !== 'function' && row.kind !== 'value') return;
    const chosen = row.kind === 'value' || row.name !== AUTOMATIC[i] || /\(/.test(slots[i]!.text.split('=')[0]!);
    if (row.name && chosen === typed && !owners.has(row.name)) owners.set(row.name, i);
  });
  own(true); // los nombres escritos mandan sobre los automáticos
  own(false);
  return { rows, owners };
}

const textsOf = (row: Row): readonly string[] =>
  row.kind === 'empty' ? [] : row.kind === 'point' ? row.body : row.kind === 'equation' ? row.sides : [row.body];

/** Filas que dejarían de valer sin la fila `index`: las que la usan, las que usan a estas, etcétera. */
export function dependentsOf(slots: readonly (Slot | null)[], index: number): number[] {
  const { rows, owners } = classifyAll(slots);
  const uses = rows.map((row) => new Set(textsOf(row).flatMap((text) => [...namesIn(text)]).map((name) => owners.get(name))));
  const lost = new Set([index]);
  for (const each of lost) uses.forEach((used, i) => used.has(each) && lost.add(i)); // recorre también lo que va añadiendo
  lost.delete(index);
  return [...lost].sort((a, b) => a - b);
}

export function analyse(slots: readonly (Slot | null)[]): Item[] {
  const { rows, owners } = classifyAll(slots);

  const items: (Item | undefined)[] = rows.map(() => undefined);
  const visiting = new Set<number>();

  function lookup(name: string): number | Formula | undefined {
    const index = owners.get(name);
    if (index === undefined) return undefined;
    if (visiting.has(index)) throw new FormulaError('cycle', name);
    const item = resolve(index);
    if (item.kind === 'error') throw item.code === 'cycle' ? new FormulaError('cycle', item.name) : new FormulaError('broken', name);
    return item.kind === 'function' ? item.formula : item.kind === 'value' ? item.value : undefined;
  }

  /** `allowed`: qué variables puede usar. */
  function read(text: string, allowed: '' | 'x' | 'xy'): Formula {
    const { formula, usesX, usesY } = compile(text, lookup);
    if (usesX && !allowed.includes('x')) throw new FormulaError('unexpected', 'x');
    if (usesY && !allowed.includes('y')) throw new FormulaError('unexpected', 'y');
    return formula;
  }

  function build(row: Row, index: number): Item {
    switch (row.kind) {
      case 'empty': return row;
      case 'function': {
        const owner = owners.get(row.name) === index;
        if (!owner && row.typed && row.name !== AUTOMATIC[index]) throw new FormulaError('repeated', row.name);
        if (!row.typed && compile(row.body, lookup).usesY) throw new FormulaError('noEquals');
        return { kind: 'function', name: owner ? row.name : '', typed: row.typed, formula: read(row.body, 'x') };
      }
      case 'value': {
        if (owners.get(row.name) !== index) throw new FormulaError('repeated', row.name);
        return { kind: 'value', name: row.name, value: read(row.body, '')(0, 0), slider: LITERAL.test(row.body) };
      }
      case 'point': {
        const [x, y] = row.body.map((text) => read(text, '')(0, 0)) as [number, number];
        return { kind: 'point', name: row.name, x, y, free: row.body.every((text) => LITERAL.test(text)) };
      }
      case 'equation': {
        const [left, right] = row.sides.map((text) => read(text, 'xy')) as [Formula, Formula];
        return { kind: 'equation', formula: (x, y) => left(x, y) - right(x, y) };
      }
    }
  }

  function resolve(index: number): Item {
    if (items[index]) return items[index];
    visiting.add(index);
    let item: Item;
    try {
      item = build(rows[index]!, index);
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error;
      item = { kind: 'error', code: error.code, name: error.name };
    }
    visiting.delete(index);
    // Un ciclo se detecta desde dentro: solo vale lo resuelto desde fuera.
    if (visiting.size === 0 || item.kind !== 'error') items[index] = item;
    return item;
  }

  return rows.map((_, index) => resolve(index));
}
