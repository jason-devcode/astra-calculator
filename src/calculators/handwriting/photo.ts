/** De una foto a trazos: separa la tinta del papel, la adelgaza y la sigue. Desde ahí es como si se hubiera escrito en la hoja. */
import { frameOf, heightOf, simplify, type Stroke } from './ink';

/** Luz de cada píxel, de 0 (negro) a 255. */
export interface Gray { readonly width: number; readonly height: number; readonly light: Uint8Array }
interface Mask { readonly width: number; readonly height: number; readonly on: Uint8Array }

/** El papel de alrededor se mira en un cuadro de esta parte del lado mayor. */
const AROUND = 1 / 14;
/** Qué parte de la foto es tinta como poco: su tono dice cuánto oscurece el boli. */
const INKED = 0.0006;
/** Oscurecer menos que esto es papel vacío. */
const FAINT = 0.12;
/** Lo que mide más que esto, como parte del lado mayor, no es una raya de boli: es una sombra, una mancha o la mesa. */
const BROAD = 0.04;
/** Desde qué parte del tono del boli cuenta como tinta. Una cuadrícula impresa queda por debajo. */
const INK = 0.4;
/** Y cuánto llega a oscurecer lo más marcado de un trozo escrito. */
const FIRM = 0.7;
/** Lo más pálido puede ser una raya fina, como un menos, o una cuadrícula. Es cuadrícula si hay muchas para lo escrito o alguna es muy larga. */
const PALE = 0.45, MANY = 0.3, LONG = 0.3;
/** Luz que se suma a los fondos oscuros antes de comparar, de 255. */
const GLOW = 60;
/** El papel cambia despacio: basta mirarlo reducido. */
const SHRINK = 4;
/** Donde hay sombra o desenfoque el boli oscurece menos, pero no menos que esta parte de lo que llega a oscurecer. */
const WEAKEST = 0.5;
/** Lado de las zonas en que se mira, como parte del lado mayor. */
const ZONE = 1 / 24;
/** Hasta qué parte del grosor del boli un pelo es sobrante del adelgazado. */
const SPUR = 0.6;
/** Al cruzar el borde, un trazo lo toca en tantas veces su grosor como mucho, y entra al menos esta parte del alto. Una raya que recorre más de esta parte del ancho es un marco o un renglón. */
const CROSSING = 4, DEEP = 0.25, ALONG = 0.5;
/** Una mancha es tantas veces más ancha que el boli; una mota, tantas veces menor que un punto. */
const BLOT = 3.5, SPECK = 0.35;

/** Media de los píxeles contados alrededor de cada uno. */
function around({ width, height }: Gray, value: (at: number) => number, counts: (at: number) => boolean, reach: number): Float32Array {
  const row = width + 1, sums = new Float64Array(row * (height + 1)), totals = new Float64Array(row * (height + 1));
  for (let y = 0, at = 0; y < height; y++) {
    for (let x = 0, sum = 0, total = 0; x < width; x++, at++) {
      if (counts(at)) { sum += value(at); total++; }
      const here = (y + 1) * row + x + 1;
      sums[here] = sums[here - row]! + sum;
      totals[here] = totals[here - row]! + total;
    }
  }
  const mean = new Float32Array(width * height);
  for (let y = 0, at = 0; y < height; y++) {
    const top = Math.max(y - reach, 0) * row, bottom = Math.min(y + reach + 1, height) * row;
    for (let x = 0; x < width; x++, at++) {
      const left = Math.max(x - reach, 0), right = Math.min(x + reach + 1, width);
      const box = (table: Float64Array): number => table[bottom + right]! - table[bottom + left]! - table[top + right]! + table[top + left]!;
      mean[at] = box(sums) / Math.max(box(totals), 1);
    }
  }
  return mean;
}

