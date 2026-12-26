import { add, formatDecimal, settle, sub, ZERO, type Decimal } from '@/core/decimal';
import { caretLimit, erase, flipSign, insert, startExponent, valueOf, type Entry } from '@/core/entry';
import {
  CalcError, closeParen, equals, HISTORY_LIMIT, idle, openParen, placeOperand, pushOperator, type Algebra, type Flow, type Token,
} from '@/core/flow';
import type { Angle, BinaryOperation, ErrorCode } from './contracts';
import { operations } from './operations';

/** Funciones aplicadas a un número, en orden: permite escribir `sin(30°)` en vez de `0,5`. */
export interface Note {
  readonly from: Decimal;
  readonly calls: readonly { readonly id: string; readonly angle: Angle }[];
}
const CALLS_LIMIT = 8;

export interface HistoryEntry {
  readonly tokens: readonly Token<Decimal, Note>[];
  readonly value: Decimal;
}

export interface State extends Flow<Decimal, Note> {
  /** Lo que se está escribiendo; null si `value` es un resultado. */
  readonly entry: Entry | null;
  /** Caracteres de `entry` a la derecha del cursor; 0 es el final. */
  readonly caret: number;
  readonly angle: Angle;
  /** Mostrar siempre en notación científica. */
  readonly scientific: boolean;
  /** Teclas 2ª y HYP. */
  readonly second: boolean;
  readonly hyperbolic: boolean;
  readonly memory: Decimal | null;
  readonly history: readonly HistoryEntry[];
  readonly error: ErrorCode | null;
}

export type Action =
  | { type: 'digit'; digit: number }
  | { type: 'operation'; id: string }
  | { type: 'point' | 'exponent' | 'open' | 'close' | 'equals' | 'backspace' | 'clear' | 'clearEntry' | 'second' | 'hyperbolic' }
  | { type: 'angle'; angle: Angle }
  | { type: 'notation'; scientific: boolean }
  | { type: 'enter'; value: Decimal }
  | { type: 'caret'; after: number }
  | { type: 'memory'; op: 'store' | 'recall' | 'add' | 'subtract' | 'clear' }
  | { type: 'recall'; index: number }
  | { type: 'clearHistory' };

export const initialState: State = {
  ...idle(ZERO), entry: null, caret: 0, angle: 'deg', scientific: false, second: false, hyperbolic: false, memory: null, history: [], error: null,
};

function binary(id: string): BinaryOperation {
  const op = operations.get(id);
  if (op.arity !== 2) throw new Error(`${id} no es binaria`);
  return op;
}
const math: Algebra<Decimal> = {
  precedence: (id) => binary(id).precedence,
  apply: (id, a, b) => binary(id).apply(a, b),
};

const cleared = (state: State): State => ({ ...state, ...idle(ZERO), note: undefined, entry: null });

/** Sigue escribiendo, o empieza un número si lo que había era un resultado. */
function write(state: State, change: (entry: Entry, after: number) => Entry): State {
  const entry = change(state.entry ?? '0', state.caret);
  return { ...placeOperand(state, valueOf(entry), 'typing'), entry };
}
/** Coloca un número ya terminado. */
const put = (state: State, value: Decimal): State => ({ ...placeOperand(state, value), entry: null, repeat: null });

type Handlers = { [K in Action['type']]: (state: State, action: Extract<Action, { type: K }>) => State };

/** Un comando por acción. Son funciones puras: (estado, acción) → estado. */
const handlers: Handlers = {
  digit: (state, { digit }) => write(state, (entry, after) => insert(entry, after, String(digit))),
  point: (state) => write(state, (entry, after) => insert(entry, after, '.')),
  exponent: (state) => (state.entry === null ? state : write({ ...state, caret: 0 }, startExponent)),
  backspace: (state) => (state.entry === null ? state : write(state, erase)),

  operation(state, { id }) {
    const op = operations.get(id);
    // Con un número a medias, o aún por empezar, ± es parte de escribirlo.
    const starting = state.mode === 'waiting' || (state.mode === 'result' && state.value.m === 0n);
    if (id === 'neg' && (state.entry !== null || starting)) return write(state, flipSign);
    if (op.arity === 2) return { ...pushOperator(state, id, math), entry: null };
    const call = { id, angle: state.angle };
    if (op.arity === 0) return { ...placeOperand(state, op.value(), 'result', { from: ZERO, calls: [call] }), entry: null };
    const value = op.apply(state.value, state.angle);
    const note = state.note && state.note.calls.length < CALLS_LIMIT
      ? { from: state.note.from, calls: [...state.note.calls, call] }
      : { from: state.value, calls: [call] };
    return { ...placeOperand(state, value, 'result', note), entry: null };
  },

  open: (state) => ({ ...openParen(state, ZERO), entry: null }),
  close: (state) => ({ ...closeParen(state, math), entry: null }),

  equals(state) {
    const { flow, done } = equals(state, math);
    const next = { ...flow, entry: null };
    return done ? { ...next, history: [{ tokens: done, value: flow.value }, ...state.history].slice(0, HISTORY_LIMIT) } : next;
  },

  clear: cleared,
  clearEntry: (state) => ({ ...placeOperand(state, ZERO), entry: null }),

  angle: (state, { angle }) => ({ ...state, angle }),
  notation: (state, { scientific }) => ({ ...state, scientific }),
  second: (state) => ({ ...state, second: !state.second }),
  hyperbolic: (state) => ({ ...state, hyperbolic: !state.hyperbolic }),

  enter: (state, { value }) => put(state, settle(value)),

  // Pulsar en un resultado permite corregirlo; mientras no se cambie, conserva todas sus cifras.
  caret: (state, { after }) => ({
    ...placeOperand(state, state.value, 'typing'), entry: state.entry ?? formatDecimal(state.value, state.scientific), caret: after,
  }),

  memory(state, { op }) {
    const memory = state.memory ?? ZERO;
    switch (op) {
      case 'store': return { ...state, memory: state.value };
      case 'add': return { ...state, memory: add(memory, state.value) };
      case 'subtract': return { ...state, memory: sub(memory, state.value) };
      case 'clear': return { ...state, memory: null };
      case 'recall': return state.memory === null ? state : put(state, memory);
    }
  },

  recall(state, { index }) {
    const entry = state.history[index];
    return entry ? put(state, entry.value) : state;
  },

  clearHistory: (state) => ({ ...state, history: [] }),
};

/** Con un error en pantalla no hay valor con el que operar. */
const NEEDS_VALUE = new Set<Action['type']>(['operation', 'close', 'equals', 'exponent', 'memory']);

/** El cursor solo existe dentro de lo que se está escribiendo. */
function clampCaret(state: State): State {
  const caret = state.entry === null ? 0 : Math.max(0, Math.min(state.caret, caretLimit(state.entry)));
  return caret === state.caret ? state : { ...state, caret };
}

export function reduce(state: State, action: Action): State {
  if (state.error !== null) {
    const constant = action.type === 'operation' && operations.get(action.id).arity === 0;
    if (NEEDS_VALUE.has(action.type) && !constant) return state;
    state = { ...state, error: null };
  }
  try {
    return clampCaret((handlers[action.type] as (s: State, a: Action) => State)(state, action));
  } catch (error) {
    if (!(error instanceof CalcError)) throw error;
    return { ...cleared(state), caret: 0, error: error.code as ErrorCode };
  }
}
