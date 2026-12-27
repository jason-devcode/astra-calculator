/** Los filtros de imagen, en el orden en que se aplican. Lo que se ve en la pantalla es lo que se lee. */

/** De cuánto a cuánto va cada uno, y cómo está sin tocar. El orden es el de partida: primero queda la tinta sola, y después se retoca. */
export const RANGES = {
  /** Quita las rayas impresas: está o no está. La primera, porque es la que más tarda: así lo demás no obliga a repetirla. */
  grid: [0, 1, 0],
  /** Quita el color que más se repite, el del papel. */
  paper: [0, 1, 0],
  /** Realza lo que tiene la forma de un trazo. */
  edges: [0, 1, 0],
  /** Redondea los escalones de los píxeles sin emborronar el borde, como en los emuladores de consolas. */
  smooth: [0, 4, 0],
  /** Cambia lo escrito por trazos limpios, con su grosor (vector.ts): está o no está. */
  vector: [0, 1, 0],
  blur: [0, 5, 0],
  sharp: [0, 4, 0],
  bright: [0.5, 2.5, 1],
  contrast: [0.5, 2.5, 1],
  /** Aclara u oscurece los tonos medios sin tocar el blanco ni el negro. */
  gamma: [0.3, 3, 1],
} as const satisfies Record<string, readonly [from: number, to: number, plain: number]>;
export type Kind = keyof typeof RANGES;
export const KINDS = Object.keys(RANGES) as readonly Kind[];

/** Oculto, un filtro conserva su valor. */
export interface Filter { readonly kind: Kind; readonly value: number; readonly on: boolean }
/** Cada filtro está una vez. */
export type Tone = readonly Filter[];

/** Los que no tienen grados: valen siempre, y lo que cambia es si están puestos. También son los que tardan: la gráfica no sabe hacerlos. */
export const isSwitch = (kind: Kind): boolean => kind === 'grid' || kind === 'vector';
export const plainTone: Tone = KINDS.map((kind) => ({ kind, value: isSwitch(kind) ? 1 : RANGES[kind][2], on: !isSwitch(kind) }));
/** Los de partida, con esos valores puestos. */
export const toneOf = (values: Partial<Record<Kind, number>>): Tone => plainTone.map((filter) => (values[filter.kind] === undefined ? filter : { ...filter, value: values[filter.kind]!, on: true }));

export const isKind = (name: unknown): name is Kind => typeof name === 'string' && Object.hasOwn(RANGES, name);
/** Los que cambian algo. */
export const activeOf = (tone: Tone): Tone => tone.filter(({ kind, value, on }) => on && value !== RANGES[kind][2]);
export const changed = (tone: Tone, kind: Kind, change: Partial<Filter>): Tone => tone.map((filter) => (filter.kind === kind ? { ...filter, ...change } : filter));
/** Cambia el sitio de un filtro por el de al lado. */
export function moved(tone: Tone, kind: Kind, by: -1 | 1): Tone {
  const from = tone.findIndex((filter) => filter.kind === kind), to = from + by, next = [...tone];
  if (from < 0 || to < 0 || to >= tone.length) return tone;
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

const fits = (kind: Kind, value: unknown): value is number => Number.isFinite(value) && (value as number) >= RANGES[kind][0] && (value as number) <= RANGES[kind][1];
/** Los guardados. Lo que falta o no vale queda sin tocar; antes solo había brillo y contraste, sin orden. */
export function readTone(raw: unknown): Tone {
  if (!Array.isArray(raw)) return toneOf(Object.fromEntries(Object.entries(raw ?? {}).filter(([kind, value]) => isKind(kind) && fits(kind, value))));
  const known = raw.flatMap((each: Partial<Filter> | null): Filter[] => (isKind(each?.kind) ? [{ kind: each.kind, value: fits(each.kind, each.value) ? each.value : plainTone.find(({ kind }) => kind === each.kind)!.value, on: each.on === true }] : []));
  const once = known.filter(({ kind }, at) => known.findIndex((other) => other.kind === kind) === at);
  // Un filtro que aún no existía cuando se guardó entra detrás del que lleva delante de partida.
  return KINDS.reduce<Filter[]>((all, kind, at) => (all.some((filter) => filter.kind === kind) ? all : all.toSpliced(all.findIndex((filter) => filter.kind === KINDS[at - 1]) + 1, 0, plainTone[at]!)), once);
}

/** Si lo puede pintar el navegador él solo, y así ir a la vez que la cámara. */
export const isSimple = (tone: Tone): boolean => activeOf(tone).every(({ kind }) => kind === 'bright' || kind === 'contrast');
export const cssOf = (tone: Tone): string => (isSimple(tone) ? activeOf(tone).map(({ kind, value }) => `${kind === 'bright' ? 'brightness' : 'contrast'}(${value})`).join(' ') : '');

/** Cómo cambia cada luz, de 0 a 1. El brillo y el contraste, como `brightness()` y `contrast()` en CSS. */
export const toned = (kind: 'bright' | 'contrast' | 'gamma', value: number, light: number): number => {
  const next = kind === 'bright' ? light * value : kind === 'contrast' ? (light - 0.5) * value + 0.5 : light ** (1 / value);
  return Math.min(Math.max(next, 0), 1);
};
