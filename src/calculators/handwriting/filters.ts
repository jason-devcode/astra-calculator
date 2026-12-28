/** Filtros de imagen: dejan la tinta sola. Trabajan con cuánto se aparta cada punto del papel, de 0 a 1, y así valen igual para papel y pizarra. */
import type { Gray } from './photo';
import { curvesOf, traced } from './vector';
import { activeOf, toned, type Filter, type Kind, type Tone } from './tone';

/** Píxeles en color, como los da un lienzo. */
export interface Pixels { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }
/** La luz de cada punto, de 0 a 1: en tres colores o, si ya no hacen falta, en uno. */
type Colors = readonly Float32Array[];
/** Una imagen de un solo valor por punto. */
interface Plate { readonly width: number; readonly height: number; readonly ink: Float32Array }

/** Las medidas de los filtros son para una imagen de este lado mayor. */
const NOMINAL = 1600;
/** Lado de las zonas en que se busca el color del papel, y tonos en que se agrupa. */
const TILE = 80, TONES = 32;
/** Lo que se aparta del papel y aún es papel, con el filtro al máximo. */
export const STAIN = 0.45;
/** Qué parte de la imagen, como poco, es tinta. */
const INKED = 0.002;
/** Una raya de cuadrícula es recta en este largo, y más pálida que esta parte de la tinta. */
const RUN = 170, PALER = 0.72;
/** Más floja que esto, o que tantas veces el grano del papel, no se ve; y con menos rayas que estas no es una cuadrícula. */
const FAINT = 0.03, GRAIN = 1.7, RULES = 3;
/** Las rayas se buscan en una imagen de la mitad, que tarda la cuarta parte. */
const HALF = 2;
/** Una raya se cruza en menos de esto. Si el boli sigue al otro lado, en alguna de estas direcciones, no se corta. */
const BRIDGE = 12, WAYS = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)] as const);
/** Inclinaciones que se prueban, y cuánto puede variar por la perspectiva. */
const TILT = 0.24, STEP = 0.01, LEAN = [-0.03, -0.015, 0, 0.015, 0.03];
/** Lo ancho de un trazo y de lo que tiene alrededor, para realzar bordes, y cuánto se realza lo que destaca. */
export const NARROW = 1, WIDE = 14, RIDGE = 3;
/** Entre qué partes del camino de oscuro a claro queda el borde al suavizar: cuanto más juntas, más nítido. */
export const FIRM = [0.25, 0.75] as const;
/** Se busca lo claro y lo oscuro a tantas veces lo que se suaviza: más cerca solo habría grises intermedios, y saldrían halos. */
export const AROUND = 2;
/** Lo que se desenfoca para separar un borde de lo que tiene al lado. */
export const softness = (unit: number): number => Math.max(2 * unit, 1);

const clamp = (value: number, from = 0, to = 1): number => (value < from ? from : value > to ? to : value);

/** Media en un cuadrado de `reach` a cada lado. Si no es entero, los puntos del borde cuentan en parte. */
function mean({ width, height, ink }: Plate, reach: number): Float32Array {
  const across = new Float32Array(ink.length), out = new Float32Array(ink.length), low = Math.floor(reach), part = reach - low, total = 2 * reach + 1;
  if (reach <= 0) return ink.slice();
  const pass = (from: Float32Array, to: Float32Array, count: number, length: number, next: number, other: number): void => {
    for (let line = 0; line < count; line++) {
      const start = line * other, at = (i: number): number => from[start + clamp(i, 0, length - 1) * next]!;
      let sum = 0;
      for (let i = -low; i <= low; i++) sum += at(i);
      for (let i = 0; i < length; i++) { to[start + i * next] = (sum + part * (at(i - low - 1) + at(i + low + 1))) / total; sum += at(i + low + 1) - at(i - low); }
    }
  };
  pass(ink, across, height, width, 1, width);
  pass(across, out, width, height, width, 1);
  return out;
}
/** Dos medias seguidas se parecen a un desenfoque de verdad. */
const blurred = (plate: Plate, reach: number): Float32Array => mean({ ...plate, ink: mean(plate, reach) }, reach);

