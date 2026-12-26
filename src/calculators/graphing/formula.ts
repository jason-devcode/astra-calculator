/** Lee una expresión escrita como en un cuaderno —`2x² − sin x`—. El árbol sirve para calcularla (`compile`) y para componerla (`typeset.ts`). */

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

/** Trozo del texto escrito, `[from, to)`. */
export interface Span {
  readonly from: number;
  readonly to: number;
}
type Token = Span & { readonly type: 'number' | 'name' | 'symbol' | 'end'; readonly text: string };

const SYMBOLS: Readonly<Record<string, string>> = { '×': '*', '·': '*', '÷': '/', ':': '/', '−': '-', '–': '-' };
const TOKEN = /(\d+(?:[.,]\d*)?|[.,]\d+)|([\p{L}]+)|(\S)/gu;

function tokenize(source: string, lookup: Lookup, lenient: boolean): Token[] {
  const tokens: Token[] = [];
  for (const { 0: text, 1: number, 2: word, index } of source.matchAll(TOKEN)) {
    const push = (type: Token['type'], shown: string, from: number, to: number): void => void tokens.push({ type, text: shown, from, to });
    if (word) {
      let from = index;
      for (const name of split(word, lookup, lenient)) push('name', name, from, (from += name.length));
    } else push(number ? 'number' : 'symbol', number ?? SYMBOLS[text] ?? text, index, index + text.length);
  }
  return [...tokens, { type: 'end', text: '', from: source.length, to: source.length }];
}

