import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { codecs } from '../codecs';
import { initialState, reduce } from '../engine';
import { advance, defaultSlider, isSlider, snap, SWEEP_SECONDS, withLimit, type Slider } from '../slider';

describe('límites y paso', () => {
  it('sin elegirlos, abarcan el valor: ±5, como en GeoGebra, o la potencia de diez siguiente', () => {
    expect([0, -5, 7, 100, 101].map((value) => defaultSlider(value).max)).toEqual([5, 5, 10, 100, 1000]);
    expect(defaultSlider(1)).toEqual({ min: -5, max: 5, step: 0.1 });
  });
  it('se cambian uno a uno; si el paso ya no cabe, se ajusta', () => {
    const slider = withLimit(defaultSlider(1), 'min', 0)!;
    expect(slider).toEqual({ min: 0, max: 5, step: 0.1 });
    expect(withLimit(slider, 'step', 0.5)).toEqual({ min: 0, max: 5, step: 0.5 });
    const narrow = withLimit(slider, 'max', 0.05)!;
    expect(isSlider(narrow)).toBe(true);
    expect(narrow.step).toBeLessThan(0.05);
  });
  it.each([['min', 5], ['min', 9], ['max', -5], ['step', 0], ['step', -1], ['step', 11], ['max', NaN], ['max', Infinity]] as const)('no acepta %s = %s', (part, value) => {
    expect(withLimit(defaultSlider(1), part, value)).toBeNull();
  });
  it('el valor cae en un paso contado desde el mínimo, sin restos binarios', () => {
    expect(snap(0.34, { min: 0, max: 1, step: 0.1 })).toBe(0.3);
    expect(snap(2.2, { min: 1, max: 9, step: 3 })).toBe(1);
    expect(snap(99, { min: 0, max: 10, step: 3 })).toBe(10); // el límite siempre se alcanza
    expect(snap(-99, { min: 0, max: 10, step: 3 })).toBe(0);
  });
});

describe('animación', () => {
  const slider: Slider = { min: 0, max: 10, step: 1 };
  /** Límites tocados, en orden, en ese tiempo. */
  const bounces = (seconds: number, frame: number): number[] => {
    let run = { value: 5, direction: 1 as 1 | -1 };
    const seen: number[] = [];
    for (let t = 0; t < seconds; t += frame) {
      const next = advance(run, slider, frame);
      if (next.direction !== run.direction) seen.push(next.direction < 0 ? 10 : 0);
      run = next;
    }
    return seen;
  };
  it('va a un límite, vuelve hacia el otro y así sin parar', () => {
    expect(bounces(SWEEP_SECONDS * 3.9, 1 / 60)).toEqual([10, 0, 10, 0]);
  });
  it('tarda lo mismo en una pantalla de 60 que en una de 144 imágenes por segundo', () => {
    expect(bounces(SWEEP_SECONDS * 3.9, 1 / 144)).toEqual(bounces(SWEEP_SECONDS * 3.9, 1 / 60));
  });
  it('nunca se sale, por mucho que tarde un fotograma', () => fc.assert(fc.property(
    fc.double({ min: -5, max: 5, noNaN: true }), fc.constantFrom<(1 | -1)[]>(1, -1), fc.double({ min: 0, max: 1000, noNaN: true }),
    (value, direction, seconds) => {
      const next = advance({ value, direction }, { min: -5, max: 5, step: 0.1 }, seconds);
      expect(next.value).toBeGreaterThanOrEqual(-5);
      expect(next.value).toBeLessThanOrEqual(5);
    },
  )));
  it('si empieza fuera de los límites, entra', () => expect(advance({ value: 50, direction: 1 }, slider, 0.01).value).toBeLessThanOrEqual(10));
});

describe('en la fila', () => {
  const slider: Slider = { min: 0, max: 2, step: 0.5 };
  const start = reduce(reduce(initialState, { type: 'edit', index: 0, text: 'a = 1' }), { type: 'slider', index: 0, slider });
  it('mover el valor conserva los límites', () => {
    expect(reduce(start, { type: 'edit', index: 0, text: 'a = 1.5' }).slots[0]).toEqual({ text: 'a = 1.5', visible: true, slider });
  });
  it('se guardan; si están dañados se pierden ellos, no la fila', () => {
    const through = (raw: unknown) => codecs.slots!.decode(JSON.parse(JSON.stringify(raw)));
    expect(through(start.slots)).toEqual(start.slots);
    expect(through([{ ...start.slots[0], slider: { min: 3, max: 1, step: 0 } }, ...start.slots.slice(1)])![0]).toEqual({ text: 'a = 1', visible: true });
  });
});
