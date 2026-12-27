import { expect, it } from 'vitest';
import type { Box } from './math';
import { packBox, unpackBox } from './math-pack';

const text = (value: string): Box => ({ kind: 'text', text: value, from: -1, to: -1 });
const box = (kind: 'row' | 'fraction' | 'limits' | 'hole', ...parts: Box[]): Box => ({ kind, parts, from: -1, to: -1 });
const sum: Box = { kind: 'big', text: '∑', from: -1, to: -1 };

it('una fórmula vuelve igual y ocupa poco', () => {
  const formula = box('row', box('limits', sum, text('n'), box('hole')), box('fraction', text('1'), { kind: 'upright', text: 's', from: -1, to: -1 }));
  expect(unpackBox(JSON.parse(JSON.stringify(packBox(formula))))).toEqual(formula);
  expect(JSON.stringify(packBox(formula))).toBe('[0,[5,[-2,"∑"],"n",[15]],[1,"1",[-1,"s"]]]');
});
it.each([[null], [7], [[99, 'x']], [[1, 'x']], [[0, 'x', null]], [[-1, 5]], ['x'.repeat(41)]])('lo que no es una fórmula se descarta: %j', (raw) => expect(unpackBox(raw)).toBeUndefined());
