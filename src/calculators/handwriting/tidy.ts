/** El trazo inteligente: lo que quería ser una recta, un círculo o una curva limpia, lo es. Cada tramo se arregla sin moverlo de sitio. */
import { frameOf, heightOf, middleOf, widthOf, type Stroke } from './ink';

type Point = readonly [x: number, y: number];

/** Más pequeño que esto, en píxeles, es un punto o una coma: no se toca. */
const LEAST = 10;
/** Cuánto puede apartarse una recta de la línea que une sus puntas, como parte de su largo. */
const STRAIGHT = 0.05;
/** Una recta casi horizontal o vertical, con menos de esta inclinación en radianes, lo es del todo. */
const UPRIGHT = 0.12;
/** Cuánto puede variar el radio de un círculo, y cuánto pueden separarse sus puntas, como parte de su tamaño. */
const ROUND = 0.16, OPEN = 0.3;
/** Giro, en radianes, a partir del cual hay una esquina y no una curva. */
const CORNER = 1.05;
/** Entre qué proporciones un óvalo es un círculo. */
const CIRCLE = 1.18;
/** Todo se mide según el tamaño del trazo: cada cuánto se mira, a qué distancia se busca una esquina y cuánto se suaviza. */
const EVERY = 0.025, AROUND = 0.09, SMOOTH = 0.03;
/** Un garabato larguísimo no se mira con más detalle. */
const MOST = 600;
const RING = 64;

const far = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** El mismo camino con puntos a distancias iguales. */
function spread(points: readonly Point[], count: number): Point[] {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1]! + far(points[i - 1]!, points[i]!));
  const total = lengths.at(-1)!;
  let at = 1;
  return Array.from({ length: count }, (_, i) => {
    const place = (total * i) / (count - 1);
    while (at < points.length - 1 && lengths[at]! < place) at++;
    const span = lengths[at]! - lengths[at - 1]!;
    return between(points[at - 1]!, points[at]!, span ? Math.min((place - lengths[at - 1]!) / span, 1) : 0);
  });
}

/** Ángulo que gira el camino en un punto, mirando unos puntos a cada lado. */
function turnAt(points: readonly Point[], i: number, reach: number): number {
  const a = points[i - reach]!, b = points[i]!, c = points[i + reach]!;
  const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}

/** Un círculo u óvalo cerrado, o null. Empieza donde empezó el trazo y gira hacia el mismo lado. */
function roundOf(points: readonly Point[]): Point[] | null {
  const frame = frameOf([points.flat()]), [cx, cy] = middleOf(frame), rx = widthOf(frame) / 2, ry = heightOf(frame) / 2, size = Math.max(rx, ry) * 2;
  if (Math.min(rx, ry) < size * 0.2 || far(points[0]!, points.at(-1)!) > size * OPEN) return null;
  let turned = 0;
  const reach = Math.max(Math.round(AROUND / EVERY), 2);
  for (let i = reach; i < points.length - reach; i++) turned += turnAt(points, i, reach) / reach;
  if (Math.abs(turned) < 4.2 || Math.abs(turned) > 8.2) return null; // una vuelta, ni media ni una espiral
  const radii = points.map(([x, y]) => Math.hypot((x - cx) / rx, (y - cy) / ry));
  if (radii.some((radius) => Math.abs(radius - 1) > ROUND * 1.8) || Math.sqrt(radii.reduce((sum, radius) => sum + (radius - 1) ** 2, 0) / radii.length) > ROUND / 1.6) return null;
  const same = Math.max(rx / ry, ry / rx) < CIRCLE, mean = (rx + ry) / 2, [a, b] = same ? [mean, mean] : [rx, ry];
  const start = Math.atan2((points[0]![1] - cy) / ry, (points[0]![0] - cx) / rx);
  return Array.from({ length: RING + 1 }, (_, i): Point => { const angle = start + (Math.sign(turned) * 2 * Math.PI * i) / RING; return [cx + a * Math.cos(angle), cy + b * Math.sin(angle)]; });
}