/** Lo más oscuro en un cuadrado de `reach` a cada lado; con `sign` -1, lo más claro. */
function extreme({ width, height, ink }: Plate, reach: number, sign: 1 | -1): Float32Array {
  const pass = (from: Float32Array, count: number, length: number, next: number, other: number): Float32Array => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < count; line++) for (let i = 0, start = line * other; i < length; i++) {
      const first = i > reach ? i - reach : 0, last = i + reach < length ? i + reach : length - 1;
      let best = from[start + first * next]! * sign;
      for (let at = start + (first + 1) * next, end = start + last * next; at <= end; at += next) { const value = from[at]! * sign; if (value < best) best = value; }
      to[start + i * next] = best * sign;
    }
    return to;
  };
  return pass(pass(ink, height, width, 1, width), width, height, width, 1);
}
/** Suaviza la forma y vuelve a marcar el borde, entre lo más claro y lo más oscuro de alrededor. */
function rounded(plate: Plate, reach: number): Float32Array {
  const soft = blurred(plate, reach), far = Math.ceil(reach * AROUND), low = blurred({ ...plate, ink: extreme(plate, far, 1) }, reach), high = blurred({ ...plate, ink: extreme(plate, far, -1) }, reach);
  return soft.map((value, at) => {
    const range = high[at]! - low[at]!, t = clamp(((value - low[at]!) / Math.max(range, 1e-4) - FIRM[0]) / (FIRM[1] - FIRM[0]));
    return low[at]! + range * t * t * (3 - 2 * t);
  });
}

/** El valor que solo supera esa parte de los puntos. */
export function topOf(values: Float32Array, part: number): number {
  const bins = new Uint32Array(256);
  for (const value of values) bins[Math.floor(clamp(value) * 255)]!++;
  let level = 255;
  for (let left = values.length * part - bins[255]!; left > 0 && level > 0; left -= bins[level]!) level--;
  return level / 255;
}

const colorsOf = ({ data }: Pixels): Colors => [0, 1, 2].map((c) => { const color = new Float32Array(data.length / 4); for (let at = 0; at < color.length; at++) color[at] = data[at * 4 + c]! / 255; return color; });
const grayOf = (colors: Colors): Float32Array => { const [red, green, blue] = colors; return green && blue ? red!.map((value, at) => value * 0.3 + green[at]! * 0.59 + blue[at]! * 0.11) : red!; };

/** El color del papel en cada zona, de izquierda a derecha y de arriba abajo, por canales. */
export interface Tiles { readonly across: number; readonly down: number; readonly colors: Colors }
/** El color que más se repite en cada zona: el del papel. */
function tilesOf(colors: Colors, width: number, height: number, unit: number): Tiles {
  const light = grayOf(colors), tile = Math.max(TILE * unit, 16), skip = tile < 40 ? 1 : 2;
  const across = Math.max(Math.round(width / tile), 1), down = Math.max(Math.round(height / tile), 1), found = colors.map(() => new Float32Array(across * down));
  for (let v = 0; v < down; v++) for (let u = 0; u < across; u++) {
    const counts = new Uint32Array(TONES), sums = colors.map(() => new Float64Array(TONES));
    for (let y = Math.floor((v * height) / down); y < Math.floor(((v + 1) * height) / down); y += skip) for (let x = Math.floor((u * width) / across); x < Math.floor(((u + 1) * width) / across); x += skip) {
      const at = y * width + x, tone = Math.min(Math.floor(light[at]! * TONES), TONES - 1);
      counts[tone]!++;
      for (let c = 0; c < colors.length; c++) sums[c]![tone]! += colors[c]![at]!;
    }
    // Con sus vecinos: el papel cae a menudo entre dos tonos.
    const weight = (tone: number): number => (counts[tone - 1] ?? 0) + counts[tone]! + (counts[tone + 1] ?? 0);
    let best = 0;
    for (let tone = 1; tone < TONES; tone++) if (weight(tone) > weight(best)) best = tone;
    sums.forEach((sum, c) => { found[c]![v * across + u] = ((sum[best - 1] ?? 0) + sum[best]! + (sum[best + 1] ?? 0)) / Math.max(weight(best), 1); });
  }
  return { across, down, colors: found };
}
/** Entre zonas, el papel cambia poco a poco, como una sombra. */
function paperOf({ across, down, colors }: Tiles, width: number, height: number): (x: number, y: number, channel: number) => number {
  return (x, y, c) => {
    const px = clamp((x / width) * across - 0.5, 0, across - 1), py = clamp((y / height) * down - 0.5, 0, down - 1), u = Math.floor(px), v = Math.floor(py), a = px - u, b = py - v;
    const at = (du: number, dv: number): number => colors[c]![Math.min(v + dv, down - 1) * across + Math.min(u + du, across - 1)]!;
    return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
  };
}

