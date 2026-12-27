/** De símbolos sueltos en el lienzo a la estructura de la fórmula. */
import { heightOf, joined, middleOf, widthOf, type Frame } from './ink';
import { hasLimits, isBar, isOpening, isOperator, largeOf, shapeOf, smallOf, type Shape } from './symbols';

export interface Option { readonly label: string; /** Logaritmo de la probabilidad. */ readonly score: number }
/** Un símbolo y lo que puede ser, de más a menos probable. */
export interface Glyph { readonly options: readonly Option[]; readonly frame: Frame }

export type Node =
  | { readonly type: 'symbol'; readonly label: string; readonly glyph: Glyph }
  | { readonly type: 'fraction'; readonly above: Row; readonly below: Row; readonly glyph: Glyph }
  | { readonly type: 'root'; readonly inside: Row; readonly glyph: Glyph }
  | { readonly type: 'scripts'; readonly base: Node; readonly below: Row; readonly above: Row };
export type Row = readonly Node[];

interface Placed { readonly node: Node; readonly frame: Frame; readonly shape: Shape | 'fraction' }
/** Dónde queda `next` respecto a `base`, que lleva la línea. */
export type Relation = (base: Omit<Placed, 'node'>, next: Omit<Placed, 'node'>) => 'inline' | 'above' | 'below';

const place = (node: Node, frame: Frame): Placed => ({ node, frame, shape: node.type === 'symbol' ? shapeOf(node.label) : node.type === 'fraction' ? 'fraction' : 'tall' });
const labelOf = ({ node }: Placed): string | undefined => (node.type === 'symbol' ? node.label : undefined);

/** Alto que tendría un número escrito a ese tamaño. */
const RATIO: Partial<Record<Shape | 'fraction', number>> = { tall: 1, digit: 1, short: 0.62, tail: 0.95, fence: 1.25 };
const sizeOf = ({ shape, frame }: Omit<Placed, 'node'>): number => Math.max(heightOf(frame), 1) / (RATIO[shape] ?? 1);

const takesScripts = ({ node }: Placed): boolean =>
  node.type !== 'symbol' || !(isOperator(node.label) || isOpening(node.label) || shapeOf(node.label) === 'mark');

const centerIn = (frame: Frame, from: number, to: number): boolean => {
  const x = middleOf(frame)[0];
  return x > from && x < to;
};
const byWidth = (a: Placed, b: Placed): number => widthOf(b.frame) - widthOf(a.frame);

/** Una parte ya leída y lo que gasta. Las partes se buscan de fuera a dentro y se leen por separado. */
interface Taken { readonly placed: Placed; readonly used: ReadonlySet<Placed> }
type Take = (items: readonly Placed[], relation: Relation) => Taken | null;
const taken = (node: Node, used: ReadonlySet<Placed>): Taken => ({ placed: place(node, joined([...used].map(({ frame }) => frame))), used });

const takeRoot: Take = (items, relation) => {
  const sign = items.filter((item) => labelOf(item) === '\\sqrt').sort(byWidth)[0];
  if (sign?.node.type !== 'symbol') return null;
  const { left, right, top, bottom } = sign.frame;
  const inside = items.filter((other) => {
    const [x, y] = middleOf(other.frame);
    // Lo que empieza más abajo que la raíz no está dentro: suele ser la raya de su fracción.
    return other !== sign && x > left && x < right && y > top && other.frame.top < bottom && y < bottom + (bottom - top) * 0.2;
  });
  return taken({ type: 'root', inside: arrange(inside, relation), glyph: sign.node.glyph }, new Set([sign, ...inside]));
};

/** Rayas con algo encima o debajo, de la más ancha a la más estrecha: así la de fuera se queda con las de dentro. */
const takeFraction: Take = (items, relation) => {
  for (const bar of items.filter((item) => isBar(labelOf(item) ?? '')).sort(byWidth)) {
    if (bar.node.type !== 'symbol') continue;
    const { left, right } = bar.frame;
    const width = right - left, y = middleOf(bar.frame)[1];
    const near = items.filter((other) => other !== bar && centerIn(other.frame, left - width * 0.08, right + width * 0.08) && widthOf(other.frame) < width * 1.35);
    const above = near.filter(({ frame }) => middleOf(frame)[1] < y && frame.bottom < y + heightOf(frame) * 0.25);
    const below = near.filter(({ frame }) => middleOf(frame)[1] > y && frame.top > y - heightOf(frame) * 0.25);
    const part = above.length ? above : below;
    if (!part.length) continue;
    // Con una sola parte, solo si la raya es lo último escrito y la cubre de lado a lado: falta el resto por escribir.
    if (!above.length || !below.length) {
      const frame = joined(part.map((other) => other.frame));
      if (bar !== items.at(-1) || frame.left < left - width * 0.02 || frame.right > right + width * 0.02) continue;
    }
    return taken({ type: 'fraction', above: arrange(above, relation), below: arrange(below, relation), glyph: bar.node.glyph }, new Set([bar, ...above, ...below]));
  }
  return null;
};

