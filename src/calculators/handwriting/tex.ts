/** Del LaTeX en trozos que escribe el modelo de imagen a la fórmula dibujada y al texto que se copia. */
import type { Box } from '@/ui/math';
import { commandOf, FUNCTIONS, goesBelow, hasLimits, isBig, isSymbol, textOf } from './symbols';

type Shape = Extract<Box, { parts: unknown }>['kind'];

const accents: Readonly<Record<string, string>> = { '\\hat': 'ˆ', '\\widehat': 'ˆ', '\\tilde': '˜', '\\widetilde': '˜', '\\vec': '→', '\\dot': '˙', '\\ddot': '¨' };

const box = (kind: Shape, ...parts: Box[]): Box => ({ kind, parts, from: -1, to: -1 });

/**
 * La fórmula para dibujarla. `from` es el trozo del que sale cada símbolo; −1 en los conjuntos.
 * El modelo puede equivocarse y dejar algo sin cerrar: entonces se dibuja lo que haya, con un hueco donde falte.
 */
export function boxOf(tokens: readonly string[]): Box {
  let at = 0;
  const names = new Map(functionsIn(tokens).map(({ from, name }) => [from, name]));
  const eat = (token: string): boolean => tokens[at] === token && ++at > 0;
  const symbol = (index: number, label = tokens[index]!): Box => ({ kind: isBig(label) ? 'big' : 'text', text: textOf(label), from: index, to: index });
  const wrap = (parts: Box[]): Box => (parts.length ? box('row', ...parts) : box('hole'));

  /** Hasta uno de esos trozos, sin gastarlo. */
  function row(...ends: string[]): Box[] {
    const parts: Box[] = [];
    while (at < tokens.length && !ends.includes(tokens[at]!)) {
      const mark = tokens[at]!;
      if (mark === '^' || mark === '_') {
        at++;
        parts.push(attach(parts.pop() ?? box('hole'), mark, argument()));
      } else parts.push(...atom());
    }
    return parts;
  }

  /** Lo que va entre llaves, o el siguiente símbolo si no las hay. */
  function argument(): Box {
    if (!eat('{')) return at < tokens.length && tokens[at] !== '}' ? wrap(atom()) : box('hole');
    const parts = row('}');
    eat('}');
    return wrap(parts);
  }

  function attach(base: Box, mark: '^' | '_', script: Box): Box {
    if (base.kind === 'name' && mark === '_' && goesBelow(names.get((base.parts[0] as Box).from)!)) return box('named', base, script);
    if (base.kind === 'big' && hasLimits(tokens[base.from]!)) return mark === '^' ? box('limits', base, script, box('row')) : box('limits', base, box('row'), script);
    if (base.kind === 'limits') return mark === '^' ? box('limits', base.parts[0]!, script, base.parts[2]!) : box('limits', base.parts[0]!, base.parts[1]!, script);
    if ('parts' in base && base.kind === 'index' && mark === '^') return box('scripts', base.parts[0]!, script, base.parts[1]!);
    if ('parts' in base && base.kind === 'power' && mark === '_') return box('scripts', base.parts[0]!, base.parts[1]!, script);
    return box(mark === '^' ? 'power' : 'index', base, script);
  }

  function table(): Box {
    argument(); // el nombre: siempre `matrix`
    const rows: Box[] = [];
    do {
      const cells: Box[] = [];
      do cells.push(wrap(row('&', '\\\\', '\\end'))); while (eat('&'));
      rows.push(box('cells', ...cells));
    } while (eat('\\\\'));
    if (eat('\\end')) argument();
    return box('table', ...rows);
  }

  function atom(): Box[] {
    const name = names.get(at);
    if (name) {
      const whole = tokens[at]!.length > 1; // `\sin` de una vez, o letra a letra
      const letters = [...name].map((letter): Box => ({ kind: 'upright', text: letter, from: at, to: whole ? at : at++ }));
      if (whole) at++;
      return [box('name', ...letters)];
    }
    const index = at++, token = tokens[index]!;
    if (token === '{') {
      const parts = row('}');
      eat('}');
      return parts;
    }
    if (token === '\\frac') return [box('fraction', argument(), argument())];
    if (token === '\\sqrt') {
      if (!eat('[')) return [box('root', argument())];
      const degree = wrap(row(']', '{'));
      eat(']');
      return [box('power', box('row'), degree), box('root', argument())];
    }
    // Un signo tachado: ≮, ⊄…
    if (token === '\\not' && at < tokens.length && isSymbol(tokens[at]!)) return [{ kind: 'text', text: `${textOf(tokens[at]!)}\u0338`, from: at, to: at++ }];
    if (token === '\\overline') return [box('over', argument())];
    if (token === '\\underline') return [box('under', argument())];
    if (token === '\\begin') return [table()];
    if (token === '\\mathbb' || token === '\\mathcal') {
      const letter = at + (tokens[at] === '{' ? 1 : 0);
      const label = tokens[letter];
      if (label === undefined || !/^[A-Z]$/.test(label)) return [argument()];
      argument();
      return [symbol(letter, `${token}{${label}}`)];
    }
    if (token in accents) return [box('accent', argument(), { kind: 'text', text: accents[token]!, from: -1, to: -1 })];
    return token === '}' || token === '\\end' || token === '\\\\' || token === '&' ? [] : [symbol(index)];
  }

  return wrap(row());
}