/** Lo que se aparta un camino de la recta entre sus puntas. */
function bulge(points: readonly Point[]): number {
  const [a, b] = [points[0]!, points.at(-1)!], length = far(a, b) || 1;
  return Math.max(...points.map(([x, y]) => Math.abs((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / length));
}

/** Una curva sin temblor: cada punto, la media de sus vecinos, varias veces. Las puntas no se mueven. */
function soften(points: readonly Point[], times: number): Point[] {
  let result = [...points];
  for (let k = 0; k < times; k++) result = result.map((point, i) => (i === 0 || i === result.length - 1 ? point : between(between(result[i - 1]!, result[i + 1]!, 0.5), point, 0.5)));
  return result;
}

/** Los sitios donde el trazo dobla de golpe. */
function cornersOf(points: readonly Point[]): number[] {
  const reach = Math.max(Math.round(AROUND / EVERY), 2), turns = points.map((_, i) => (i >= reach && i < points.length - reach ? Math.abs(turnAt(points, i, reach)) : 0));
  return turns.flatMap((turn, i) => (turn > CORNER && turn === Math.max(...turns.slice(Math.max(i - reach, 0), i + reach + 1)) && turns.indexOf(turn, Math.max(i - reach, 0)) === i ? [i] : []));
}

export function tidy(stroke: Stroke, force?: readonly number[], pixel = 1): { stroke: Stroke; force?: number[] } {
  const same = { stroke, ...(force && { force: [...force] }) };
  const raw = Array.from({ length: stroke.length / 2 }, (_, i): Point => [stroke[i * 2]!, stroke[i * 2 + 1]!]), frame = frameOf([stroke]);
  if (raw.length < 3 || Math.max(widthOf(frame), heightOf(frame)) < LEAST * pixel) return same;
  const size = Math.hypot(widthOf(frame), heightOf(frame));
  const length = raw.reduce((sum, point, i) => sum + (i ? far(raw[i - 1]!, point) : 0), 0);
  const count = Math.min(Math.max(Math.round(length / (size * EVERY)), 24), MOST), points = spread(raw, count);
  // Cada pasada de `soften` reparte medio cuadrado de paso.
  const times = Math.min(Math.round(2 * ((size * SMOOTH) / (length / count)) ** 2), 24);
  const round = roundOf(points);
  let result = round ?? [];
  if (!round) {
    const cuts = [0, ...cornersOf(points), count - 1];
    result = cuts.slice(1).flatMap((to, i) => {
      const piece = points.slice(cuts[i]!, to + 1), [a, b] = [piece[0]!, piece.at(-1)!];
      const straight = bulge(piece) < far(a, b) * STRAIGHT;
      const clean = straight ? piece.map((_, k) => between(a, b, k / (piece.length - 1))) : soften(piece, times);
      return i ? clean.slice(1) : clean;
    });
    // Una sola recta casi horizontal o vertical se pone derecha, girando sobre su centro.
    if (cuts.length === 2 && bulge(points) < far(points[0]!, points.at(-1)!) * STRAIGHT) {
      const [a, b] = [result[0]!, result.at(-1)!], angle = Math.atan2(b[1] - a[1], b[0] - a[0]), right = Math.round(angle / (Math.PI / 2)) * (Math.PI / 2);
      if (Math.abs(angle - right) < UPRIGHT) {
        const [cx, cy] = between(a, b, 0.5), half = far(a, b) / 2, dx = Math.cos(right) * half, dy = Math.sin(right) * half;
        result = [[cx - dx, cy - dy], [cx + dx, cy + dy]];
      }
    }
  }
  if (!force) return { stroke: result.flat() };
  // Un círculo se ve mejor con el mismo grosor todo alrededor.
  if (round) return { stroke: result.flat(), force: round.map(() => force.reduce((sum, value) => sum + value, 0) / force.length) };
  // La presión, repartida igual a lo largo del camino.
  const pressure = result.map((_, i) => {
    const at = (i / (result.length - 1)) * (force.length - 1), low = Math.floor(at);
    return force[low]! + ((force[low + 1] ?? force[low]!) - force[low]!) * (at - low);
  });
  return { stroke: result.flat(), force: pressure };
}
