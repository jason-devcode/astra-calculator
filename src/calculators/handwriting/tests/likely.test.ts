import { expect, it } from 'vitest';
import { likelier } from '../likely';
import type { Token } from '../vision';

/** Cada símbolo, con otras lecturas y lo que se alejan de la primera. */
const token = (label: string, others: Record<string, number> = {}): Token => ({ label, options: [{ label, score: -0.5 }, ...Object.entries(others).map(([name, far]) => ({ label: name, score: -0.5 - far }))] });
const read = (...tokens: Token[]) => likelier(tokens).map(({ label }) => label).join(' ');

it('si duda, gana lo corriente, y en toda la fórmula', () => {
  expect(read(token('\\chi', { z: 2 }), token('+'), token('\\chi', { x: 0.6 }))).toBe('x + x');
  expect(read(token('\\tau', { x: 1 }), token('I', { '1': 1.2 }))).toBe('x 1');
});
it('si está seguro, no se toca', () => {
  expect(read(token('\\chi', { x: 2.6 }), token('I', { '1': 4.8 }), token('\\tau'))).toBe('\\chi I \\tau');
  expect(read(token('x'), token('+'), token('I', { '1': 4.2 }))).toBe('x + 1'); // la de imprenta, con serifas
  expect(read(token('y', { x: 0.1 }))).toBe('y'); // solo lo que se confunde con la letra de imprenta
});
it('detrás de unos decimales no hay una letra', () => {
  const digits = (text: string) => read(...[...text].map((label) => token(label)));
  expect([digits('0.96I'), digits('2I'), digits('A.I'), digits('0.9+I'), digits('I.5y'), digits('I,5')]).toEqual(['0 . 9 6 1', '2 I', 'A . I', '0 . 9 + I', '1 . 5 y', 'I , 5']);
});
