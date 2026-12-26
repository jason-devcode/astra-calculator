import type { I18n, Rgba, Surface } from '@/core/contracts';
import { contour } from './contour';
import type { State } from './engine';
import type { Formula } from './formula';
import { sample } from './plot';
import { specialPoints, type Special } from './special';
import { curves, formatNumber, itemsOf } from './view-model';
import { axisTicks, piLabel, readUnit, type Settings } from './settings';
import { toPixel, toWorld, type Point, type Size, type Window } from './window';

export const COLORS = 6;

type Cached<T> = { formula: Formula; window: Window; width: number; height: number; value: T };

/** Recuerda el último resultado de cada fila: leer un punto de la curva no obliga a recalcularlas todas. */
function remember<T>(compute: (formula: Formula, window: Window, size: Size) => T) {
  const cache = new Map<number, Cached<T>>();
  return (index: number, formula: Formula, window: Window, { width, height }: Size): T => {
    const last = cache.get(index);
    if (last?.formula === formula && last.window === window && last.width === width && last.height === height) return last.value;
    const value = compute(formula, window, { width, height });
    cache.set(index, { formula, window, width, height, value });
    return value;
  };
}

/** Dibuja la gráfica. Los números de los ejes son texto de la página, en `labels`: la superficie solo sabe de formas. */
export function createPainter(host: HTMLElement, labels: HTMLElement, i18n: Pick<I18n, 't'>) {
  const curveOf = remember(sample);
  const contourOf = remember(contour);
  let palette: Record<string, Rgba> | undefined;
  let specials: { slots: State['slots']; window: Window; index: number; width: number; list: Special[] } | undefined;

  function color(name: string): Rgba {
    palette ??= {};
    return (palette[name] ??= parse(getComputedStyle(host).getPropertyValue(`--${name}`)));
  }
  const parse = (hex: string): Rgba => {
    const n = parseInt(hex.trim().slice(1), 16);
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
  };
  const faded = ([r, g, b]: Rgba, a: number): Rgba => [r, g, b, a];

  let used = 0;
  function label(text: string, x: number, y: number, className: string): void {
    const node = (labels.children[used++] ?? labels.appendChild(document.createElement('span'))) as HTMLElement;
    if (node.textContent !== text) node.textContent = text;
    node.className = className;
    node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  function grid(surface: Surface, window: Window, size: Size, settings: Settings): void {
    const { width, height } = size;
    const start = toWorld(window, size, 0, height);
    const end = toWorld(window, size, width, 0);
    const across = axisTicks(start.x, end.x, window.ux, readUnit(settings.unitX) ?? 1);
    const up = axisTicks(start.y, end.y, window.uy, readUnit(settings.unitY) ?? 1);
    const origin = toPixel(window, size, 0, 0);
    const line = color('outline');
    for (const [from, to, step, vertical] of settings.grid ? ([[start.x, end.x, across.step, true], [start.y, end.y, up.step, false]] as const) : []) {
      const minor = step / 5;
      for (let n = Math.ceil(from / minor); n * minor <= to; n++) {
        const { x, y } = toPixel(window, size, n * minor, n * minor);
        const shade = faded(line, n % 5 === 0 ? 0.55 : 0.2);
        if (vertical) surface.rect(Math.round(x), 0, 1, height, shade);
        else surface.rect(0, Math.round(y), width, 1, shade);
      }
    }
    const axis = color('on-variant');
    if (settings.axes) {
      surface.rect(Math.round(origin.x) - 0.5, 0, 1.5, height, axis);
      surface.rect(0, Math.round(origin.y) - 0.5, width, 1.5, axis);
    }

    // Si el eje queda fuera, sus números se pegan al borde más cercano.
    const baseline = Math.min(height - 18, Math.max(2, origin.y + 3));
    const side = Math.min(width - 6, Math.max(34, origin.x - 5));
    const nameX = settings.nameX.trim(), nameY = settings.nameY.trim();
    if (nameX) label(nameX, width - 64, Math.min(height - 44, Math.max(24, origin.y - 24)), 'graph-name graph-axis-x');
    if (nameY) label(nameY, Math.min(width - 80, Math.max(8, origin.x + 8)), 58, 'graph-name');
    if (!settings.numbers) return;
    const write = (value: number, unit: string): string => (/π|pi/i.test(unit) ? piLabel(value) : null) ?? formatNumber(value, i18n.t('point'));
    for (const x of across.values) if (x !== 0) label(write(x, settings.unitX), toPixel(window, size, x, 0).x, baseline, 'graph-tick graph-tick-x');
    for (const y of up.values) if (y !== 0) label(write(y, settings.unitY), side, toPixel(window, size, 0, y).y, 'graph-tick graph-tick-y');
  }

  function disc(surface: Surface, { x, y }: Point, radius: number, fill: Rgba): void {
    const ring = new Float32Array(50);
    for (let i = 0; i < 25; i++) {
      ring[i * 2] = x + (radius / 2) * Math.cos((i * Math.PI) / 12);
      ring[i * 2 + 1] = y + (radius / 2) * Math.sin((i * Math.PI) / 12);
    }
    surface.polyline(ring, radius, fill); // un anillo tan grueso como su radio no tiene hueco
  }

  const slotColor = (index: number): Rgba => color(`curve-${index % COLORS}`);

  function dot(surface: Surface, at: Point, index: number | null): void {
    disc(surface, at, 5.5, color('digit'));
    disc(surface, at, 4, index === null ? color('on-variant') : slotColor(index));
  }

  /** Puntos notables de la curva elegida, para marcarlos y para acertar con el dedo. */
  function specialsOf(state: State, index: number | null, size: Size): Special[] {
    const all = curves(state);
    const formula = index === null ? null : all[index];
    if (index === null || !formula || !state.settings.points) return [];
    if (specials?.slots !== state.slots || specials.window !== state.window || specials.index !== index || specials.width !== size.width) {
      const list = specialPoints(formula, all.map((other, i) => (i === index ? null : other)), state.window, size);
      specials = { slots: state.slots, window: state.window, index, width: size.width, list };
    }
    return specials.list;
  }

  return {
    specialsOf,
    /** Tras cambiar de tema. */
    forgetColors(): void {
      palette = undefined;
    },
    paint(surface: Surface, size: Size, state: State, selected: number | null, trace: Point | null): void {
      const { window, settings } = state;
      used = 0;
      surface.clear(color('digit'));
      grid(surface, window, size, settings);
      const items = itemsOf(state);
      items.forEach((item, i) => {
        if (!state.slots[i]?.visible) return;
        const thickness = settings.thickness + (i === selected ? 1 : 0);
        if (item.kind === 'function') surface.polyline(curveOf(i, item.formula, window, size), thickness, slotColor(i));
        if (item.kind === 'equation') surface.polyline(contourOf(i, item.formula, window, size), thickness, slotColor(i));
      });
      for (const { x, y } of specialsOf(state, selected, size)) dot(surface, toPixel(window, size, x, y), null);
      items.forEach((item, i) => {
        if (item.kind !== 'point' || !state.slots[i]?.visible || !Number.isFinite(item.x + item.y)) return;
        const at = toPixel(window, size, item.x, item.y);
        dot(surface, at, i);
        if (item.name) label(item.name, at.x + 8, at.y - 22, 'graph-name');
      });
      if (trace) dot(surface, toPixel(window, size, trace.x, trace.y), selected);
      while (labels.children.length > used) labels.lastChild!.remove();
    },
  };
}
