import { describe, expect, it } from 'vitest';
import { choiceOf } from '../chooser';
import type { Stroke } from '../ink';
import { spansOf } from '../spans';

/** Una letra de 20 × 30 en esa posición; `tilt` inclina la línea entera. */
const letter = (x: number, tilt = 0): Stroke => [x, x * tilt, x + 20, x * tilt + 30];

describe('una línea larga se lee por tramos', () => {
  it('una corta va entera, con sus trazos tal cual', () => {
    const line = [letter(0), letter(40), letter(80)];
    expect(spansOf(line)).toEqual([line]);
  });
  it('se corta por el hueco mayor, sin perder ni repetir trazos', () => {
    const line = [...Array.from({ length: 6 }, (_, i) => letter(i * 25)), ...Array.from({ length: 6 }, (_, i) => letter(200 + i * 25))];
    expect(spansOf(line).map((span) => span.map((stroke) => stroke[0]))).toEqual([[0, 25, 50, 75, 100, 125], [200, 225, 250, 275, 300, 325]]);
  });
  it('torcida, se endereza antes de cortarla', () => {
    const spans = spansOf(Array.from({ length: 30 }, (_, i) => letter(i * 25, 0.08)));
    expect(spans.flat()).toHaveLength(30);
    const tops = spans.flat().map((stroke) => stroke[1]!);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
  });
  it('lo que va encima y debajo de una raya no se separa', () => {
    const fraction: Stroke[] = [[300, 15, 420, 15], letter(310), letter(390)];
    const spans = spansOf([...Array.from({ length: 11 }, (_, i) => letter(i * 25)), ...fraction]);
    expect(spans.find((span) => span.some((stroke) => stroke[0] === 300))).toHaveLength(3 + (spans.length === 1 ? 11 : 0));
  });
});

describe('rodear en la foto', () => {
  it('un lazo deja fuera lo que está en su caja pero no dentro', () => {
    // Un triángulo rectángulo: la esquina de abajo a la derecha queda fuera. La foto se ve a la mitad y corrida 10 y 20.
    const choice = choiceOf([10, 20, 110, 20, 10, 120], 0.5, 10, 20)!;
    expect(Object.values(choice.frame)).toEqual([0, 0, 200, 200]);
    expect([choice.has([20, 20, 40, 40]), choice.has([150, 150, 170, 170])]).toEqual([true, false]);
  });
  it('una diagonal vale por su caja', () => expect(choiceOf([0, 0, 100, 60], 1, 0, 0)!.has([90, 5, 95, 10])).toBe(true));
  it('un toque sin querer no elige nada', () => expect(choiceOf([5, 5, 9, 8], 1, 0, 0)).toBeNull());
});