/** Letras seguidas: `xsin` es x · sin, y `ab` es a · b si ambas existen. */
function split(word: string, lookup: Lookup, lenient: boolean): string[] {
  const letters = word.toLowerCase();
  const nameAt = (i: number): string | undefined =>
    NAMES.find((name) => letters.startsWith(name, i)) ?? (lenient || lookup(letters[i]!) !== undefined ? letters[i] : undefined);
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

const toNumber = (text: string): number => Number(text.replace(',', '.'));

/** Cada nodo recuerda de qué trozo del texto sale, para llevar el cursor a él. */
export type Node = Span & (
  | { readonly type: 'number' | 'name'; readonly text: string }
  /** Lo que falta por escribir. Solo aparece al componer. */
  | { readonly type: 'hole' }
  | { readonly type: 'negative' | 'positive' | 'root'; readonly a: Node }
  | { readonly type: 'bars' | 'group'; readonly a: Node; readonly closed: boolean }
  /** `sign` es dónde está el signo; null en un producto sin él. */
  | { readonly type: '+' | '-' | '*' | '/' | '^'; readonly a: Node; readonly b: Node; readonly sign: Span | null }
  | { readonly type: 'call'; readonly name: string; readonly nameTo: number; readonly power: number; readonly inverse: boolean; readonly a: Node }
);

/**
 * Análisis descendente. De menos a más prioridad:
 * suma → producto (también implícito) → signo → potencia → elemento.
 * Con `lenient` acepta lo que está a medio escribir y cualquier letra.
 */
export function parse(source: string, lookup: Lookup = () => undefined, lenient = false): Node {
  const tokens = tokenize(source, lookup, lenient);
  let position = 0;
  let inBars = false; // dentro de |…|, la siguiente barra cierra
  const peek = (ahead = 0): Token => tokens[Math.min(position + ahead, tokens.length - 1)]!;
  const is = (...symbols: string[]): boolean => peek().type === 'symbol' && symbols.includes(peek().text);
  const isFunction = ({ type, text }: Token): boolean => type === 'name' && (FUNCTIONS.has(text) || typeof lookup(text) === 'function');
  const startsElement = (): boolean => peek().type === 'number' || peek().type === 'name' || is('(', '√') || (!inBars && is('|'));
  const fail = ({ type, text, from, to }: Token): Node => {
    if (type === 'end' && lenient) return { type: 'hole', from, to };
    throw new FormulaError(type === 'end' ? 'incomplete' : 'unexpected', text);
  };

  /** Falta un número o una letra: a medio escribir es un hueco. */
  const missing = ({ from }: Token): Node => {
    if (lenient) return { type: 'hole', from, to: from };
    throw new FormulaError('incomplete');
  };

  /** Une dos nodos con el signo actual, o sin signo. */
  function join(a: Node, type: '+' | '-' | '*' | '/' | '^', signed: boolean, right: () => Node): Node {
    const sign = signed ? tokens[position++]! : null;
    const b = right();
    return { type, a, b, sign, from: a.from, to: Math.max(b.to, sign?.to ?? 0) };
  }

  function sum(): Node {
    let a = product();
    while (is('+', '-')) a = join(a, peek().text as '+' | '-', true, product);
    return a;
  }

  function product(): Node {
    let a = signed();
    for (;;) {
      if (is('*', '/')) a = join(a, peek().text as '*' | '/', true, signed);
      else if (startsElement()) a = join(a, '*', false, signed);
      else return a;
    }
  }

  function signed(): Node {
    if (!is('+', '-')) return power();
    const { text, from } = tokens[position++]!;
    const a = signed();
    return { type: text === '-' ? 'negative' : 'positive', a, from, to: a.to };
  }

  function power(): Node {
    let a = element();
    while (is('²', '³')) {
      a = join(a, '^', false, () => {
        const { from, to } = peek();
        return { type: 'number', text: String(superscript()), from, to };
      });
    }
    return is('^') ? join(a, '^', true, signed) : a; // por la derecha: 2^3^2 = 2^9
  }

  const superscript = (): number => (tokens[position++]!.text === '²' ? 2 : 3);

  /** Hasta `closing`. Un paréntesis dentro de barras puede tener sus propias barras. */
  function enclosed(closing: ')' | '|'): Node {
    const { from } = tokens[position - 1]!;
    const outer = inBars;
    inBars = closing === '|';
    const a = sum();
    const { to } = peek();
    const closed = is(closing);
    if (closed) position++;
    else fail(peek());
    inBars = outer;
    return { type: closing === '|' ? 'bars' : 'group', a, closed, from, to };
  }

  function element(): Node {
    const token = peek();
    if (is(')') || (inBars && is('|')) || (lenient && is('+', '-', '*', '/', '^', '²', '³'))) return missing(token);
    if (token.type !== 'end') position++;
    const { type, text, from, to } = token;
    if (type === 'number') return tokens[position - 2]?.type === 'number' ? fail(token) : { type, text, from, to }; // «1.2.3» no es 1,2 × 0,3
    if (type === 'name') return isFunction(token) ? call(token) : { type, text, from, to };
    if (text === '(') return enclosed(')');
    if (text === '|' && !inBars) return enclosed('|');
    if (text === '√') {
      const a = power(); // √4x es √4 · x
      return { type: 'root', a, from, to: a.to };
    }
    return fail(token);
  }

  /** `sin(x)`, `sin x`, `sin 2x`, `sin²x`, que es (sin x)², y `sin^-1(x)`. */
  function call({ text: name, from, to: nameTo }: Token): Node {
    let n = 1;
    let inverse = false;
    if (is('²', '³')) n = superscript();
    else if (is('^') && peek(1).type === 'number') {
      n = toNumber(peek(1).text);
      position += 2;
    } else if (INVERSES.has(name) && is('^') && peek(1).text === '-' && peek(2).text === '1') {
      inverse = true;
      position += 3;
    }
    const a = is('(') ? element() : looseArgument();
    return { type: 'call', name, nameTo, power: n, inverse, a, from, to: a.to };
  }

  /** Sin paréntesis, el argumento llega hasta el siguiente signo, función o paréntesis. */
  function looseArgument(): Node {
    let a = is('-') ? signed() : power();
    while (peek().type === 'number' || (peek().type === 'name' && !isFunction(peek()))) a = join(a, '*', false, power);
    return a;
  }

  const tree = sum();
  if (peek().type !== 'end') fail(peek());
  return tree;
}

/** Nombres de una letra que usa un texto, exista o no lo que nombran. */
export const namesIn = (source: string): Set<string> =>
  new Set(tokenize(source, () => undefined, true).filter(({ type, text }) => type === 'name' && !NAMES.includes(text)).map(({ text }) => text));

export interface Compiled {
  readonly formula: Formula;
  readonly usesX: boolean;
  readonly usesY: boolean;
}

export function compile(source: string, lookup: Lookup = () => undefined): Compiled {
  const used = new Set<string>();

  function build(node: Node): Formula {
    switch (node.type) {
      case 'number': {
        const value = toNumber(node.text);
        return () => value;
      }
      case 'name': {
        used.add(node.text);
        if (node.text === 'x') return (x) => x;
        if (node.text === 'y') return (_, y) => y;
        const value = CONSTANTS.get(node.text) ?? (lookup(node.text) as number);
        return () => value;
      }
      case 'call': {
        const user = FUNCTIONS.has(node.name) ? undefined : (lookup(node.name) as Formula);
        const f: Real = user ? (x) => user(x, 0) : (node.inverse ? INVERSES : FUNCTIONS).get(node.name)!;
        const a = build(node.a), n = node.power;
        return n === 1 ? (x, y) => f(a(x, y)) : (x, y) => f(a(x, y)) ** n;
      }
      case 'hole': throw new FormulaError('incomplete');
      case 'group': case 'positive': return build(node.a);
      case 'negative': case 'root': case 'bars': {
        const a = build(node.a);
        if (node.type === 'negative') return (x, y) => -a(x, y);
        return node.type === 'root' ? (x, y) => Math.sqrt(a(x, y)) : (x, y) => Math.abs(a(x, y));
      }
      default: {
        const a = build(node.a), b = build(node.b);
        switch (node.type) {
          case '+': return (x, y) => a(x, y) + b(x, y);
          case '-': return (x, y) => a(x, y) - b(x, y);
          case '*': return (x, y) => a(x, y) * b(x, y);
          case '/': return (x, y) => a(x, y) / b(x, y);
          case '^': return (x, y) => a(x, y) ** b(x, y);
        }
      }
    }
  }

  const formula = build(parse(source, lookup));
  return { formula, usesX: used.has('x'), usesY: used.has('y') };
}
