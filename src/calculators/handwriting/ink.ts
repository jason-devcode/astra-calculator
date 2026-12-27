/** Un trazo: x0, y0, x1, y1… en píxeles del lienzo. */
export type Stroke = readonly number[];
/** Con qué se escribió un trazo. Sin `force`, el grosor es siempre el mismo; con él, lo que se aprieta en cada punto, de 0 a 1. */
export interface Nib { readonly size: number; readonly force?: readonly number[]; /** Salió de una foto: no se sabe en qué orden se escribió. */ readonly photo?: true }
export interface Frame { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

export const widthOf = (frame: Frame): number => frame.right - frame.left;
export const heightOf = (frame: Frame): number => frame.bottom - frame.top;
export const middleOf = ({ left, right, top, bottom }: Frame): readonly [x: number, y: number] => [(left + right) / 2, (top + bottom) / 2];

export function frameOf(strokes: readonly Stroke[]): Frame {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const stroke of strokes) {
    for (let i = 0; i < stroke.length; i += 2) {
      left = Math.min(left, stroke[i]!); right = Math.max(right, stroke[i]!);
      top = Math.min(top, stroke[i + 1]!); bottom = Math.max(bottom, stroke[i + 1]!);
    }
  }
  return { left, top, right, bottom };
}

export const joined = (frames: readonly Frame[]): Frame => ({
  left: Math.min(...frames.map((f) => f.left)), top: Math.min(...frames.map((f) => f.top)),
  right: Math.max(...frames.map((f) => f.right)), bottom: Math.max(...frames.map((f) => f.bottom)),
});

/** Quita los puntos que se desvían menos de `tolerance` de la recta que los une (Ramer, Douglas y Peucker). */
export function simplify(stroke: Stroke, tolerance: number): Stroke {
  return stroke.length < 6 ? stroke : keysOf(stroke, tolerance).flatMap((i) => [stroke[i * 2]!, stroke[i * 2 + 1]!]);
}

/** Qué puntos se conservan. */
export function keysOf(stroke: Stroke, tolerance: number): number[] {
  const last = stroke.length / 2 - 1;
  const kept = new Set([0, last]);
  const pending: [number, number][] = [[0, last]];
  for (let span = pending.pop(); span; span = pending.pop()) {
    const [from, to] = span;
    const x = stroke[from * 2]!, y = stroke[from * 2 + 1]!, dx = stroke[to * 2]! - x, dy = stroke[to * 2 + 1]! - y;
    const length = Math.hypot(dx, dy);
    let far = tolerance, at = -1;
    for (let i = from + 1; i < to; i++) {
      const px = stroke[i * 2]! - x, py = stroke[i * 2 + 1]! - y;
      const distance = length ? Math.abs(px * dy - py * dx) / length : Math.hypot(px, py);
      if (distance > far) { far = distance; at = i; }
    }
    if (at >= 0) { kept.add(at); pending.push([from, at], [at, to]); }
  }
  return [...kept].sort((a, b) => a - b);
}

const side = (ax: number, ay: number, bx: number, by: number, x: number, y: number): number => Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));

/** Si dos trazos se cortan. */
export function crosses(a: Stroke, b: Stroke): boolean {
  for (let i = 0; i + 3 < a.length; i += 2) {
    const [ax, ay, bx, by] = a.slice(i, i + 4) as [number, number, number, number];
    for (let j = 0; j + 3 < b.length; j += 2) {
      const [cx, cy, dx, dy] = b.slice(j, j + 4) as [number, number, number, number];
      if (side(ax, ay, bx, by, cx, cy) !== side(ax, ay, bx, by, dx, dy) && side(cx, cy, dx, dy, ax, ay) !== side(cx, cy, dx, dy, bx, by)) return true;
    }
  }
  return false;
}

/** Cambios de sentido hacia delante y hacia atrás de un tachón. Una «m» o una «w» tienen menos. */
const TURNS = 5;

/** Trazos que tapa un tachón, o null si no es un tachón: un zigzag apretado que cruza algo ya escrito. */
export function scratched(stroke: Stroke, others: readonly Stroke[]): number[] | null {
  const frame = frameOf([stroke]);
  const size = Math.max(widthOf(frame), heightOf(frame));
  const points = simplify(stroke, size * 0.05);
  let turns = 0;
  for (let i = 0; i + 5 < points.length; i += 2) {
    const [ax, ay, bx, by, cx, cy] = points.slice(i, i + 6) as [number, number, number, number, number, number];
    const cos = ((bx - ax) * (cx - bx) + (by - ay) * (cy - by)) / (Math.hypot(bx - ax, by - ay) * Math.hypot(cx - bx, cy - by) || 1);
    if (cos < -0.5) turns++;
  }
  if (turns < TURNS) return null;
  const covered = others.flatMap((other, i) => {
    const { left, top, right, bottom } = frameOf([other]);
    const [x, y] = [(left + right) / 2, (top + bottom) / 2];
    return x > frame.left && x < frame.right && y > frame.top && y < frame.bottom && crosses(points, other) ? [i] : [];
  });
  return covered.length ? covered : null;
}
