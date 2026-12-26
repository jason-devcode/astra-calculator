/** Lee una función de x escrita como en un cuaderno —`2x² − sin x`— y la convierte en una función de JavaScript. */

export type Formula = (x: number) => number;

/** `at` es la posición en el texto; `name`, lo que no se entendió. El mensaje es `error.<code>` en `i18n/`. */
export class FormulaError extends Error {
  constructor(readonly code: 'incomplete' | 'unexpected' | 'unknown', readonly at: number, override readonly name: string) {
    super(code);
  }
}

const FUNCTIONS: Readonly<Record<string, Formula>> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
  sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  sen: Math.sin, tg: Math.tan, // como se escriben en español
};
const CONSTANTS: Readonly<Record<string, number>> = { pi: Math.PI, π: Math.PI, e: Math.E };
/** De más largo a más corto: en `xsinh(x)` va antes `sinh` que `sin`. */
const NAMES = [...Object.keys(FUNCTIONS), ...Object.keys(CONSTANTS), 'x'].sort((a, b) => b.length - a.length);

type Token = { readonly type: 'number' | 'name' | 'symbol' | 'end'; readonly text: string; readonly at: number };

const SYMBOLS: Readonly<Record<string, string>> = { '×': '*', '·': '*', '÷': '/', ':': '/', '−': '-', '–': '-' };
const TOKEN = /(\d+(?:[.,]\d*)?|[.,]\d+)|([\p{L}]+)|(\S)/gu;

function tokenize(source: string): Token[] {
  const start = /^\s*(?:y|f\s*\(\s*x\s*\))\s*=/i.exec(source)?.[0].length ?? 0; // «y =» o «f(x) =» sobran
  const tokens: Token[] = [];
  for (const { 0: text, 1: number, 2: word, index } of source.slice(start).matchAll(TOKEN)) {
    const at = start + index;
    if (number) tokens.push({ type: 'number', text: number.replace(',', '.'), at });
    else if (!word) tokens.push({ type: 'symbol', text: SYMBOLS[text] ?? text, at });
    else {
      // Letras seguidas: `xsin` es x · sin.
      const letters = word.toLowerCase();
      for (let i = 0; i < letters.length;) {
        const name = NAMES.find((candidate) => letters.startsWith(candidate, i));
        if (!name) throw new FormulaError('unknown', at, word);
        tokens.push({ type: 'name', text: name, at: at + i });
        i += name.length;
      }
    }
  }
  return [...tokens, { type: 'end', text: '', at: source.length }];
}

/**
 * Análisis descendente. De menos a más prioridad:
 * suma → producto (también implícito) → signo → potencia → elemento.
 */
export function compile(source: string): Formula {
  const tokens = tokenize(source);
  let position = 0;
  const peek = (): Token => tokens[position]!;
  const is = (...symbols: string[]): boolean => peek().type === 'symbol' && symbols.includes(peek().text);
  const fail = ({ type, text, at }: Token): never => {
    throw new FormulaError(type === 'end' ? 'incomplete' : 'unexpected', at, text);
  };
  const expectSymbol = (symbol: string): void => {
    if (!is(symbol)) fail(peek());
    position++;
  };

  function sum(): Formula {
    let left = product();
    while (is('+', '-')) {
      const plus = tokens[position++]!.text === '+';
      const a = left, b = product();
      left = plus ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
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
        left = (x) => a(x) / b(x);
      } else if (is('*') || startsElement()) {
        if (is('*')) position++;
        const b = signed();
        left = (x) => a(x) * b(x);
      } else return left;
    }
  }

  const startsElement = (): boolean => peek().type === 'number' || peek().type === 'name' || is('(', '√');

  function signed(): Formula {
    if (is('+', '-')) {
      const minus = tokens[position++]!.text === '-';
      const a = signed();
      return minus ? (x) => -a(x) : a;
    }
    return power();
  }

  function power(): Formula {
    const base = superscript(element());
    if (!is('^')) return base;
    position++;
    const exponent = signed(); // por la derecha: 2^3^2 = 2^9
    return (x) => base(x) ** exponent(x);
  }

  function superscript(base: Formula): Formula {
    if (!is('²', '³')) return base;
    const n = tokens[position++]!.text === '²' ? 2 : 3;
    return superscript((x) => base(x) ** n);
  }

  function element(): Formula {
    const token = tokens[position++]!;
    if (token.type === 'number') {
      if (tokens[position - 2]?.type === 'number') fail(token); // «1.2.3» no es 1,2 × 0,3
      const value = Number(token.text);
      return () => value;
    }
    if (token.type === 'name') {
      if (token.text === 'x') return (x) => x;
      const constant = CONSTANTS[token.text];
      return constant === undefined ? call(FUNCTIONS[token.text]!) : () => constant;
    }
    if (token.text === '(') {
      const inner = sum();
      expectSymbol(')');
      return inner;
    }
    if (token.text === '√') {
      const inner = power(); // √4x es √4 · x
      return (x) => Math.sqrt(inner(x));
    }
    return fail(token);
  }

  /** `sin(x)`, `sin x`, `sin 2x` y `sin²x`, que es (sin x)². */
  function call(f: Formula): Formula {
    let n = 1;
    if (is('²', '³')) n = tokens[position++]!.text === '²' ? 2 : 3;
    else if (is('^') && tokens[position + 1]!.type === 'number') {
      n = Number(tokens[position + 1]!.text);
      position += 2;
    }
    const inner = is('(') ? element() : looseArgument();
    return n === 1 ? (x) => f(inner(x)) : (x) => f(inner(x)) ** n;
  }

  /** Sin paréntesis, el argumento llega hasta el siguiente signo, función o paréntesis. */
  function looseArgument(): Formula {
    let left = is('-') ? signed() : power();
    while (peek().type === 'number' || (peek().type === 'name' && !(peek().text in FUNCTIONS))) {
      const a = left, b = power();
      left = (x) => a(x) * b(x);
    }
    return left;
  }

  const formula = sum();
  if (peek().type !== 'end') fail(peek());
  return formula;
}
