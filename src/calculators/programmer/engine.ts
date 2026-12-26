import { CalcError, type Base, type Env, type Width, type Word } from './contracts';
import { evaluate, type Token } from './evaluate';
import { operations } from './operations';
import { read, resize, wrap } from './word';

export const HISTORY_LIMIT = 50;
const TOKEN_LIMIT = 500;

export interface HistoryEntry {
  readonly tokens: readonly Token[];
  readonly value: Word;
  readonly width: Width;
  readonly signed: boolean;
}

export interface State extends Env {
  readonly base: Base;
  /** Lo que se ve en pantalla. */
  readonly value: Word;
  /** Expresión pendiente, sin incluir `value`. */
  readonly tokens: readonly Token[];
  /**
   * typing: escribiendo `value` · result: `value` está terminado ·
   * waiting: falta un operando · closed: el operando es el paréntesis recién cerrado.
   */
  readonly mode: 'typing' | 'result' | 'waiting' | 'closed';
  /** Última operación, para repetirla con `=`. */
  readonly repeat: { readonly id: string; readonly rhs: Word } | null;
  /** El número, no sus bits, para que sobreviva a los cambios de ancho. */
  readonly memory: bigint | null;
  readonly history: readonly HistoryEntry[];
  readonly error: string | null;
  /** Aviso pasajero que no interrumpe la cuenta; lo retira la siguiente acción. */
  readonly notice: string | null;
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
  | { type: 'memory'; op: 'store' | 'recall' | 'add' | 'subtract' | 'clear' }
  | { type: 'recall'; index: number }
  | { type: 'clearHistory' };

export const initialState: State = {
  base: 10, width: 64, signed: true, carry: false, value: 0n, tokens: [], mode: 'result',
  repeat: null, memory: null, history: [], error: null, notice: null,
};

const number = (value: Word): Token => ({ type: 'number', value });

export function openParens(tokens: readonly Token[]): number {
  let depth = 0;
  for (const { type } of tokens) depth += type === 'open' ? 1 : type === 'close' ? -1 : 0;
  return depth;
}

/** Coloca `value` como operando actual; si había un paréntesis cerrado, lo sustituye. */
function setOperand(state: State, value: Word, mode: State['mode'] = 'result'): State {
  let { tokens } = state;
  if (state.mode === 'closed') {
    let start = tokens.length;
    let depth = 0;
    do {
      const type = tokens[--start]!.type;
      depth += type === 'close' ? 1 : type === 'open' ? -1 : 0;
    } while (depth > 0);
    tokens = tokens.slice(0, start);
  }
  return { ...state, tokens, value, mode };
}

/** Expresión con el operando actual ya incluido. */
const committed = (state: State): readonly Token[] =>
  state.mode === 'closed' ? state.tokens : [...state.tokens, number(state.value)];

function binary(state: State, id: string): State {
  const replaces = state.mode === 'waiting' && state.tokens.at(-1)?.type === 'operator';
  const operands = replaces ? state.tokens.slice(0, -1) : committed(state);
  if (operands.length >= TOKEN_LIMIT) throw new CalcError('La expresión es demasiado larga');
  const tokens: Token[] = [...operands, { type: 'operator', id }];
  return { ...state, tokens, mode: 'waiting', value: evaluate.expression(tokens, state, true).value };
}

const cleared = (state: State): State => ({ ...state, value: 0n, tokens: [], mode: 'result', repeat: null, carry: false });

/** El valor tal como se escribe en la base activa. */
const shown = (state: State): bigint => (state.base === 10 ? read(state.value, state) : state.value);

/** Mayor y menor número que se puede escribir. Solo DEC admite negativos; el resto muestra bits. */
function limits({ base, width, signed }: State): readonly [min: bigint, max: bigint] {
  const size = 1n << BigInt(width);
  return base === 10 && signed ? [-size / 2n, size / 2n - 1n] : [0n, size - 1n];
}

const NAMES: Record<Width, string> = { 8: 'BYTE', 16: 'WORD', 32: 'DWORD', 64: 'QWORD' };
// Con 32 y 64 bits las potencias se leen mejor que diez o veinte cifras.
const RANGES: Record<Width, readonly [signed: string, unsigned: string]> = {
  8: ['de −128 a 127', 'de 0 a 255'],
  16: ['de −32.768 a 32.767', 'de 0 a 65.535'],
  32: ['de −2³¹ a 2³¹−1', 'de 0 a 2³²−1'],
  64: ['de −2⁶³ a 2⁶³−1', 'de 0 a 2⁶⁴−1'],
};

/** Deja el valor como estaba y explica qué números caben. */
function rejected(state: State): State {
  const { base, width, signed } = state;
  const range = RANGES[width][signed ? 0 : 1];
  const notice = base === 10 ? `${NAMES[width]} ${signed ? 'con' : 'sin'} signo: ${range}` : `${NAMES[width]}: caben ${width} bits`;
  return { ...state, notice };
}

type Handlers = { [K in Action['type']]: (state: State, action: Extract<Action, { type: K }>) => State };

/** Un comando por acción. Son funciones puras: (estado, acción) → estado. */
const handlers: Handlers = {
  digit(state, { digit }) {
    if (digit >= state.base) return state;
    const typing = state.mode === 'typing';
    const base = BigInt(state.base);
    const current = typing ? shown(state) : 0n;
    const next = current * base + BigInt(current < 0n ? -digit : digit);
    const [min, max] = limits(state);
    return next < min || next > max ? rejected(state) : setOperand(state, wrap(next, state.width), 'typing');
  },

  operation(state, { id }) {
    const op = operations.get(id);
    if (op.arity === 2) return binary(state, id);
    const { value, carry } = evaluate.unary(op, state.value, state);
    const mode = op.keepsTyping && state.mode === 'typing' ? 'typing' : 'result';
    return { ...setOperand(state, value, mode), carry };
  },

  open(state) {
    if (state.tokens.length >= TOKEN_LIMIT) throw new CalcError('La expresión es demasiado larga');
    const { tokens } = setOperand(state, 0n);
    return { ...state, tokens: [...tokens, { type: 'open' }], value: 0n, mode: 'waiting' };
  },

  close(state) {
    if (openParens(state.tokens) === 0) return state;
    const tokens: Token[] = [...committed(state), { type: 'close' }];
    return { ...state, tokens, mode: 'closed', value: evaluate.expression(tokens, state, true).value };
  },

  equals(state) {
    let tokens = [...committed(state)];
    if (tokens.length === 1) {
      if (!state.repeat || state.mode !== 'result') return { ...state, mode: 'result', repeat: null };
      tokens.push({ type: 'operator', id: state.repeat.id }, number(state.repeat.rhs));
    }
    for (let n = openParens(tokens); n > 0; n--) tokens.push({ type: 'close' });
    const { value, carry } = evaluate.expression(tokens, state);
    const last = tokens.at(-1)!;
    const operator = tokens.at(-2);
    const entry: HistoryEntry = { tokens, value, width: state.width, signed: state.signed };
    return {
      ...state, value, carry, tokens: [], mode: 'result',
      repeat: last.type === 'number' && operator?.type === 'operator' ? { id: operator.id, rhs: last.value } : null,
      history: [entry, ...state.history].slice(0, HISTORY_LIMIT),
    };
  },

  backspace(state) {
    if (state.mode !== 'typing') return state;
    return { ...state, value: wrap(shown(state) / BigInt(state.base), state.width) };
  },

  clear: cleared,
  clearEntry: (state) => setOperand(state, 0n, 'typing'),

  // El número deja de estar «escribiéndose»: seguir en otra base mezclaría dígitos.
  base: (state, { base }) =>
    base === state.base ? state : { ...state, base, mode: state.mode === 'typing' ? 'result' : state.mode },

  width(state, { width }) {
    if (width === state.width) return state;
    const cast = (word: Word) => resize(word, state.width, width, state.signed);
    return {
      ...state, width, value: cast(state.value),
      tokens: state.tokens.map((t) => (t.type === 'number' ? number(cast(t.value)) : t)),
      repeat: state.repeat && { id: state.repeat.id, rhs: cast(state.repeat.rhs) },
    };
  },

  // Cambia la lectura, no los bits.
  sign: (state, { signed }) =>
    signed === state.signed ? state : { ...state, signed, mode: state.mode === 'typing' ? 'result' : state.mode },

  bit: (state, { index }) =>
    index >= state.width ? state : setOperand(state, state.value ^ (1n << BigInt(index))),

  enter(state, { value }) {
    const [min, max] = limits(state);
    if (value < min || value > max) return rejected(state);
    return { ...setOperand(state, wrap(value, state.width)), repeat: null };
  },

  memory(state, { op }) {
    const current = read(state.value, state);
    const memory = state.memory ?? 0n;
    switch (op) {
      case 'store': return { ...state, memory: current };
      case 'add': return { ...state, memory: BigInt.asIntN(64, memory + current) };
      case 'subtract': return { ...state, memory: BigInt.asIntN(64, memory - current) };
      case 'clear': return { ...state, memory: null };
      case 'recall': return state.memory === null ? state : { ...setOperand(state, wrap(memory, state.width)), repeat: null };
    }
  },

  recall(state, { index }) {
    const entry = state.history[index];
    return entry ? { ...setOperand(state, resize(entry.value, entry.width, state.width, entry.signed)), repeat: null } : state;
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
  if (state.notice !== null) state = { ...state, notice: null };
  try {
    return (handlers[action.type] as (s: State, a: Action) => State)(state, action);
  } catch (error) {
    if (!(error instanceof CalcError)) throw error;
    return { ...cleared(state), error: error.message };
  }
}