/** La foto reducida: cada punto es la media de un cuadro. */
function shrink({ width, height, light }: Gray): Gray {
  const small = { width: Math.ceil(width / SHRINK), height: Math.ceil(height / SHRINK) };
  const sums = new Float32Array(small.width * small.height), counts = new Uint8Array(sums.length);
  for (let y = 0, at = 0; y < height; y++) {
    const row = Math.floor(y / SHRINK) * small.width;
    for (let x = 0; x < width; x++, at++) { const cell = row + Math.floor(x / SHRINK); sums[cell]! += light[at]!; counts[cell]!++; }
  }
  return { ...small, light: Uint8Array.from(sums, (sum, i) => sum / counts[i]!) };
}

/** El mayor (o el menor) valor alrededor de cada punto. */
function extreme({ width, height }: Gray, values: ArrayLike<number>, reach: number, pick: (a: number, b: number) => number): Float32Array {
  const across = new Float32Array(values.length), result = new Float32Array(values.length);
  for (let at = 0; at < values.length; at++) {
    const x = at % width;
    let best = values[at]!;
    for (let u = Math.max(-reach, -x); u <= Math.min(reach, width - 1 - x); u++) best = pick(best, values[at + u]!);
    across[at] = best;
  }
  for (let at = 0; at < values.length; at++) {
    const y = Math.floor(at / width);
    let best = across[at]!;
    for (let v = Math.max(-reach, -y); v <= Math.min(reach, height - 1 - y); v++) best = pick(best, across[at + v * width]!);
    result[at] = best;
  }
  return result;
}

/**
 * Cuánto oscurece la tinta en cada punto, de 0 a 1, sin contar luces ni sombras. En una pizarra, cuánto aclara.
 * `dark` compara con el papel de alrededor; `line`, con el que hay a los dos lados: el borde de una sombra solo lo tiene a uno.
 */
function darkness({ width, height, light }: Gray): { dark: Float32Array; line: Float32Array } {
  const small = shrink({ width, height, light }), reach = Math.max(Math.round(Math.max(small.width, small.height) * AROUND / 2), 2);
  const first = around(small, (at) => small.light[at]!, () => true, reach);
  // La tinta se aleja mucho del papel, y el papel poco de la media: al cubo manda ella. Si aclara, es tiza.
  const chalk = small.light.reduce((sum, value, at) => sum + (value - first[at]!) ** 3, 0) > 0;
  const isPaper = (at: number): boolean => (chalk ? small.light[at]! < first[at]! * 1.08 : small.light[at]! > first[at]! * 0.92);
  const mean = around(small, (at) => small.light[at]!, isPaper, reach);
  // Rellenar lo estrecho borra las rayas y deja las sombras.
  const [lighter, darker] = chalk ? [Math.min, Math.max] : [Math.max, Math.min], half = Math.max(Math.round((Math.max(small.width, small.height) * BROAD) / 2), 1);
  const filled = extreme(small, extreme(small, small.light, half, lighter), half, darker);
  const paper = mean.map((value, at) => value || first[at]!), beside = paper.map((value, at) => darker(value, filled[at]!));
  const dark = new Float32Array(light.length), line = new Float32Array(light.length);
  // Sobre negro, el doble de casi nada sigue siendo casi nada: sin sumar algo de luz, el resplandor de una pantalla parecería tinta.
  const contrast = (behind: number, value: number): number => Math.max(1 - (chalk ? (behind + GLOW) / (value + GLOW) : value / behind), 0);
  for (let y = 0, at = 0; y < height; y++) {
    const row = Math.floor(y / SHRINK) * small.width;
    for (let x = 0; x < width; x++, at++) {
      const cell = row + Math.floor(x / SHRINK), value = Math.max(light[at]!, 1);
      dark[at] = contrast(Math.max(paper[cell]!, 1), value);
      line[at] = contrast(Math.max(beside[cell]!, 1), value);
    }
  }
  return { dark, line };
}

/** Media con los ocho vecinos: el grano de la foto se va y el boli se queda. */
function smooth(values: Float32Array, width: number): Float32Array {
  const across = values.slice(), result = values.slice();
  for (let at = 1; at < values.length - 1; at++) across[at] = (values[at - 1]! + values[at]! + values[at + 1]!) / 3;
  for (let at = width; at < values.length - width; at++) result[at] = (across[at - width]! + across[at]! + across[at + width]!) / 3;
  return result;
}

