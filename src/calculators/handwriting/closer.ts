/**
 * Mirar de cerca. La fórmula entera se lee reducida, y en una fracción las letras quedan diminutas. El lector de trazos
 * dice qué trazos forman cada parte; esa parte se vuelve a leer ampliada, y las dos lecturas se promedian.
 */
import type { Stroke } from './ink';
import type { Option, Row } from './layout';
import { scaleOf } from './picture';
import { match } from './said';
import type { Found } from './segment';
import type { Token } from './vision';

/** Peso de la lectura ampliada. */
const CLOSE = 0.5;
/** Cuántas veces mayor hay que ver una parte para que merezca la pena. En una fracción corriente las letras ya se ven bien. */
const ZOOM = 3;
/** Una parte más corta, sola, pierde el contexto: un 2 parece una D. */
const LEAST = 3;
/** Solo se corrige lo que de lejos no se veía claro. */
const CLEAR = 0.8;
/** Lo que vale una lectura que una de las dos ni considera. */
const UNSEEN = -8;

const strokesOf = (row: Row): number[] => row.flatMap((node): number[] => {
  switch (node.type) {
    case 'symbol': return [...(node.glyph as Found).strokes];
    case 'fraction': return [...(node.glyph as Found).strokes, ...strokesOf(node.above), ...strokesOf(node.below)];
    case 'root': return [...(node.glyph as Found).strokes, ...strokesOf(node.inside)];
    case 'scripts': return [...strokesOf([node.base]), ...strokesOf(node.above), ...strokesOf(node.below)];
  }
});

/** Los trazos de cada numerador y denominador, en el orden en que salen en el LaTeX. */
const partsOf = (row: Row): number[][] => row.flatMap((node): number[][] => {
  switch (node.type) {
    case 'symbol': return [];
    case 'fraction': return [strokesOf(node.above), ...partsOf(node.above), strokesOf(node.below), ...partsOf(node.below)];
    case 'root': return partsOf(node.inside);
    case 'scripts': return [...partsOf([node.base]), ...partsOf(node.below), ...partsOf(node.above)];
  }
});

/** Dónde empieza y acaba cada numerador y denominador, en el mismo orden. */
export function rangesOf(labels: readonly string[]): (readonly [from: number, to: number])[] {
  const ranges: [number, number][] = [];
  function group(at: number): number {
    if (labels[at] !== '{') return at;
    const range: [number, number] = [at + 1, at + 1];
    ranges.push(range);
    let i = at + 1;
    for (let depth = 0; i < labels.length && (depth > 0 || labels[i] !== '}'); i++) {
      if (labels[i] === '\\frac') { i = group(group(i + 1)) - 1; continue; }
      depth += Number(labels[i] === '{') - Number(labels[i] === '}');
    }
    range[1] = i;
    return i + 1;
  }
  for (let i = 0; i < labels.length; i++) if (labels[i] === '\\frac') i = Math.max(group(group(i + 1)) - 1, i);
  return ranges;
}

const scoreOf = (options: readonly Option[], label: string): number => options.find((option) => option.label === label)?.score ?? UNSEEN;

function average(far: Token, near: Token): Token {
  const options = [...new Set([...far.options, ...near.options].map(({ label }) => label))]
    .map((label) => ({ label, score: (1 - CLOSE) * scoreOf(far.options, label) + CLOSE * scoreOf(near.options, label) })).sort((a, b) => b.score - a.score);
  const total = Math.log(options.reduce((sum, { score }) => sum + Math.exp(score), 0));
  return { label: options[0]!.label, options: options.slice(0, far.options.length).map(({ label, score }) => ({ label, score: score - total })) };
}

const ORDER = /^([{}^_&]|\\\\|\\(frac|sqrt|begin|end))$/;

const isUnclear = ({ label, options }: Token): boolean => !ORDER.test(label) && options[0]!.score < Math.log(CLEAR);

/** Pone en su sitio la lectura ampliada, símbolo a símbolo. La estructura es la de lejos, que ve la fórmula entera. */
function merge(tokens: readonly Token[], [from, to]: readonly [number, number], near: readonly Token[]): Token[] {
  const far = tokens.slice(from, to);
  const places = match(far.map(({ label }) => label), near.map(({ label }) => label));
  return tokens.map((token, i) => {
    const beside = near[places[i - from] ?? -1];
    return !beside || !isUnclear(token) || ORDER.test(beside.label) ? token : average(token, beside);
  });
}

/** Vuelve a leer ampliado lo que se veía demasiado pequeño y dudoso. `row` es la lectura de los trazos; null si `read` lo deja. */
export async function lookCloser(tokens: readonly Token[], strokes: readonly Stroke[], row: Row, read: (strokes: readonly Stroke[]) => Promise<readonly Token[] | null>): Promise<readonly Token[] | null> {
  const ranges = rangesOf(tokens.map(({ label }) => label));
  const parts = partsOf(row);
  if (ranges.length !== parts.length) return tokens; // los dos lectores no ven las mismas fracciones
  const page = scaleOf(strokes);
  let result = tokens;
  for (const [i, range] of ranges.entries()) {
    const part = [...parts[i]!].sort((a, b) => a - b).map((stroke) => strokes[stroke]!);
    const worth = range[1] - range[0] >= LEAST && result.slice(...range).some(isUnclear) && scaleOf(part) >= page * ZOOM;
    if (!worth) continue;
    const near = await read(part);
    if (!near) return null;
    result = merge(result, range, near);
  }
  return result;
}