/** Lo que está justo encima y debajo de un sumatorio. */
const takeLimits: Take = (items, relation) => {
  for (const sign of items.filter((item) => hasLimits(labelOf(item) ?? ''))) {
    const { left, right, top, bottom } = sign.frame;
    const width = right - left, slack = (bottom - top) * 0.2;
    const near = items.filter((other) => other !== sign && centerIn(other.frame, left - width, right + width));
    const above = near.filter(({ frame }) => frame.bottom < top + slack);
    const below = near.filter(({ frame }) => frame.top > bottom - slack);
    if (!above.length && !below.length) continue;
    // Su caja es la del signo: los límites no mueven la línea.
    return { placed: place({ type: 'scripts', base: sign.node, above: arrange(above, relation), below: arrange(below, relation) }, sign.frame), used: new Set([sign, ...above, ...below]) };
  }
  return null;
};

/** Entre un símbolo y su gemelo de otro tamaño, el que encaja con la letra de alrededor. */
function resized(item: Placed, size: number): Placed {
  if (item.node.type !== 'symbol') return item;
  const { label, glyph } = item.node;
  const small = smallOf(label);
  if (!small) return item;
  const large = largeOf(small);
  const score = (name: string): number => glyph.options.find((option) => option.label === name)?.score ?? -8;
  const misfit = (name: string): number => Math.log(sizeOf({ shape: shapeOf(name), frame: item.frame }) / size) ** 2 * 12;
  const best = score(small) - misfit(small) >= score(large) - misfit(large) ? small : large;
  return best === label ? item : place({ ...item.node, label: best }, item.frame);
}

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** Una letra que puede ser mayúscula o minúscula, vista por su altura junto a `base`: la x de «2x» no es una X caída. */
function seenBy(base: Placed, item: Placed): Placed {
  if (!smallOf(labelOf(item) ?? '')) return item;
  return { ...item, shape: heightOf(item.frame) < sizeOf(base) * 0.8 ? 'short' : 'tall' };
}

/** Una línea con sus exponentes y subíndices. */
function line(placed: readonly Placed[], relation: Relation): Row {
  const items = [...placed].sort((a, b) => a.frame.left - b.frame.left);
  const rows: { base: Placed; above: Placed[]; below: Placed[] }[] = [];
  for (const item of items) {
    const last = rows.at(-1);
    const where = last && takesScripts(last.base) ? relation(last.base, seenBy(last.base, item)) : 'inline';
    if (where === 'inline') rows.push({ base: item, above: [], below: [] });
    else last![where].push(item);
  }
  const sure = rows.map(({ base }) => base).filter(({ node }) => node.type === 'symbol' && !smallOf(node.label) && shapeOf(node.label) in RATIO);
  const size = sure.length ? median(sure.map(sizeOf)) : null;
  return rows.map(({ base, above, below }) => {
    const { node } = size === null ? base : resized(base, size);
    return above.length || below.length ? { type: 'scripts', base: node, above: line(above, relation), below: line(below, relation) } : node;
  });
}

function arrange(items: readonly Placed[], relation: Relation): Row {
  let rest = items;
  for (const take of [takeRoot, takeFraction, takeLimits]) {
    const done: Placed[] = [];
    for (let part = take(rest, relation); part; part = take(rest, relation)) {
      const { placed, used } = part;
      done.push(placed);
      rest = rest.filter((item) => !used.has(item));
    }
    rest = [...done, ...rest]; // lo último escrito sigue al final
  }
  return line(rest, relation);
}

/** Los símbolos, en el orden en que se escribieron. */
export const layout = (glyphs: readonly Glyph[], relation: Relation): Row =>
  arrange(glyphs.map((glyph) => place({ type: 'symbol', label: glyph.options[0]!.label, glyph }, glyph.frame)), relation);
