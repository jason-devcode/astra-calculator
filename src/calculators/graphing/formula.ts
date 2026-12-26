/** Lee una expresión escrita como en un cuaderno —`2x² − sin x`— y la convierte en una función de JavaScript. */

export type Formula = (x: number, y: number) => number;

/** Lo que otras filas definen: un número (`a = 2`) o una función (`f(x) = x²`). undefined si no existe. */
export type Lookup = (name: string) => number | Formula | undefined;

/** `name` es lo que no se entendió. El mensaje es `error.<code>` en `i18n/`. */
export class FormulaError extends Error {
  constructor(readonly code: 'incomplete' | 'unexpected' | 'unknown' | 'cycle' | 'repeated' | 'noEquals' | 'broken', override readonly name = '') {
    super(code);
  }
}

type Real = (x: number) => number;

const FUNCTIONS: ReadonlyMap<string, Real> = new Map(Object.entries({
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
  sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  sen: Math.sin, tg: Math.tan, arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, lg: Math.log10, // otras formas de escribirlas
}));
/** `sin⁻¹(x)` es el arcoseno, no 1/sin(x). */
const INVERSES: ReadonlyMap<string, Real> = new Map(Object.entries({
  sin: Math.asin, sen: Math.asin, cos: Math.acos, tan: Math.atan, tg: Math.atan, sinh: Math.asinh, cosh: Math.acosh, tanh: Math.atanh,
}));
const CONSTANTS: ReadonlyMap<string, number> = new Map(Object.entries({ pi: Math.PI, π: Math.PI, e: Math.E }));
/** De más largo a más corto: en `xsinh(x)` va antes `sinh` que `sin`. */
const NAMES = [...FUNCTIONS.keys(), ...CONSTANTS.keys(), 'x', 'y'].sort((a, b) => b.length - a.length);

type Token = { readonly type: 'number' | 'name' | 'symbol' | 'end'; readonly text: string };

const SYMBOLS: Readonly<Record<string, string>> = { '×': '*', '·': '*', '÷': '/', ':': '/', '−': '-', '–': '-' };
const TOKEN = /(\d+(?:[.,]\d*)?|[.,]\d+)|([\p{L}]+)|(\S)/gu;

function tokenize(source: string, lookup: Lookup): Token[] {
  const tokens: Token[] = [];
  for (const [text, number, word] of source.matchAll(TOKEN)) {
    if (number) tokens.push({ type: 'number', text: number.replace(',', '.') });
    else if (word) tokens.push(...split(word, lookup).map((name) => ({ type: 'name', text: name }) as const));
    else tokens.push({ type: 'symbol', text: SYMBOLS[text] ?? text });
  }
  return [...tokens, { type: 'end', text: '' }];
}

/** Letras seguidas: `xsin` es x · sin, y `ab` es a · b si ambas existen. */
function split(word: string, lookup: Lookup): string[] {
  const letters = word.toLowerCase();
  const nameAt = (i: number): string | undefined =>
    NAMES.find((name) => letters.startsWith(name, i)) ?? (lookup(letters[i]!) === undefined ? undefined : letters[i]);
  const names: string[] = [];
  for (let i = 0; i < letters.length;) {
    const name = nameAt(i);
    // Una letra suelta puede ser un deslizador por crear; si no, se señala la palabra entera.
    if (!name) throw new FormulaError('unknown', i + 1 === letters.length || nameAt(i + 1) ? letters[i] : word);
    names.push(name);
    i += name.length;
  }
  return names;
}

export interface Compiled {
  readonly formula: Formula;
  readonly usesX: boolean;
  readonly usesY: boolean;
}

/**
 * Análisis descendente. De menos a más prioridad:
 * suma → producto (también implícito) → signo → potencia → elemento.
 */
