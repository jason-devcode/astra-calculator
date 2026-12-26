import {
  CalcError, closeParen, equals, HISTORY_LIMIT, openParen, placeOperand, pushOperator, type Algebra, type Flow, type Token,
} from '@/core/flow';
import type { Base, Env, ErrorCode, Width, Word } from './contracts';
import { binaryOperation, evaluate } from './evaluate';
import { operations } from './operations';
import { read, resize, wrap } from './word';

export interface HistoryEntry {
  readonly tokens: readonly Token<Word>[];
  readonly value: Word;
  readonly width: Width;
  readonly signed: boolean;
}

export interface State extends Env, Flow<Word> {
  readonly base: Base;
  /** El número, no sus bits, para que sobreviva a los cambios de ancho. */
  readonly memory: bigint | null;
  readonly history: readonly HistoryEntry[];
  readonly error: ErrorCode | null;
  /** Se intentó escribir un número que no cabe. No interrumpe la cuenta; lo retira la siguiente acción. */
  readonly outOfRange: boolean;
  /** Se pulsó ± antes que la primera cifra: el número que empieza será negativo. Un entero no distingue -0. */
  readonly minus: boolean;
  /** Cifras a la derecha del cursor; 0 es el final. */
  readonly caret: number;
}

export type Action =
  | { type: 'digit'; digit: number }
  | { type: 'operation'; id: string }
  | { type: 'open' | 'close' | 'equals' | 'backspace' | 'clear' | 'clearEntry' }
  | { type: 'base'; base: Base }
  | { type: 'width'; width: Width }
  | { type: 'sign'; signed: boolean }
  | { type: 'bit'; index: number }
  | { type: 'enter'; value: bigint }
  | { type: 'caret'; after: number }
  | { type: 'memory'; op: 'store' | 'recall' | 'add' | 'subtract' | 'clear' }
  | { type: 'recall'; index: number }
  | { type: 'clearHistory' };

export const initialState: State = {
  base: 10, width: 64, signed: true, carry: false, value: 0n, tokens: [], mode: 'result',
  repeat: null, memory: null, history: [], error: null, outOfRange: false, minus: false, caret: 0,
};

/** Las operaciones binarias con el ancho y el signo actuales; va anotando el acarreo. */
function arithmetic(state: State): Algebra<Word> & { readonly carry: boolean } {
  let { carry } = state;
  return {
    precedence: (id) => binaryOperation(id).precedence,
    apply(id, a, b) {
      const result = evaluate.binary(binaryOperation(id), a, b, { ...state, carry });
      carry = result.carry;
      return result.value;
    },
    get carry() {
      return carry;
    },
  };
}

const cleared = (state: State): State => ({ ...state, minus: false, value: 0n, tokens: [], mode: 'result', repeat: null, carry: false });

/** El valor tal como se escribe en la base activa. */
const shown = (state: State): bigint => (state.base === 10 ? read(state.value, state) : state.value);

/** Mayor y menor número que se puede escribir. Solo DEC admite negativos; el resto muestra bits. */
function limits({ base, width, signed }: State): readonly [min: bigint, max: bigint] {
  const size = 1n << BigInt(width);
  return base === 10 && signed ? [-size / 2n, size / 2n - 1n] : [0n, size - 1n];
}

/** Deja el valor como estaba. */
const rejected = (state: State): State => ({ ...state, outOfRange: true });

/** Parte las cifras del valor por el cursor, sin el signo. */
function atCaret(state: State): { high: bigint; low: bigint; unit: bigint; negative: boolean } {
  const value = state.mode === 'typing' ? shown(state) : 0n;
  const size = value < 0n ? -value : value;
  const unit = BigInt(state.base) ** BigInt(state.caret);
  return { high: size / unit, low: size % unit, unit, negative: value < 0n || state.minus };
}

/** Solo DEC con signo admite negativos. */
const admitsMinus = ({ base, signed }: State): boolean => base === 10 && signed;

/** El cursor y el signo pendiente solo existen mientras se escribe. */
export function tidy(state: State): State {
  if (state.minus && (state.mode !== 'typing' || state.value !== 0n || !admitsMinus(state))) state = { ...state, minus: false };
  if (state.caret === 0) return state;
  const value = shown(state);
  const digits = value === 0n ? 0 : (value < 0n ? -value : value).toString(state.base).length;
  const caret = state.mode === 'typing' ? Math.max(0, Math.min(state.caret, digits)) : 0;
  return caret === state.caret ? state : { ...state, caret };
}

type Handlers = { [K in Action['type']]: (state: State, action: Extract<Action, { type: K }>) => State };