/** Cuánto se aparta cada punto del color del papel. Cuenta el canal en que más: un boli azul se ve mejor en el rojo. */
function apart(colors: Colors, width: number, height: number, unit: number, spare = 0): Plate {
  const paper = paperOf(tilesOf(colors, width, height, unit), width, height), ink = new Float32Array(width * height), CELL = 4;
  const behind = colors.map(() => 0);
  for (let top = 0; top < height; top += CELL) for (let left = 0; left < width; left += CELL) {
    for (let c = 0; c < behind.length; c++) behind[c] = paper(left + CELL / 2, top + CELL / 2, c);
    for (let y = top; y < Math.min(top + CELL, height); y++) for (let x = left; x < Math.min(left + CELL, width); x++) {
      const at = y * width + x;
      let most = 0;
      for (let c = 0; c < behind.length; c++) { const paper = behind[c]!; most = Math.max(most, Math.abs(colors[c]![at]! - paper) / Math.max(paper, 1 - paper)); }
      ink[at] = clamp((most - spare) / (1 - spare));
    }
  }
  return { width, height, ink };
}

/** Reducida quedándose con lo más marcado: una raya fina no se diluye. */
function halved({ width, height, ink }: Plate): Plate {
  const small = { width: Math.ceil(width / HALF), height: Math.ceil(height / HALF) }, out = new Float32Array(small.width * small.height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const cell = Math.floor(y / HALF) * small.width + Math.floor(x / HALF); out[cell] = Math.max(out[cell]!, ink[y * width + x]!); }
  return { ...small, ink: out };
}
const turned = ({ width, height, ink }: Plate): Plate => {
  const out = new Float32Array(ink.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[x * height + y] = ink[y * width + x]!;
  return { width: height, height: width, ink: out };
};

/** La inclinación con la que más tinta pálida cae en las mismas filas. */
function tiltOf({ width, height, ink }: Plate, pen: number): number {
  const skip = Math.max(Math.round(width / 200), 1), room = Math.ceil(TILT * width) + 1, most = pen * PALER;
  let best = 0, strongest = -1;
  const rows = new Float32Array(height + 2 * room), look = (slope: number): void => {
    rows.fill(0);
    for (let x = 0; x < width; x += skip) for (let y = 0, row = room - Math.round(slope * x); y < height; y++, row++) { const value = ink[y * width + x]!; rows[row]! += value < most ? value : most; }
    let strength = 0;
    for (let row = 1; row < rows.length; row++) strength += (rows[row]! - rows[row - 1]!) ** 2;
    if (strength > strongest) { strongest = strength; best = slope; }
  };
  for (let i = Math.round(-TILT / STEP); i <= TILT / STEP; i++) look(i * STEP);
  return best;
}

/** El menor valor en cada tramo de ese largo y, con el mayor de los menores, lo que es así de fuerte en un tramo entero. */
function opened(line: Float32Array, count: number, run: number, part: number): Float32Array {
  // Por trocitos: un punto flojo no parte la raya.
  const cells = Math.ceil(count / part), means = new Float32Array(cells), size = Math.max(Math.round(run / part), 2), lows = new Float32Array(cells), out = new Float32Array(cells);
  for (let cell = 0; cell < cells; cell++) { let sum = 0, seen = 0; for (let i = cell * part; i < Math.min((cell + 1) * part, count); i++) { sum += line[i]!; seen++; } means[cell] = sum / seen; }
  for (let cell = 0; cell + size <= cells; cell++) { let low = 1; for (let i = 0; i < size; i++) low = Math.min(low, means[cell + i]!); lows[cell] = low; }
  for (let cell = 0; cell < cells; cell++) for (let i = Math.max(cell - size + 1, 0); i <= cell; i++) out[cell] = Math.max(out[cell]!, lows[i]!);
  return out;
}

/** Lo que hay de rayas largas, rectas y pálidas, casi horizontales, si son bastantes. */
function rulesOf(plate: Plate, unit: number, pen: number): Float32Array | undefined {
  const { width, height, ink } = plate, rules = new Float32Array(ink.length), run = Math.min(RUN * unit, width * 0.8), part = Math.max(Math.round(run / 10), 1);
  if (run < 24) return undefined;
  // Lo que destaca de lo que tiene arriba y abajo. Con un punto de más a cada lado: la raya no cae siempre en la misma fila.
  const calm = mean(plate, Math.max(Math.round(6 * unit), 2)), stands = ink.map((value, at) => Math.max(value - calm[at]!, 0));
  const thick = stands.map((value, at) => Math.max(value, stands[at - width] ?? 0, stands[at + width] ?? 0)), least = Math.max(FAINT, topOf(thick, 0.5) * GRAIN), back = topOf(calm, 0.5);
  const tilt = tiltOf(plate, pen), line = new Float32Array(width), crossed = new Uint8Array(height);
  for (const lean of LEAN) {
    const slope = tilt + lean, drop = Array.from({ length: width }, (_, x) => Math.round(slope * x)), low = Math.min(0, drop[width - 1]!), high = Math.max(0, drop[width - 1]!);
    for (let row = -high; row < height - low; row++) {
      let from = 0, to = width;
      if (slope) { const a = -row / slope, b = (height - 1 - row) / slope; from = clamp(Math.ceil(Math.min(a, b)), 0, width); to = clamp(Math.floor(Math.max(a, b)), 0, width); }
      while (from < to && (row + drop[from]! < 0 || row + drop[from]! >= height)) from++;
      while (to > from && (row + drop[to - 1]! < 0 || row + drop[to - 1]! >= height)) to--;
      const count = to - from;
      if (count < run) continue;
      for (let i = 0; i < count; i++) line[i] = thick[(row + drop[from + i]!) * width + from + i]!;
      const found = opened(line, count, run, part);
      for (let i = 0; i < count; i++) {
        const level = found[Math.floor(i / part)]!;
        if (level < least || level > pen * PALER) continue; // tan marcada como el boli, es suya: una fracción
        const at = (row + drop[from + i]!) * width + from + i;
        rules[at] = Math.max(rules[at]!, level + back);
      }
    }
  }
  // Se cuentan en la columna del medio, y en otras dos por si una se corta.
  const counts = [0.25, 0.5, 0.75].map((place) => {
    const x = Math.floor(width * place);
    let count = 0, inside = false;
    for (let y = 0; y < height; y++) { const on = rules[y * width + x]! > 0; if (on && !inside) count++; inside = on; crossed[y] = Number(on); }
    // Si casi todo son rayas, no hay ninguna: es el grano del papel.
    return crossed.reduce((sum, on) => sum + on, 0) > height * 0.4 ? 0 : count;
  }).sort((a, b) => a - b);
  // Cada dirección cuenta por su lado: en papel rayado, los palos de las letras no son rayas verticales.
  return counts[1]! < RULES ? undefined : rules;
}

/** El tono de verdad de las rayas: lo encontrado es solo lo que destacan, que baja cuanto más gruesas. Entre sus puntos cuenta el centro, no los bordes ni el boli que las cruza. */
function toneOfRules(ink: Float32Array, rules: Float32Array | undefined): number {
  if (!rules) return 0;
  const usual = topOf(rules, rules.reduce((sum, rule) => sum + Number(rule > 0), 0) / rules.length / 2);
  // Ni las más flojas ni las más fuertes: una barra de fracción deja a su lado algo que parece una raya.
  return topOf(ink.filter((_, at) => rules[at]! > usual * 0.9 && rules[at]! < usual * 1.5), 0.25);
}

/** Los puntos por lado que se juntan en uno para echar un vistazo: se queda el que más se aparta del papel, y así una raya fina no se pierde. */
const GLANCE = 4;
/** Lo marcada que está la cuadrícula, comparada con el boli, sin quitarla: 0 si no hay. Con un vistazo basta, y tarda la décima parte. */
export function gridOf({ width, height, data }: Pixels, unit: number): number {
  const across = Math.floor(width / GLANCE), down = Math.floor(height / GLANCE);
  if (across < 8 || down < 8) return 0;
  const some = [0, 1, 2].map(() => new Float32Array(across * down));
  for (let v = 0; v < down; v++) for (let u = 0; u < across; u++) { const at = ((v * GLANCE + 1) * width + u * GLANCE + 1) * 4; for (let c = 0; c < 3; c++) some[c]![v * across + u] = data[at + c]! / 255; }
  const paper = paperOf(tilesOf(some, across, down, unit / GLANCE), across, down), ink = new Float32Array(across * down);
  for (let v = 0; v < down; v++) for (let u = 0; u < across; u++) {
    let most = 0;
    for (let c = 0; c < 3; c++) {
      const behind = paper(u + 0.5, v + 0.5, c) * 255, room = Math.max(behind, 255 - behind);
      for (let y = v * GLANCE; y < (v + 1) * GLANCE; y++) for (let x = u * GLANCE; x < (u + 1) * GLANCE; x++) { const away = Math.abs(data[(y * width + x) * 4 + c]! - behind) / room; if (away > most) most = away; }
    }
    ink[v * across + u] = most;
  }
  const plate = { width: across, height: down, ink }, lying = turned(plate), pen = topOf(ink, INKED);
  return Math.max(toneOfRules(ink, rulesOf(plate, unit / GLANCE, pen)), toneOfRules(lying.ink, rulesOf(lying, unit / GLANCE, pen))) / Math.max(pen, 0.05);
}

/** Quita las rayas impresas del papel, si las hay. Donde el boli las cruza, se queda el boli. */
export function withoutGrid(plate: Plate, unit: number): { plate: Plate; found: boolean; /** Lo marcada que está, comparada con el boli. */ strength: number } {
  const small = halved(plate), most = topOf(small.ink, INKED), lying = turned(small), level = rulesOf(small, unit / HALF, most), side = rulesOf(lying, unit / HALF, most);
  if (!level && !side) return { plate, found: false, strength: 0 };
  // Entre la raya y el boli, a medio camino, empieza el boli.
  const { width } = plate, tone = topOf(plate.ink, INKED), upright = side && turned({ width: small.height, height: small.width, ink: side }).ink;
  const ruleAt = (x: number, y: number): number => { const cell = Math.floor(y / HALF) * small.width + Math.floor(x / HALF); return Math.max(level?.[cell] ?? 0, upright?.[cell] ?? 0); };
  const reach = Math.max(Math.round(BRIDGE * unit), 4), pen = tone * 0.6;
  /** Hacia dónde se sale de la raya, y si allí hay boli. */
  const leads = (x: number, y: number, dx: number, dy: number): boolean => {
    for (let i = 1; i <= reach; i++) {
      const u = Math.round(x + dx * i), v = Math.round(y + dy * i);
      if (u < 0 || v < 0 || u >= width || v >= plate.height) return false;
      if (!ruleAt(u, v)) return plate.ink[v * width + u]! > pen;
    }
    return false;
  };
  const ink = plate.ink.map((value, at) => {
    const x = at % width, y = (at - x) / width, rule = ruleAt(x, y);
    if (!rule) return value;
    if (value > rule * 0.9 && WAYS.some(([dx, dy]) => leads(x, y, dx, dy) && leads(x, y, -dx, -dy))) return value;
    return value * clamp(((value - rule) / Math.max(tone - rule, 0.05) - 0.4) / 0.25);
  });
  return { plate: { ...plate, ink }, found: true, strength: Math.max(toneOfRules(small.ink, level), toneOfRules(lying.ink, side)) / tone };
}

/** Cuánto mide en esta imagen una unidad de los filtros. `scale`, si está ampliada o reducida respecto a la imagen entera. */
export const unitOf = (width: number, height: number, scale = 1): number => (Math.max(width, height) * scale) / NOMINAL;

/** La imagen sin cuadrícula. Se recuerda: el ajuste automático la mira para decidir, y luego hace falta otra vez. */
const seen = new WeakMap<Pixels, ReturnType<typeof withoutGrid>>();
export function clearedOf(image: Pixels, unit: number): ReturnType<typeof withoutGrid> {
  let cleared = seen.get(image);
  if (!cleared) seen.set(image, cleared = withoutGrid(apart(colorsOf(image), image.width, image.height, unit), unit));
  return cleared;
}

/** Si a partir de ahí algún filtro distingue la tinta por su color. Si no, basta con la luz. */
const TINTED = new Set<Kind>(['paper', 'grid', 'edges']);
export const needsColor = (steps: Tone, at: number): boolean => steps.slice(at).some(({ kind }) => TINTED.has(kind));

/** Un filtro. glass.ts hace las mismas cuentas en la gráfica: si cambia uno, cambia el otro. */
function applied(colors: Colors, { kind, value }: Filter, { width, height }: { readonly width: number; readonly height: number }, unit: number, first?: Pixels): Colors {
  const inked = (ink: Float32Array): Colors => [ink.map((dark) => 1 - clamp(dark))];
  switch (kind) {
    case 'bright': case 'contrast': case 'gamma': return colors.map((color) => color.map((light) => toned(kind, value, light)));
    case 'blur': return colors.map((ink) => blurred({ width, height, ink }, value * unit));
    case 'smooth': return colors.map((ink) => rounded({ width, height, ink }, value * unit));
    case 'vector': return colors.map((color) => Float32Array.from(traced(curvesOf({ width, height, light: Uint8Array.from(color, (light) => Math.round(light * 255)) }, unit), width, height).light, (light) => light / 255));
    case 'sharp': return colors.map((ink) => { const soft = blurred({ width, height, ink }, softness(unit)); return ink.map((light, i) => clamp(light + value * (light - soft[i]!))); });
    case 'paper': return inked(apart(colors, width, height, unit, value * STAIN).ink);
    case 'grid': {
      // Sin cuadrícula que quitar, la imagen se queda como está: aplanarla solo le quitaría detalle a una pizarra borrosa.
      const { plate, found } = first ? clearedOf(first, unit) : withoutGrid(apart(colors, width, height, unit), unit);
      return found ? inked(plate.ink) : colors;
    }
    case 'edges': {
      // Lo que es más oscuro que su alrededor, si mide lo que un trazo: así no sale cada borde por su lado.
      const plate = apart(colors, width, height, unit), near = blurred(plate, NARROW * unit), far = blurred(plate, WIDE * unit);
      return inked(plate.ink.map((ink, i) => ink * (1 - value) + clamp((near[i]! - far[i]!) * RIDGE) * value));
    }
  }
}

/** La luz que queda tras los filtros, uno detrás de otro. `unit` sale de `unitOf`. */
export function filtered(image: Pixels, tone: Tone, unit: number): Gray {
  const { width, height, data } = image, steps = activeOf(tone), light = new Uint8Array(width * height);
  if (!steps.length) {
    for (let at = 0; at < light.length; at++) light[at] = Math.round(data[at * 4]! * 0.3 + data[at * 4 + 1]! * 0.59 + data[at * 4 + 2]! * 0.11);
    return { width, height, light };
  }
  let colors = colorsOf(image);
  steps.forEach((step, at) => { colors = applied(needsColor(steps, at) ? colors : [grayOf(colors)], step, image, unit, at ? undefined : image); });
  const gray = grayOf(colors);
  for (let at = 0; at < light.length; at++) light[at] = Math.round(gray[at]! * 255);
  return { width, height, light };
}

/** El papel que encuentra cada filtro que lo necesita, por su puesto en la lista. Con una imagen reducida sale el mismo. */
export function papersOf(image: Pixels, steps: Tone, unit: number): ReadonlyMap<number, Tiles> {
  const papers = new Map<number, Tiles>(), last = steps.findLastIndex(({ kind }) => TINTED.has(kind));
  let colors = colorsOf(image);
  steps.slice(0, last + 1).forEach((step, at) => {
    if (TINTED.has(step.kind)) papers.set(at, tilesOf(colors, image.width, image.height, unit));
    if (at < last) colors = applied(colors, step, image, unit);
  });
  return papers;
}
