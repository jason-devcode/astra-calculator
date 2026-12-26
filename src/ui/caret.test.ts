import { describe, expect, it } from 'vitest';
import { countAfter, splitAtCaret } from './caret';

describe('splitAtCaret', () => {
  it.each([
    ['123.456', 0, '.', ['123.456', '']],
    ['123.456', 3, '.', ['123.', '456']],
    ['123.456', 4, '.', ['12', '3.456']],
    ['1111 0000', 5, '.', ['111', '1 0000']],
    ['1.234,5', 2, '.', ['1.234', ',5']],
    ['12', 9, '.', ['', '12']],
  ] as const)('%s con %i cifras detrás', (text, after, thousands, expected) => expect(splitAtCaret(text, after, thousands)).toEqual(expected));
  it('es la inversa de contar', () => {
    for (const text of ['1.234.567', 'FF12 345A', '-1.234,5e+3']) {
      for (let after = 0; after <= text.length; after++) {
        const [before, rest] = splitAtCaret(text, after, '.');
        expect(before + rest).toBe(text);
        expect(countAfter(rest, '.')).toBe(Math.min(after, countAfter(text, '.')));
      }
    }
  });
});