/** Letras sueltas que juntas son el nombre de una función: s, i, n. También el nombre entero, `\sin`. */
const functionsIn = (tokens: readonly string[]): { readonly from: number; readonly name: string }[] => tokens.flatMap((token, from) => {
  if (FUNCTIONS.includes(token.slice(1)) && token.startsWith('\\')) return [{ from, name: token.slice(1) }];
  if (/^[a-zA-Z]$/.test(tokens[from - 1] ?? '')) return [];
  const name = FUNCTIONS.find((text) => [...text].every((letter, k) => tokens[from + k] === letter));
  return name ? [{ from, name }] : [];
});

/** Une trozos de LaTeX. `\pi r` necesita el espacio; `\pi+` no. */
export const glue = (parts: readonly string[]): string => parts.reduce((all, part) => all + (/\\[a-zA-Z]+$/.test(all) && /^[a-zA-Z]/.test(part) ? ' ' : '') + part, '');

const matrices: Readonly<Record<string, string>> = { '[]': 'bmatrix', '()': 'pmatrix', '||': 'vmatrix' };

/** El texto que se copia, con las funciones por su nombre y los corchetes de una matriz creciendo con ella. */
export function latexOf(tokens: readonly string[]): string {
  const names = new Map(functionsIn(tokens).map(({ from, name }) => [from, name]));
  const parts: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const name = names.get(i);
    parts.push(name ? commandOf(name) : tokens[i]!);
    if (name) i += name.length - 1;
  }
  // Dos o tres integrales seguidas son una doble o una triple, y tres puntos seguidos, puntos suspensivos.
  const text = glue(parts).replace(/(?:\\int(?![a-z])\s*){2,3}/g, (signs) => `\\${'i'.repeat(signs.split('\\int').length - 1)}nt${/\s$/.test(signs) ? ' ' : ''}`)
    .replace(/(?:\\cdot(?![a-z])\s*){3}/g, (dots) => `\\cdots${/\s$/.test(dots) ? ' ' : ''}`).replace(/\.{3}/g, '\\ldots ').replace(/\\ldots (?![a-zA-Z])/g, '\\ldots');
  return text.replace(/([[(|])\\begin\{matrix\}((?:(?!\\begin|\\end).)*)\\end\{matrix\}([\])|])/g, (whole, open: string, inside: string, close: string) => {
    const kind = matrices[open + close];
    return kind ? `\\begin{${kind}}${inside}\\end{${kind}}` : whole;
  });
}
