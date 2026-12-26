import type { I18n } from '@/core/contracts';
import type { View } from '@/ui/hyper';
import { analyse, usesAsFunction, type Item } from './document';
import { blankRow, type State } from './engine';
import type { Formula } from './formula';
import { readUnit } from './settings';
import type { Special } from './special';
import type { Window } from './window';

type Words = Pick<I18n, 't'>;

const known = new WeakMap<State['slots'], Item[]>();

/** Las filas ya leídas. Se piden en cada fotograma y solo cambian al escribir. */
export function itemsOf({ slots }: Pick<State, 'slots'>): Item[] {
  let items = known.get(slots);
  if (!items) known.set(slots, (items = analyse(slots)));
  return items;
}

/** Función de cada fila visible; null en las demás. */
export const curves = (state: Pick<State, 'slots'>): (Formula | null)[] =>
  itemsOf(state).map((item, i) => (item.kind === 'function' && state.slots[i]!.visible ? item.formula : null));

/** Con las cifras justas: sin ceros de más ni restos binarios. */
export function formatNumber(value: number, point: string, digits = 8): string {
  const size = Math.abs(value);
  const text = size !== 0 && (size < 1e-5 || size >= 1e7)
    ? value.toExponential(digits - 1).replace(/\.?0+e/, 'e').replace('+', '')
    : String(Number(value.toPrecision(digits)));
  return text.replaceAll('-', '−').replace('.', point);
}

/** Decimales que distinguen un píxel del siguiente. */
export const decimalsOf = (unit: number): number => Math.min(12, Math.max(0, Math.ceil(-Math.log10(unit))));

/** Para escribir en una fila: siempre con punto y sin exponente. */
const plain = (value: number, decimals: number): string => String(Number(value.toFixed(decimals))).includes('e') ? value.toFixed(decimals) : String(Number(value.toFixed(decimals)));

/** El mismo texto con otro valor: `a = 1` → `a = 1.5`, `A = (1, 2)` → `A = (3, 2)`. */
export const withValue = (text: string, value: number): string => `${text.split('=')[0]!.trim()} = ${plain(value, 12)}`;
export const withPoint = (text: string, x: number, y: number, { ux, uy }: Pick<Window, 'ux' | 'uy'>): string =>
  `${text.slice(0, text.indexOf('('))}(${plain(x, decimalsOf(ux))}, ${plain(y, decimalsOf(uy))})`;

/** Recorrido del deslizador: ±5, como en GeoGebra, o la potencia de diez que abarque el valor. */
export function sliderRange(value: number): { bound: number; step: number } {
  const bound = Math.abs(value) <= 5 ? 5 : 10 ** Math.ceil(Math.log10(Math.abs(value)) - 1e-12);
  return { bound, step: bound / 50 };
}

/** Curva más cercana al punto, medida en píxeles en perpendicular a ella; null si ninguna está a menos de `reach`. */
export function nearest(state: State, x: number, y: number, reach: number): number | null {
  const { ux, uy } = state.window;
  let best: number | null = null;
  let distance = reach;
  curves(state).forEach((formula, index) => {
    if (!formula) return;
    const height = formula(x, 0);
    const slope = (formula(x + ux, 0) - height) / uy; // en píxeles
    const gap = Math.abs(height - y) / uy / Math.hypot(1, Number.isFinite(slope) ? slope : 0);
    if (gap < distance) [best, distance] = [index, gap];
  });
  return best;
}

const at = (x: number, y: number, { t }: Words): string => `x = ${formatNumber(x, t('point'))}   y = ${formatNumber(y, t('point'))}`;

/** Punto de una curva. La x se redondea y la y se calcula con ella: lo que se lee es coherente. */
export function tracePoint(state: State, index: number, exact: number, words: Words): { x: number; y: number; text: string } | null {
  const formula = curves(state)[index];
  if (!formula) return null;
  const x = Number(exact.toFixed(decimalsOf(state.window.ux)));
  const y = formula(x, 0);
  return Number.isFinite(y) ? { x, y, text: at(x, y, words) } : null;
}

export function describeSpecial(state: State, { kind, x, y, other }: Special, words: Words): string {
  const item = other === undefined ? undefined : itemsOf(state)[other];
  const name = item?.kind === 'function' ? item.name : '';
  // Las raíces y extremos se calculan por aproximación: sus últimas cifras no son de fiar.
  const tidy = (value: number, unit: number): number => Number(value.toFixed(Math.min(12, decimalsOf(unit) + 4)));
  const { ux, uy } = state.window;
  return `${words.t(`special.${kind}`, { name })}: ${at(tidy(x, ux), tidy(y, uy), words)}`;
}

export function present(state: State, { t }: Words): View {
  const view: Record<string, unknown> = {
    ...state.settings, canAdd: blankRow(state) >= 0,
    badUnitX: readUnit(state.settings.unitX) === null, badUnitY: readUnit(state.settings.unitY) === null,
  };
  itemsOf(state).forEach((item, i) => {
    const slot = state.slots[i]!;
    view[`used${i}`] = slot !== null;
    view[`text${i}`] = slot?.text ?? '';
    view[`visible${i}`] = slot?.visible ?? false;
    view[`name${i}`] = item.kind === 'function' && !item.typed && item.name ? `${item.name}(x) =` : '';
    view[`valid${i}`] = item.kind !== 'empty' && item.kind !== 'error';
    view[`drawn${i}`] = item.kind !== 'value';
    view[`error${i}`] = item.kind === 'error' ? t(`error.${item.code}`, { name: item.name }) : '';
    // Una letra suelta sin definir: se ofrece crearla como número, salvo que se use como función.
    const missing = item.kind === 'error' && item.code === 'unknown' && /^\p{L}$/u.test(item.name)
      && !usesAsFunction(slot?.text ?? '', item.name) && blankRow(state) >= 0;
    view[`missing${i}`] = missing;
    view[`create${i}`] = missing ? t('create', { name: item.name }) : '';
    view[`slider${i}`] = item.kind === 'value' && item.slider;
    view[`value${i}`] = item.kind === 'value' ? item.value : 0;
    view[`result${i}`] = item.kind === 'value' && !item.slider ? `= ${formatNumber(item.value, t('point'))}` : '';
  });
  return view;
}