/** Los puntos encendidos. */
function litOf(on: Uint8Array): number[] {
  const lit: number[] = [];
  for (let at = 0; at < on.length; at++) if (on[at]) lit.push(at);
  return lit;
}

/** El valor que solo superan esa parte de los puntos, con un error de una centésima. */
function topOf(values: ArrayLike<number>, part: number): number {
  const bins = new Uint32Array(101);
  for (let i = 0; i < values.length; i++) bins[Math.floor(values[i]! * 100)]!++;
  let level = 100;
  for (let left = values.length * part - bins[100]!; left > 0 && level > 0; left -= bins[level]!) level--;
  return level / 100;
}

/** Lo que oscurece el boli cerca de cada zona. */
function penOf(dark: Float32Array, width: number, height: number, pen: number): (at: number) => number {
  const side = Math.max(Math.round(Math.max(width, height) * ZONE), 8), across = Math.ceil(width / side), down = Math.ceil(height / side);
  const zones = Array.from({ length: across * down }, (): number[] => []);
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) zones[Math.floor(y / side) * across + Math.floor(x / side)]!.push(dark[y * width + x]!);
  const tops = zones.map((zone) => topOf(zone, 0.02));
  const levels = tops.map((_, zone) => {
    const x = zone % across, y = Math.floor(zone / across);
    const near = Math.max(...tops.filter((_, other) => Math.abs((other % across) - x) <= 1 && Math.abs(Math.floor(other / across) - y) <= 1));
    return near < pen * WEAKEST ? pen : Math.min(near, pen); // sin boli cerca no hay con qué comparar
  });
  return (at) => levels[Math.floor(Math.floor(at / width) / side) * across + Math.floor((at % width) / side)]!;
}

/** Trozos de tinta unidos: sus píxeles y su grosor aproximado. */
interface Piece { readonly pixels: readonly number[]; readonly thick: number; readonly edge: boolean }

function piecesOf({ width, height, on }: Mask): Piece[] {
  const seen = new Uint8Array(on.length), pieces: Piece[] = [];
  for (let start = 0; start < on.length; start++) {
    if (!on[start] || seen[start]) continue;
    const pixels = [start];
    let rim = 0, edge = false;
    seen[start] = 1;
    for (let i = 0; i < pixels.length; i++) {
      const at = pixels[i]!, x = at % width, y = (at - x) / width;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) { edge = true; rim++; }
      else if (!on[at - 1] || !on[at + 1] || !on[at - width] || !on[at + width]) rim++;
      for (let v = Math.max(y - 1, 0); v <= Math.min(y + 1, height - 1); v++) {
        for (let u = Math.max(x - 1, 0); u <= Math.min(x + 1, width - 1); u++) {
          const next = v * width + u;
          if (on[next] && !seen[next]) { seen[next] = 1; pixels.push(next); }
        }
      }
    }
    pieces.push({ pixels, thick: (2 * pixels.length) / rim, edge });
  }
  return pieces;
}

