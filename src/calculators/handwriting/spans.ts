/** Una línea muy larga, encogida entera, queda ilegible: se lee por tramos, cortados donde hay más hueco. */
import { frameOf, heightOf, middleOf, widthOf, type Stroke } from './ink';

/** Cuántas veces más ancho que alto puede ser un tramo. */
/** Desde qué proporción merece la pena mirarlo: una línea torcida parece menos larga de lo que es. */
const WIDE = 5;
const LONGEST = 9;

/** Pone horizontal una línea torcida: la inclinación es la de los centros de sus trazos. */
function level(strokes: readonly Stroke[]): readonly Stroke[] {
  const marks = strokes.map((stroke) => { const frame = frameOf([stroke]); return { at: middleOf(frame), weight: Math.max(widthOf(frame), heightOf(frame), 1) }; });
  const total = marks.reduce((sum, { weight }) => sum + weight, 0), mean = (i: 0 | 1): number => marks.reduce((sum, { at, weight }) => sum + at[i] * weight, 0) / total;
  const x = mean(0), y = mean(1);
  const slope = marks.reduce((sum, { at, weight }) => sum + (at[0] - x) * (at[1] - y) * weight, 0) / marks.reduce((sum, { at, weight }) => sum + (at[0] - x) ** 2 * weight, 1e-6);
  return strokes.map((stroke) => stroke.map((value, i) => (i % 2 ? value - slope * (stroke[i - 1]! - x) : value)));
}

export function spansOf(page: readonly Stroke[]): Stroke[][] {
  if (!isLong(page)) return [[...page]];
  const strokes = level(page);
  // Lo que se solapa en horizontal va junto: una fracción, una raíz, los límites de un sumatorio.
  const blocks: { right: number; left: number; strokes: Stroke[] }[] = [];
  for (const stroke of [...strokes].sort((a, b) => frameOf([a]).left - frameOf([b]).left)) {
    const { left, right } = frameOf([stroke]), last = blocks.at(-1);
    if (last && left <= last.right) { last.strokes.push(stroke); last.right = Math.max(last.right, right); }
    else blocks.push({ left, right, strokes: [stroke] });
  }
  const most = heightOf(frameOf(strokes)) * LONGEST;
  function cut(some: typeof blocks): Stroke[][] {
    if (some.length < 2 || some.at(-1)!.right - some[0]!.left <= most) return [some.flatMap((block) => block.strokes)];
    const width = some.at(-1)!.right - some[0]!.left;
    let at = 1, best = -Infinity;
    for (let i = 1; i < some.length; i++) {
      const from = some[i - 1]!.right, to = some[i]!.left, off = Math.abs((from + to) / 2 - some[0]!.left - width / 2) / width;
      const worth = (to - from) * (1 - off * 1.6); // un hueco grande, pero no en una punta
      if (worth > best) { best = worth; at = i; }
    }
    return [...cut(some.slice(0, at)), ...cut(some.slice(at))];
  }
  return cut(blocks);
}

const isLong = (strokes: readonly Stroke[]): boolean => { const frame = frameOf(strokes); return widthOf(frame) > heightOf(frame) * WIDE; };
