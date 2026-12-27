import { describe, expect, it, vi } from 'vitest';
import { lookCloser, rangesOf } from '../closer';
import type { Glyph } from '../layout';
import { createReader } from '../reader';
import type { Token } from '../vision';
import { model } from './model';
import cases from './real.json';

/** Trozos con lo que pueden ser: «n:0.4/x:0.6 +». El primero es lo leído. */
const tokens = (text: string): Token[] => text.split(' ').map((part) => {
  const options = part.split('/').map((option) => { const [, label, chance] = /^(.+?)(?::([\d.]+))?$/.exec(option)!; return { label: label!, score: Math.log(Number(chance ?? 0.99)) }; });
  return { label: options[0]!.label, options };
});
const labels = (list: readonly Token[] | null): string => list!.map(({ label }) => label).join(' ');

describe('dónde está cada parte de una fracción', () => {
  const parts = (text: string): string[] => { const list = text.split(' '); return rangesOf(list).map(([from, to]) => list.slice(from, to).join(' ')); };
  it.each([
    ['\\frac { a } { 2 b }', ['a', '2 b']],
    ['x + \\frac { x ^ { 2 } } { 2 }', ['x ^ { 2 }', '2']],
    ['\\frac { \\frac { 1 } { 2 } } { 3 }', ['\\frac { 1 } { 2 }', '1', '2', '3']],
    ['\\frac { 1 } { 2 } + \\frac { 3 } { 4 }', ['1', '2', '3', '4']],
    ['a + b', []],
  ])('%s', (text, expected) => expect(parts(text)).toEqual(expected));
  it('una fracción a medias no lo cuelga', () => expect(() => [parts('\\frac'), parts('\\frac {'), parts('\\frac { a'), parts('\\frac a b')]).not.toThrow());
});

describe('mirar de cerca', () => {
  // La hoja de verdad: Σ con n(n+1)/2, donde el numerador queda diminuto.
  const { strokes } = cases[2]!;
  const { row } = createReader(model)({ strokes, fixes: [] });
  const far = (inside: string): Token[] => tokens(`\\sum _ { k = 1 } ^ { n } k = \\frac { ${inside} } { 2 }`);
  const near = (text: string) => vi.fn(async () => tokens(text));

  it('corrige lo dudoso con lo que se ve ampliado', async () => {
    const read = near('n ( n:0.97/x:0.01 + 1:0.97/y:0.01 )');
    expect(labels(await lookCloser(far('n ( x:0.6/n:0.35 + y:0.5/1:0.4 )'), strokes, row, read))).toBe(labels(far('n ( n + 1 )')));
    expect(read).toHaveBeenCalledTimes(1); // el 2 de abajo, solo, no se amplía
  });
  it('aunque la lectura ampliada traiga algo de más', async () => {
    expect(labels(await lookCloser(far('n ( x:0.6/n:0.35 + 1 )'), strokes, row, near('n _ { v } ( n:0.97 + 1 )')))).toBe(labels(far('n ( n + 1 )')));
  });
  it('lo que se veía claro no se toca', async () => {
    expect(labels(await lookCloser(far('n ( x + y:0.5/1:0.4 )'), strokes, row, near('n ( n + 1 )')))).toBe(labels(far('n ( x + 1 )')));
  });
  it('sin dudas, no se vuelve a mirar', async () => {
    const read = near('x');
    await lookCloser(far('n ( n + 1 )'), strokes, row, read);
    expect(read).not.toHaveBeenCalled();
  });
  it('si no se sabe qué trazos son, se queda lo leído', async () => {
    const read = near('x'), glyph: Glyph = { options: [], frame: { left: 0, top: 0, right: 1, bottom: 1 } };
    const seen = far('n ( x:0.6/n:0.35 + 1 )');
    expect(await lookCloser(seen, strokes, [{ type: 'symbol', label: 'x', glyph }], read)).toEqual(seen);
    expect(read).not.toHaveBeenCalled();
  });
  it('si entretanto hay algo más nuevo, lo deja', async () => expect(await lookCloser(far('n ( x:0.6/n:0.35 + 1 )'), strokes, row, async () => null)).toBeNull());
});
