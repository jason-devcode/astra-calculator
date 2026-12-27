import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import type { Stroke } from '../ink';
import { createMemory, printOf } from '../memory';
import type { Token } from '../vision';

const seven: Stroke[] = [[60.123, 40, 90, 40, 72, 88]], tokens: Token[] = [{ label: '7', options: [{ label: '7', score: 0.98 }, { label: '1', score: 0.01 }] }];
const again = (memory: ReturnType<typeof createMemory>) => createMemory(JSON.parse(JSON.stringify(memory.plain)));

it('lo leído vuelve al abrir, y deja de valer si cambia un trazo', () => {
  const memory = createMemory(null);
  expect(memory.keep([[seven, tokens]])).toBe(true);
  expect(memory.keep([[seven, tokens]])).toBe(false); // nada nuevo que guardar
  const back = again(memory);
  expect(back.recall(seven)).toEqual(tokens);
  expect(back.recall([[60.12, 40, 90, 40, 72, 88]])).toEqual(tokens); // con centésimas, como se guardan los trazos
  expect(back.recall([[60.15, 40, 90, 40, 72, 88]])).toBeUndefined();
  expect(back.recall([...seven, [0, 0, 5, 5]])).toBeUndefined();
});
it('la huella no depende del orden de los trazos, y sí de cada punto', () => fc.assert(fc.property(
  fc.array(fc.array(fc.integer({ min: -5000, max: 5000 }), { minLength: 4, maxLength: 12 }), { minLength: 1, maxLength: 6 }), fc.nat(), (strokes, at) => {
    expect(printOf([...strokes].reverse())).toBe(printOf(strokes));
    const moved = strokes.map((stroke, i) => (i === at % strokes.length ? stroke.map((value, k) => (k === at % stroke.length ? value + 1 : value)) : stroke));
    expect(printOf(moved)).not.toBe(printOf(strokes));
  },
)));
it('lo de otro lector o dañado se ignora sin fallar', () => {
  const plain = again(createMemory(null)).plain as object, print = printOf(seven);
  for (const raw of [undefined, 5, 'x', { ...plain, reader: 0, read: { [print]: [['7']] } }, { ...plain, read: { [print]: 'x' } }, { ...plain, read: { [print]: [['7', '7']] } }, { ...plain, read: { [print]: [] } }]) expect(createMemory(raw).recall(seven)).toBeUndefined();
  expect(createMemory({ ...plain, read: { [print]: [['7']] } }).recall(seven)).toEqual([{ label: '7', options: [] }]);
});