export function compile(source: string, lookup: Lookup = () => undefined): Compiled {
  const tokens = tokenize(source, lookup);
  let position = 0;
  let inBars = false; // dentro de |…|, la siguiente barra cierra
  const peek = (ahead = 0): Token => tokens[Math.min(position + ahead, tokens.length - 1)]!;
  const is = (...symbols: string[]): boolean => peek().type === 'symbol' && symbols.includes(peek().text);
  const isFunction = ({ type, text }: Token): boolean => type === 'name' && (FUNCTIONS.has(text) || typeof lookup(text) === 'function');
  const startsElement = (): boolean => peek().type === 'number' || peek().type === 'name' || is('(', '√') || (!inBars && is('|'));
  const fail = ({ type, text }: Token): never => {
    throw new FormulaError(type === 'end' ? 'incomplete' : 'unexpected', text);
  };

  function sum(): Formula {
    let left = product();
    while (is('+', '-')) {
      const plus = tokens[position++]!.text === '+';
      const a = left, b = product();
      left = plus ? (x, y) => a(x, y) + b(x, y) : (x, y) => a(x, y) - b(x, y);
    }
    return left;
  }

  function product(): Formula {
    let left = signed();
    for (;;) {
      const a = left;
      if (is('/')) {
        position++;
        const b = signed();
        left = (x, y) => a(x, y) / b(x, y);
      } else if (is('*') || startsElement()) {
        if (is('*')) position++;
        const b = signed();
        left = (x, y) => a(x, y) * b(x, y);
      } else return left;
    }
  }

  function signed(): Formula {
    if (is('+', '-')) {
      const minus = tokens[position++]!.text === '-';
      const a = signed();
      return minus ? (x, y) => -a(x, y) : a;
    }
    return power();
  }

  function power(): Formula {
    let base = element();
    while (is('²', '³')) base = raise(base, superscript());
    if (!is('^')) return base;
    position++;
    const exponent = signed(); // por la derecha: 2^3^2 = 2^9
    return (x, y) => base(x, y) ** exponent(x, y);
  }

  const superscript = (): number => (tokens[position++]!.text === '²' ? 2 : 3);
  const raise = (base: Formula, n: number): Formula => (x, y) => base(x, y) ** n;

  /** Hasta `closing`. Un paréntesis dentro de barras puede tener sus propias barras. */
  function enclosed(closing: ')' | '|'): Formula {
    const outer = inBars;
    inBars = closing === '|';
    const inner = sum();
    if (!is(closing)) fail(peek());
    position++;
    inBars = outer;
    return inner;
  }

  function element(): Formula {
    const token = tokens[position++]!;
    const { type, text } = token;
    if (type === 'number') {
      if (tokens[position - 2]?.type === 'number') fail(token); // «1.2.3» no es 1,2 × 0,3
      const value = Number(text);
      return () => value;
    }
    if (type === 'name') {
      if (text === 'x') return (x) => x;
      if (text === 'y') return (_, y) => y;
      const known = FUNCTIONS.get(text);
      if (known) return call(known, INVERSES.get(text));
      const value = CONSTANTS.get(text) ?? lookup(text)!;
      return typeof value === 'number' ? () => value : call((x) => value(x, 0));
    }
    if (text === '(') return enclosed(')');
    if (text === '|' && !inBars) {
      const inner = enclosed('|');
      return (x, y) => Math.abs(inner(x, y));
    }
    if (text === '√') {
      const inner = power(); // √4x es √4 · x
      return (x, y) => Math.sqrt(inner(x, y));
    }
    return fail(token);
  }

  /** `sin(x)`, `sin x`, `sin 2x`, `sin²x`, que es (sin x)², y `sin^-1(x)`. */
  function call(f: Real, inverse?: Real): Formula {
    let n = 1;
    let g = f;
    if (is('²', '³')) n = superscript();
    else if (is('^') && peek(1).type === 'number') {
      n = Number(peek(1).text);
      position += 2;
    } else if (inverse && is('^') && peek(1).text === '-' && peek(2).text === '1') {
      g = inverse;
      position += 3;
    }
    const inner = is('(') ? element() : looseArgument();
    return n === 1 ? (x, y) => g(inner(x, y)) : (x, y) => g(inner(x, y)) ** n;
  }

  /** Sin paréntesis, el argumento llega hasta el siguiente signo, función o paréntesis. */
  function looseArgument(): Formula {
    let left = is('-') ? signed() : power();
    while (peek().type === 'number' || (peek().type === 'name' && !isFunction(peek()))) {
      const a = left, b = power();
      left = (x, y) => a(x, y) * b(x, y);
    }
    return left;
  }

  const formula = sum();
  if (peek().type !== 'end') fail(peek());
  const uses = (name: string): boolean => tokens.some(({ type, text }) => type === 'name' && text === name);
  return { formula, usesX: uses('x'), usesY: uses('y') };
}
