/**
 * Lo que toda calculadora de expresiones hace igual: encadenar operandos y operadores,
 * paréntesis, precedencia y repetir con `=`. No sabe qué es un número: `T` lo decide cada una.
 */

export type Token<T, N = never> =
  | { readonly type: 'number'; readonly value: T; readonly note?: N | undefined }
  | { readonly type: 'operator'; readonly id: string }
  | { readonly type: 'open' }
  | { readonly type: 'close' };

/** Operaciones binarias de una calculadora (Strategy). */
export interface Algebra<T> {
  /** Mayor se evalúa antes; a igualdad, de izquierda a derecha. */
  precedence(id: string): number;
  apply(id: string, a: T, b: T): T;
}

export interface Flow<T, N = never> {
  /** Lo que se ve en pantalla. */
  readonly value: T;
  /** Cómo se obtuvo `value`, si la calculadora quiere contarlo en la expresión. */
  readonly note?: N | undefined;
  /** Expresión pendiente, sin incluir `value`. */
  readonly tokens: readonly Token<T, N>[];
  /**
   * typing: escribiendo `value` · result: `value` está terminado ·
   * waiting: falta un operando · closed: el operando es el paréntesis recién cerrado.
   */
  readonly mode: 'typing' | 'result' | 'waiting' | 'closed';
  /** Última operación, para repetirla con `=`. */
  readonly repeat: { readonly id: string; readonly rhs: T } | null;
}

/** Error esperable de cálculo. El motor no contiene frases: el texto es `error.<code>` en `i18n/`. */
export class CalcError<Code extends string = string> extends Error {
  constructor(readonly code: Code) {
    super(code);
  }
}

export const HISTORY_LIMIT = 50;
export const TOKEN_LIMIT = 500;

type AnyFlow = Flow<any, any>;

export const idle = <T>(zero: T): Flow<T> => ({ value: zero, tokens: [], mode: 'result', repeat: null });

function openCount(tokens: readonly Token<unknown, unknown>[]): number {
  let depth = 0;
  for (const { type } of tokens) depth += type === 'open' ? 1 : type === 'close' ? -1 : 0;
  return depth;
}

/**
 * Shunting-yard. Con `partial`, devuelve lo que ya se puede calcular al final de una
 * expresión incompleta: `2 + 3 +` da 5 y `2 + 3 ×` da 3.
 */
export function evaluate<T>(tokens: readonly Token<T, unknown>[], math: Algebra<T>, partial = false): T | undefined {
  const values: T[] = [];
  const pending: string[] = [];
  const PAREN = '(';

  const applyWhile = (test: (id: string) => boolean): void => {
    for (let id = pending.at(-1); id !== undefined && id !== PAREN && test(id); id = pending.at(-1)) {
      pending.pop();
      const b = values.pop()!;
      values.push(math.apply(id, values.pop()!, b));
    }
  };

  for (const token of tokens) {
    if (token.type === 'number') values.push(token.value);
    else if (token.type === 'open') pending.push(PAREN);
    else if (token.type === 'close') {
      applyWhile(() => true);
      pending.pop();
    } else {
      const precedence = math.precedence(token.id);
      applyWhile((previous) => math.precedence(previous) >= precedence);
      pending.push(token.id);
    }
  }
  if (!partial) applyWhile(() => true);
  return values.at(-1);
}

/** Coloca `value` como operando actual; si había un paréntesis cerrado, lo sustituye. */
export function placeOperand<F extends AnyFlow>(flow: F, value: F['value'], mode: Flow<unknown>['mode'] = 'result', note?: F['note']): F {
  let { tokens } = flow;
  if (flow.mode === 'closed') {
    let start = tokens.length;
    let depth = 0;
    do {
      const type = tokens[--start]!.type;
      depth += type === 'close' ? 1 : type === 'open' ? -1 : 0;
    } while (depth > 0);
    tokens = tokens.slice(0, start);
  }
  return { ...flow, tokens, value, mode, note };
}

/** Expresión con el operando actual ya incluido. */
const committed = (flow: AnyFlow): readonly Token<any, any>[] =>
  flow.mode === 'closed' ? flow.tokens : [...flow.tokens, { type: 'number', value: flow.value, note: flow.note }];

function assertRoom(tokens: readonly unknown[]): void {
  if (tokens.length >= TOKEN_LIMIT) throw new CalcError('tooLong');
}

export function pushOperator<F extends AnyFlow>(flow: F, id: string, math: Algebra<F['value']>): F {
  const replaces = flow.mode === 'waiting' && flow.tokens.at(-1)?.type === 'operator';
  const operands = replaces ? flow.tokens.slice(0, -1) : committed(flow);
  assertRoom(operands);
  const tokens = [...operands, { type: 'operator', id } as const];
  return { ...flow, tokens, mode: 'waiting', value: evaluate(tokens, math, true), note: undefined };
}

export function openParen<F extends AnyFlow>(flow: F, zero: F['value']): F {
  assertRoom(flow.tokens);
  const { tokens } = placeOperand(flow, zero);
  return { ...flow, tokens: [...tokens, { type: 'open' }], value: zero, mode: 'waiting', note: undefined };
}

export function closeParen<F extends AnyFlow>(flow: F, math: Algebra<F['value']>): F {
  if (openCount(flow.tokens) === 0) return flow;
  const tokens = [...committed(flow), { type: 'close' } as const];
  return { ...flow, tokens, mode: 'closed', value: evaluate(tokens, math, true), note: undefined };
}

/** `done` es la expresión calculada, para el historial; null si no había nada que calcular. */
export function equals<F extends AnyFlow>(flow: F, math: Algebra<F['value']>): { flow: F; done: F['tokens'] | null } {
  const tokens = [...committed(flow)];
  if (tokens.length === 1) {
    if (!flow.repeat || flow.mode !== 'result') return { flow: { ...flow, mode: 'result', repeat: null }, done: null };
    tokens.push({ type: 'operator', id: flow.repeat.id }, { type: 'number', value: flow.repeat.rhs });
  }
  for (let n = openCount(tokens); n > 0; n--) tokens.push({ type: 'close' });
  const last = tokens.at(-1)!;
  const operator = tokens.at(-2);
  const repeat = last.type === 'number' && operator?.type === 'operator' ? { id: operator.id, rhs: last.value } : null;
  return { flow: { ...flow, value: evaluate(tokens, math), note: undefined, tokens: [], mode: 'result', repeat }, done: tokens };
}
