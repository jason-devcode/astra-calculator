import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { boundsOf, groupsOf } from '../group';
import type { Stroke } from '../ink';
import { magnet } from '../magnet';
import { linesOf, plainPaper, readPaper, type Paper } from '../paper';
import { FARTHEST, fitted, NEAREST, panned, plainView, readView, seen, toPaper, zoomed, type View } from '../view';
import { placeOf } from '../typeset';
import cases from './real.json';

const views = fc.record({ x: fc.double({ min: -5000, max: 5000, noNaN: true }), y: fc.double({ min: -5000, max: 5000, noNaN: true }), zoom: fc.double({ min: FARTHEST, max: NEAREST, noNaN: true }) });

const shift = (strokes: readonly Stroke[], dx: number, dy: number): Stroke[] => strokes.map((stroke) => stroke.map((value, i) => value + (i % 2 ? dy : dx)));

describe('la vista del papel', () => {
  it('al ampliar, lo que hay bajo el dedo no se mueve', () => fc.assert(fc.property(views, fc.double({ min: 0.2, max: 5, noNaN: true }), fc.integer({ min: 0, max: 900 }), fc.integer({ min: 0, max: 900 }), (view, factor, x, y) => {
    const before = toPaper(view, [x, y]), after = toPaper(zoomed(view, factor, x, y), [x, y]);
    expect(Math.hypot(before[0]! - after[0]!, before[1]! - after[1]!)).toBeLessThan(1e-6);
  })));
  it('nunca pasa del 10 % ni del 3000 %', () => expect([zoomed(plainView, 1e9, 0, 0).zoom, zoomed(plainView, 1e-9, 0, 0).zoom]).toEqual([30, 0.1]));
  it('arrastrar mueve el papel con el dedo, sea cual sea la ampliación', () => {
    const view: View = { x: 10, y: 20, zoom: 4 };
    expect(toPaper(panned(view, 80, -40), [180, 60])).toEqual(toPaper(view, [100, 100]));
  });
  it('verlo todo lo deja dentro y centrado', () => {
    const view = fitted({ left: -500, top: 0, right: 2500, bottom: 500 }, 400, 700), { left, right, top, bottom } = seen(view, 400, 700);
    expect(left).toBeLessThan(-500);
    expect(right).toBeGreaterThan(2500);
    expect([(left + right) / 2, (top + bottom) / 2]).toEqual([1000, 250]);
  });
  it('lo dañado se cambia por la vista de siempre', () => expect([readView(null), readView({ x: 1, y: 2, zoom: 900 })]).toEqual([plainView, { x: 1, y: 2, zoom: 30 }]));
});

describe('las líneas del papel', () => {
  it('van cada una en su sitio al mover y ampliar', () => {
    // Con zoom 2 y corrido 10, la línea de 40 se ve en 60.
    expect(linesOf({ kind: 'lines', gap: 40 }, { x: 0, y: 10, zoom: 2 }, 100, 200).map(([, y]) => y)).toEqual([60.5, 140.5]);
    expect(linesOf({ kind: 'squares', gap: 50 }, plainView, 120, 60)).toHaveLength(2 + 3);
  });
  it('de lejos no se amontonan', () => expect(linesOf({ kind: 'squares', gap: 20 }, { x: 0, y: 0, zoom: 0.1 }, 400, 400).length).toBeLessThan(100));
});

describe('qué trazos forman una expresión', () => {
  it.each(cases)('$latex es una sola', ({ strokes }) => expect(groupsOf(strokes)).toHaveLength(1));
  it('dos separadas son dos, una al lado o debajo de otra, escritas en cualquier orden', () => {
    const one = cases[0]!.strokes, two = cases[1]!.strokes, size = boundsOf(one, one.map((_, i) => i));
    for (const [dx, dy] of [[0, size.bottom + 150], [size.right + 300, 0]] as const) {
      const other = shift(two, dx, dy), mixed = [...one.slice(0, 3), ...other, ...one.slice(3)];
      const groups = groupsOf(mixed).map((group) => group.length).sort((a, b) => a - b);
      expect(groups).toEqual([one.length, two.length].sort((a, b) => a - b));
    }
  });
  it('no depende de lo grande que se escriba', () => {
    const strokes = [...cases[0]!.strokes, ...shift(cases[1]!.strokes, 0, 600)], count = groupsOf(strokes).length;
    for (const scale of [0.05, 0.5, 8]) expect(groupsOf(strokes.map((stroke) => stroke.map((value) => value * scale)))).toHaveLength(count);
  });
  it('lo que forma el usuario manda: junta lo lejano y separa lo pegado, y lo nuevo se une a lo de al lado', () => {
    const mark = (x: number): Stroke => [x, 0, x + 5, 30];
    expect(groupsOf([mark(0), mark(20), mark(40)], [[0, 1], [2]])).toEqual([[0, 1], [2]]);
    expect(groupsOf([mark(0), mark(900)], [[0, 1]])).toEqual([[0, 1]]);
    expect(groupsOf([mark(0), mark(900), mark(920)], [[0], [1]])).toEqual([[0], [1, 2]]);
    expect(groupsOf([mark(0), mark(20)], [[0]], () => true)).toEqual([[0], [1]]); // cerrada
  });
  it('una hoja vacía no tiene ninguna', () => expect(groupsOf([])).toEqual([]));
});

describe('el imán del papel', () => {
  const lined: Paper = { kind: 'lines', gap: 50, notebook: false, magnet: true };
  const letter = (x: number, bottom: number, tall = 30): Stroke => [x, bottom - tall, x + 15, bottom];
  it('apoya el renglón en la línea más cercana, y ya apoyado no lo mueve', () => {
    const word = [letter(0, 112), letter(30, 111), letter(60, 113), letter(80, 95, 16)]; // el último es un exponente
    expect(magnet(word, lined)).toBeCloseTo(-12, 0);
    expect(magnet(shift(word, 0, magnet(word, lined)), lined)).toBe(0);
  });
  it('en una fracción, la que se apoya es la raya', () => {
    expect(magnet([letter(20, 80), [0, 93, 90, 93], letter(20, 130)], lined)).toBe(7);
  });
  it('en papel liso, o con solo un punto, no hay nada que mover', () => {
    expect([magnet([letter(0, 112)], { ...lined, kind: 'blank' }), magnet([[5, 5]], lined), magnet([], lined)]).toEqual([0, 0, 0]);
  });
  it('el papel guardado vuelve igual, y lo dañado se cambia por lo de siempre', () => {
    const mine: Paper = { kind: 'squares', gap: 64, notebook: true, magnet: false };
    expect([readPaper(JSON.parse(JSON.stringify(mine))), readPaper({ kind: 'x', gap: 9999 })]).toEqual([mine, plainPaper]);
  });
});

describe('la fórmula en limpio', () => {
  const ink = { left: 100, top: 200, right: 400, bottom: 300 };
  it('va centrada donde se escribió, del tamaño de su letra', () => {
    expect(placeOf({ width: 2, height: 1 }, ink, 40)).toEqual({ size: 42, x: 208, y: 229 });
  });
  it('si no cabe a lo ancho, se encoge en vez de tapar a la de al lado', () => {
    const { size, x } = placeOf({ width: 20, height: 1 }, ink, 40);
    expect([size, x]).toEqual([15, 100]);
  });
});