/** Un comando por acción. Son funciones puras: (estado, acción) → estado. */
const handlers: Handlers = {
  digit(state, { digit }) {
    if (digit >= state.base) return state;
    const { high, low, unit, negative } = atCaret(state);
    const size = (high * BigInt(state.base) + BigInt(digit)) * unit + low;
    const next = negative ? -size : size;
    const [min, max] = limits(state);
    return next < min || next > max ? rejected(state) : placeOperand(state, wrap(next, state.width), 'typing');
  },

  operation(state, { id }) {
    const op = operations.get(id);
    if (op.arity === 2) return pushOperator(state, id, arithmetic(state));
    // Con el número aún por empezar, ± es su primera pulsación.
    const starting = state.mode === 'waiting' || (state.mode !== 'closed' && state.value === 0n);
    if (id === 'neg' && starting && admitsMinus(state)) return { ...placeOperand(state, 0n, 'typing'), minus: !state.minus };
    const { value, carry } = evaluate.unary(op, state.value, state);
    const mode = op.keepsTyping && state.mode === 'typing' ? 'typing' : 'result';
    return { ...placeOperand(state, value, mode), carry };
  },

  open: (state) => openParen(state, 0n),
  close: (state) => closeParen(state, arithmetic(state)),

  equals(state) {
    const math = arithmetic(state);
    const { flow, done } = equals(state, math);
    if (!done) return flow;
    const entry: HistoryEntry = { tokens: done, value: flow.value, width: state.width, signed: state.signed };
    return { ...flow, carry: math.carry, history: [entry, ...state.history].slice(0, HISTORY_LIMIT) };
  },

  backspace(state) {
    if (state.mode !== 'typing') return state;
    const { high, low, unit, negative } = atCaret(state);
    const size = (high / BigInt(state.base)) * unit + low;
    return { ...state, minus: false, value: wrap(negative ? -size : size, state.width) };
  },

  clear: cleared,
  clearEntry: (state) => ({ ...placeOperand(state, 0n, 'typing'), minus: false }),

  // El número deja de estar «escribiéndose»: seguir en otra base mezclaría dígitos.
  base: (state, { base }) =>
    base === state.base ? state : { ...state, base, mode: state.mode === 'typing' ? 'result' : state.mode },

  width(state, { width }) {
    if (width === state.width) return state;
    const cast = (word: Word) => resize(word, state.width, width, state.signed);
    return {
      ...state, width, value: cast(state.value),
      tokens: state.tokens.map((t) => (t.type === 'number' ? { ...t, value: cast(t.value) } : t)),
      repeat: state.repeat && { id: state.repeat.id, rhs: cast(state.repeat.rhs) },
    };
  },

  // Cambia la lectura, no los bits.
  sign: (state, { signed }) =>
    signed === state.signed ? state : { ...state, signed, mode: state.mode === 'typing' ? 'result' : state.mode },

  bit: (state, { index }) =>
    index >= state.width ? state : placeOperand(state, state.value ^ (1n << BigInt(index))),

  enter(state, { value }) {
    const [min, max] = limits(state);
    if (value < min || value > max) return rejected(state);
    return { ...placeOperand(state, wrap(value, state.width)), repeat: null };
  },

  // Pulsar en un resultado permite corregirlo.
  caret: (state, { after }) => ({ ...placeOperand(state, state.value, 'typing'), caret: after }),

  memory(state, { op }) {
    const current = read(state.value, state);
    const memory = state.memory ?? 0n;
    switch (op) {
      case 'store': return { ...state, memory: current };
      case 'add': return { ...state, memory: BigInt.asIntN(64, memory + current) };
      case 'subtract': return { ...state, memory: BigInt.asIntN(64, memory - current) };
      case 'clear': return { ...state, memory: null };
      case 'recall': return state.memory === null ? state : { ...placeOperand(state, wrap(memory, state.width)), repeat: null };
    }
  },

  recall(state, { index }) {
    const entry = state.history[index];
    return entry ? { ...placeOperand(state, resize(entry.value, entry.width, state.width, entry.signed)), repeat: null } : state;
  },

  clearHistory: (state) => ({ ...state, history: [] }),
};

/** Con un error en pantalla solo se admite lo que parte de cero o no toca el valor. */
const ALLOWED_ON_ERROR = new Set<Action['type']>([
  'digit', 'enter', 'open', 'backspace', 'clear', 'clearEntry', 'base', 'width', 'sign', 'recall', 'clearHistory',
]);

export function reduce(state: State, action: Action): State {
  if (state.error !== null) {
    if (!ALLOWED_ON_ERROR.has(action.type)) return state;
    state = { ...state, error: null };
  }
  if (state.outOfRange) state = { ...state, outOfRange: false };
  try {
    return tidy((handlers[action.type] as (s: State, a: Action) => State)(state, action));
  } catch (error) {
    if (!(error instanceof CalcError)) throw error;
    return { ...cleared(state), caret: 0, error: error.code as ErrorCode };
  }
}

