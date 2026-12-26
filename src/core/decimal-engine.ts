/**
 * Motor común a las calculadoras de decimales: escribir números, encadenar operaciones, memoria e
 * historial. Cada una aporta sus operaciones y, si las necesita, sus propias acciones.
 *
 * `C` son los ajustes de los que dependen sus funciones, como la unidad de los ángulos.
 */
import { add, formatDecimal, settle, sub, ZERO, type Decimal } from './decimal';
import { caretLimit, erase, flipSign, insert, startExponent, valueOf, type Entry } from './entry';
import {
  CalcError, closeParen, equals, HISTORY_LIMIT, idle, openParen, placeOperand, pushOperator, type Algebra, type Flow, type Token,
} from './flow';
import type { Registry } from './registry';

interface OperationInfo {
  readonly id: string;
  /** Texto de la tecla, igual en todos los idiomas. Su nombre accesible es `op.<id>` en `i18n/`. */
  readonly label: string;
  /** `event.key` que la activan. */
  readonly keys?: readonly string[];
}

export interface ConstantOperation extends OperationInfo {
  readonly arity: 0;
  value(): Decimal;
}

export interface UnaryOperation<C = object> extends OperationInfo {
  readonly arity: 1;
  /** Cómo se escribe en la expresión. Por defecto, `label(x)`. */
  write?(argument: string, context: C): string;
  /** `flow` es la cuenta en curso, para las que dependen de lo anterior, como el porcentaje. */
  apply(x: Decimal, context: C, flow: Flow<Decimal, unknown>): Decimal;
}

export interface BinaryOperation extends OperationInfo {
  readonly arity: 2;
  /** Mayor se evalúa antes; a igualdad, de izquierda a derecha. */
  readonly precedence: number;
  /** Cómo se escribe entre los operandos. Por defecto, `label`. */
  readonly infix?: string;
  apply(a: Decimal, b: Decimal): Decimal;
}

export type DecimalOperation<C = object> = ConstantOperation | UnaryOperation<C> | BinaryOperation;

/** Funciones aplicadas a un número, en orden: permite escribir `√(9)` en vez de `3`. */
export interface Note<C = object> {
  readonly from: Decimal;
  readonly calls: readonly ({ readonly id: string } & C)[];
}
const CALLS_LIMIT = 8;

export interface HistoryEntry<C = object> {
  readonly tokens: readonly Token<Decimal, Note<C>>[];
  readonly value: Decimal;
}

export interface DecimalState<C = object> extends Flow<Decimal, Note<C>> {
  /** Lo que se está escribiendo; null si `value` es un resultado. */
  readonly entry: Entry | null;
  /** Caracteres de `entry` a la derecha del cursor; 0 es el final. */
  readonly caret: number;
  /** Mostrar siempre en notación exponencial. */
  readonly exponential: boolean;
  readonly memory: Decimal | null;
  readonly history: readonly HistoryEntry<C>[];
  /** Código de `CalcError`; el texto es `error.<código>` en `i18n/`. */
  readonly error: string | null;
}

export type DecimalAction =
  | { type: 'digit'; digit: number }
  | { type: 'operation'; id: string }
  | { type: 'point' | 'exponent' | 'open' | 'close' | 'equals' | 'backspace' | 'clear' | 'clearEntry' }
  | { type: 'enter'; value: Decimal }
  | { type: 'caret'; after: number }
  | { type: 'memory'; op: 'store' | 'recall' | 'add' | 'subtract' | 'clear' }
  | { type: 'recall'; index: number }
  | { type: 'clearHistory' };

export const decimalState = {
  ...idle(ZERO), entry: null, caret: 0, exponential: false, memory: null, history: [], error: null,
} satisfies DecimalState;

/** Las operaciones binarias de un registro como álgebra de `flow`. */
export function algebraOf(operations: Registry<DecimalOperation<any>>): Algebra<Decimal> {
  const binary = (id: string): BinaryOperation => {
    const op = operations.get(id);
    if (op.arity !== 2) throw new Error(`${id} no es binaria`);
    return op;
  };
  return { precedence: (id) => binary(id).precedence, apply: (id, a, b) => binary(id).apply(a, b) };
}

const cleared = <S extends DecimalState<any>>(state: S): S => ({ ...state, ...idle(ZERO), note: undefined, entry: null });

/** Sigue escribiendo, o empieza un número si lo que había era un resultado. */
function write<S extends DecimalState<any>>(state: S, change: (entry: Entry, after: number) => Entry): S {
  const entry = change(state.entry ?? '0', state.caret);
  return { ...placeOperand(state, valueOf(entry), 'typing'), entry };
}
/** Coloca un número ya terminado. */
const put = <S extends DecimalState<any>>(state: S, value: Decimal): S => ({ ...placeOperand(state, value), entry: null, repeat: null });

/** El cursor solo existe dentro de lo que se está escribiendo. */
function clampCaret<S extends DecimalState<any>>(state: S): S {
  const caret = state.entry === null ? 0 : Math.max(0, Math.min(state.caret, caretLimit(state.entry)));
  return caret === state.caret ? state : { ...state, caret };
}

type Handlers<S> = { [K in DecimalAction['type']]: (state: S, action: Extract<DecimalAction, { type: K }>) => S };

/** Con un error en pantalla no hay valor con el que operar. */
const NEEDS_VALUE = new Set<DecimalAction['type']>(['operation', 'close', 'equals', 'exponent', 'memory']);

export function createDecimalReducer<C extends object, S extends DecimalState<C>>(
  operations: Registry<DecimalOperation<C>>,
  contextOf: (state: S) => C,
): (state: S, action: DecimalAction) => S {
  const math = algebraOf(operations);

  /** Un comando por acción. Son funciones puras: (estado, acción) → estado. */
  const handlers: Handlers<S> = {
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
      const context = contextOf(state);
      const call = { id, ...context };
      if (op.arity === 0) return { ...placeOperand(state, op.value(), 'result', { from: ZERO, calls: [call] }), entry: null };
      const value = op.apply(state.value, context, state);
      const note: Note<C> = state.note && state.note.calls.length < CALLS_LIMIT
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

    enter: (state, { value }) => put(state, settle(value)),

    // Pulsar en un resultado permite corregirlo; mientras no se cambie, conserva todas sus cifras.
    caret: (state, { after }) => ({
      ...placeOperand(state, state.value, 'typing'), entry: state.entry ?? formatDecimal(state.value, state.exponential), caret: after,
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

  return (state, action) => {
    if (state.error !== null) {
      const constant = action.type === 'operation' && operations.get(action.id).arity === 0;
      if (NEEDS_VALUE.has(action.type) && !constant) return state;
      state = { ...state, error: null };
    }
    try {
      return clampCaret((handlers[action.type] as (s: S, a: DecimalAction) => S)(state, action));
    } catch (error) {
      if (!(error instanceof CalcError)) throw error;
      return { ...cleared(state), caret: 0, error: error.code };
    }
  };
}
