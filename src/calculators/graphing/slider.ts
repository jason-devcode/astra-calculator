/** Entre qué valores se mueve una variable, de cuánto en cuánto, y su animación. */
export interface Slider {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** Lo que tarda la animación en ir de un límite al otro, sean cuales sean. */
export const SWEEP_SECONDS = 5;

export const isSlider = ({ min, max, step }: Slider): boolean =>
  [min, max, step].every((value) => Number.isFinite(value) && Math.abs(value) <= 1e12) && min < max && step > 0 && step <= max - min;

/** Mientras no se elijan: ±5, como en GeoGebra, o la potencia de diez que abarque el valor. */
export function defaultSlider(value: number): Slider {
  const size = Math.abs(value);
  const max = size <= 5 ? 5 : 10 ** Math.ceil(Math.log10(size) - 1e-12);
  return { min: -max, max, step: max / 50 };
}

/** Los límites de una variable, ampliados si se ha escrito un valor que queda fuera. */
export const sliderFor = (chosen: Slider | undefined, value: number): Slider =>
  chosen ? { ...chosen, min: Math.min(chosen.min, value), max: Math.max(chosen.max, value) } : defaultSlider(value);

/** Cambia un límite o el paso; null si no puede ser. */
export function withLimit(slider: Slider, part: keyof Slider, value: number): Slider | null {
  const next = { ...slider, [part]: value };
  const width = next.max - next.min;
  if (part !== 'step' && width > 0 && next.step > width) next.step = Number((width / 50).toPrecision(3));
  return isSlider(next) ? next : null;
}

/** El paso más cercano, contando desde el mínimo. Los dos límites siempre se alcanzan. */
export function snap(value: number, { min, max, step }: Slider): number {
  if (value >= max) return max;
  const near = min + Math.round((value - min) / step) * step;
  return Number(Math.min(max, Math.max(min, near)).toPrecision(12));
}

export interface Run {
  /** Sin redondear al paso: así avanza igual con cualquier paso y cualquier pantalla. */
  readonly value: number;
  readonly direction: 1 | -1;
}

/** Avanza y, al llegar a un límite, da la vuelta. */
export function advance({ value, direction }: Run, { min, max }: Slider, seconds: number): Run {
  // Tras una pausa larga del sistema no hace falta contar rebotes: basta con seguir.
  const moved = value + direction * (max - min) * Math.min(1, seconds / SWEEP_SECONDS);
  if (moved >= max) return { value: max, direction: -1 };
  if (moved <= min) return { value: min, direction: 1 };
  return { value: moved, direction };
}
