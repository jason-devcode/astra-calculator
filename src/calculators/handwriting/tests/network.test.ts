import { describe, expect, it } from 'vitest';
import { latexOf } from '../latex';
import { run } from '../network';
import { rasterize } from '../raster';
import { createReader } from '../reader';
import { model } from './model';
import expected from './pytorch.json';

const read = createReader(model);
const latex = (...strokes: number[][]): string => latexOf(read({ strokes, fixes: [] }).row);

const move = (stroke: readonly number[], dx: number, dy: number, scale = 1): number[] => stroke.map((value, i) => value * scale + (i % 2 ? dy : dx));
const made = (label: string): number[][] => expected.find((entry) => entry.made === label)!.strokes;

describe('la red da lo mismo que PyTorch, con la que se entrenó', () => {
  // `pytorch.json` lo escribe el entrenamiento: son trazos hechos a mano y las tres respuestas de PyTorch.
  it.each(expected)('$made', ({ strokes, top }) => {
    const scores = run(model.symbols, rasterize(strokes));
    for (const [label, score] of top as [string, number][]) expect(Math.abs(Math.exp(scores[model.labels.indexOf(label)]!) - Math.exp(score))).toBeLessThan(0.01);
  });
  it('las probabilidades suman uno', () => {
    const scores = run(model.symbols, rasterize(made('x')));
    expect(scores.reduce((sum, score) => sum + Math.exp(score), 0)).toBeCloseTo(1, 4);
  });
});

describe('de los trazos a la fórmula', () => {
  it.each(['+', '1', 'x', '0', '=', '7', '2'])('%s suelto', (label) => {
    const [first] = read({ strokes: made(label), fixes: [] }).glyphs;
    expect(first!.strokes).toHaveLength(made(label).length);
    expect(first!.options.slice(0, 3).map((option) => option.label.toLowerCase())).toContain(label);
  });
  it('una suma', () => expect(latex(...made('2').map((s) => move(s, 0, 0)), ...made('+').map((s) => move(s, 60, 5)), ...made('7').map((s) => move(s, 130, 0)))).toBe('2+7'));
  it('una fracción con la raya escrita al final', () =>
    expect(latex(...made('7').map((s) => move(s, 0, 0)), ...made('2').map((s) => move(s, 0, 90)), [-10, 76, 70, 77])).toBe('\\frac{7}{2}'));
  it('un exponente', () => expect(latex(...made('2').map((s) => move(s, 0, 0)), ...made('7').map((s) => move(s, 50, -12, 0.5)))).toBe('2^{7}'));
  it('una corrección manda sobre la red', () => {
    const page = { strokes: made('1'), fixes: [{ strokes: [0], label: 'l' }] };
    expect(latexOf(read(page).row)).toBe('l');
  });
});