/** Un trazo que corta el borde del recorte es de lo escrito si lo cruza de través y entra bastante. La mesa y el filo del papel van a lo largo; lo que asoma de otra línea apenas entra. */
function enters({ pixels, thick }: Piece, { width, height }: Mask): boolean {
  let contact = 0, left = width, right = 0, top = height, bottom = 0;
  for (const at of pixels) {
    const x = at % width, y = (at - x) / width;
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) contact++;
    if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y;
  }
  const deep = Math.min(top === 0 ? bottom : Infinity, bottom === height - 1 ? height - 1 - top : Infinity, left === 0 ? right : Infinity, right === width - 1 ? width - 1 - left : Infinity);
  return contact <= thick * CROSSING && deep >= height * DEEP && right - left < width * ALONG;
}
const spread = (values: readonly number[]): number => values.reduce((most, value) => Math.max(most, value), -Infinity) - values.reduce((least, value) => Math.min(least, value), Infinity);
/** Quita motas, manchas y lo que sigue fuera de la foto: el borde del papel, la mesa. */
function clean(mask: Mask, line: Float32Array, penAt: (at: number) => number): { mask: Mask; thick: number } {
  const found = piecesOf(mask).filter(({ pixels }) => pixels.length > 5).map((piece) => ({ ...piece, strong: topOf(piece.pixels.map((at) => line[at]!), 0.2) / penAt(piece.pixels[0]!) }));
  const firm = found.filter(({ strong }) => strong >= FIRM), pale = found.filter(({ strong }) => strong >= PALE && strong < FIRM);
  const reach = ({ pixels }: Piece): number => { const xs = pixels.map((at) => at % mask.width), ys = pixels.map((at) => Math.floor(at / mask.width)); return Math.max(spread(xs) / mask.width, spread(ys) / mask.height); };
  const printed = pale.length > firm.length * MANY || pale.some((piece) => reach(piece) > LONG);
  const all: Piece[] = printed ? firm : [...firm, ...pale];
  const inside = all.filter((piece) => !piece.edge || enters(piece, mask)), pieces = inside.length ? inside : all;
  // El grosor del boli es el de la mayoría de la tinta, sin que una mancha enorme cuente por muchas.
  const weigh = ({ pixels }: Piece): number => Math.sqrt(pixels.length);
  const sorted = [...pieces].sort((a, b) => a.thick - b.thick), half = sorted.reduce((sum, piece) => sum + weigh(piece), 0) / 2;
  let sum = 0;
  const thick = sorted.find((piece) => (sum += weigh(piece)) >= half)?.thick ?? 1;
  const on = new Uint8Array(mask.on.length);
  for (const piece of pieces) if (piece.thick < thick * BLOT && piece.pixels.length > thick * thick * SPECK) for (const at of piece.pixels) on[at] = 1;
  return { mask: { ...mask, on }, thick };
}

/** Adelgaza la tinta hasta un píxel sin romperla (Zhang y Suen, 1984). */
function thin({ width, height, on: before }: Mask): Mask {
  const on = before.slice();
  for (let i = 0; i < on.length; i++) if (i < width || i >= on.length - width || i % width === 0 || i % width === width - 1) on[i] = 0;
  let left = litOf(on);
  for (let changed = true; changed;) {
    changed = false;
    for (const step of [0, 1]) {
      const gone = left.filter((at) => {
        const n = on[at - width]!, e = on[at + 1]!, s = on[at + width]!, w = on[at - 1]!;
        const ring = [n, on[at - width + 1]!, e, on[at + width + 1]!, s, on[at + width - 1]!, w, on[at - width - 1]!];
        let count = 0, turns = 0;
        for (let i = 0; i < 8; i++) { count += ring[i]!; if (!ring[i] && ring[(i + 1) % 8]) turns++; }
        if (count < 2 || count > 6 || turns !== 1) return false;
        return step ? !(n && e && w) && !(n && s && w) : !(n && e && s) && !(e && s && w);
      });
      if (!gone.length) continue;
      changed = true;
      for (const at of gone) on[at] = 0;
      left = left.filter((at) => on[at]);
    }
  }
  return { width, height, on };
}

/** Sigue la línea de un píxel de extremo o cruce a extremo o cruce. */
function follow({ width, on }: Mask, thick: number): number[][] {
  const beside = (at: number): number[] => {
    const straight = [at - 1, at + 1, at - width, at + width].filter((next) => on[next]);
    // En diagonal solo si no se llega ya por un lado: así una esquina no parece un cruce.
    const corners = [[-1, -width], [1, -width], [-1, width], [1, width]].filter(([x, y]) => on[at + x! + y!] && !on[at + x!] && !on[at + y!]).map(([x, y]) => at + x! + y!);
    return [...straight, ...corners];
  };
  const links = new Map(litOf(on).map((at) => [at, beside(at)]));
  const used = new Set<string>(), key = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);
  const lines: number[][] = [];
  function walk(from: number, to: number): void {
    const line = [from, to];
    used.add(key(from, to));
    for (;;) {
      const at = line.at(-1)!, next = links.get(at)!;
      const onward = next.length === 2 ? next.find((other) => !used.has(key(at, other))) : undefined;
      if (onward === undefined) break;
      used.add(key(at, onward));
      line.push(onward);
    }
    const ends = [line[0]!, line.at(-1)!].map((end) => links.get(end)!.length);
    // Un pelo que sale de un cruce, más corto que medio grosor del boli, lo inventa el adelgazado.
    if (line.length <= thick * SPUR && Math.min(...ends) === 1 && Math.max(...ends) > 2) return;
    lines.push(line);
  }
  const start = (at: number): void => { for (const next of links.get(at)!) if (!used.has(key(at, next))) walk(at, next); };
  for (const [at, next] of links) if (next.length === 0) lines.push([at]); else if (next.length !== 2) start(at);
  for (const at of links.keys()) start(at); // lo que queda son curvas cerradas
  return lines;
}

/** Lo lejos que está cada punto de tinta del borde, contando en rectas y diagonales. */
function depthOf({ width, height, on }: Mask): Float32Array {
  const depth = Float32Array.from(on, (inked) => (inked ? 1e6 : 0)), step = (at: number, x: number, y: number, dx: number, dy: number, cost: number): void => {
    const u = x + dx, v = y + dy, near = u < 0 || v < 0 || u >= width || v >= height ? 0 : depth[at + dy * width + dx]!;
    if (near + cost < depth[at]!) depth[at] = near + cost;
  };
  for (const back of [false, true]) for (let i = 0; i < on.length; i++) {
    const at = back ? on.length - 1 - i : i, x = at % width, y = (at - x) / width, way = back ? 1 : -1;
    if (!on[at]) continue;
    step(at, x, y, way, 0, 1);
    step(at, x, y, 0, way, 1);
    step(at, x, y, way, way, Math.SQRT2);
    step(at, x, y, -way, way, Math.SQRT2);
  }
  return depth;
}

/** Las líneas de la foto, píxel a píxel y de izquierda a derecha, con lo ancha que es en cada uno si `wide`: medirlo tarda. Vacío si no se ve nada escrito. */
export function linesOf(photo: Gray, wide: boolean): { readonly line: Stroke; readonly widths: readonly number[] }[] {
  const { width, height } = photo, seen = darkness(photo), dark = smooth(seen.dark, width), pen = topOf(dark, INKED);
  if (pen < FAINT) return [];
  const penAt = penOf(dark, width, height, pen), on = new Uint8Array(dark.length);
  for (let at = 0; at < on.length; at++) on[at] = Number(dark[at]! > penAt(at) * INK);
  const { mask, thick } = clean({ width, height, on }, smooth(seen.line, width), penAt), depth = wide ? depthOf(mask) : undefined;
  const leftOf = (line: Stroke): number => line.reduce((least, value, i) => (i % 2 ? least : Math.min(least, value)), Infinity);
  return follow(thin(mask), thick).map((line) => ({ line: line.flatMap((at) => [at % width, Math.floor(at / width)]), widths: depth ? line.map((at) => Math.max(2 * depth[at]! - 1, 1)) : [] })).sort((a, b) => leftOf(a.line) - leftOf(b.line));
}

/** Los trazos de la foto, sin los puntos que sobran. */
export const strokesOf = (photo: Gray): Stroke[] => linesOf(photo, false).map(({ line }) => simplify(line, 0.8));

/** Lo que mide una letra corriente en el papel. */
const LETTER = 40;

/** Los trazos de una foto, al tamaño de la letra escrita a mano y con su esquina en ese sitio. */
export function placed(strokes: readonly Stroke[], left: number, top: number): Stroke[] {
  const frame = frameOf(strokes), tall = strokes.map((stroke) => heightOf(frameOf([stroke]))).sort((a, b) => a - b);
  // Ni las motas ni una integral enorme dicen cuánto mide una letra: se compara con lo que es alto pero corriente.
  const letters = tall.filter((height) => height > tall[Math.floor((tall.length - 1) * 0.75)]! * 0.3), scale = LETTER / Math.max(letters[letters.length >> 1] ?? 0, heightOf(frame) / 50, 1);
  return strokes.map((stroke) => stroke.map((value, i) => (i % 2 ? (value - frame.top) * scale + top : (value - frame.left) * scale + left)));
}
