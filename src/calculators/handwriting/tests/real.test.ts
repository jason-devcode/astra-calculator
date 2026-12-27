import { describe, expect, it } from 'vitest';
import { latexOf } from '../latex';
import { createReader } from '../reader';
import { model } from './model';
import cases from './real.json';

const read = createReader(model);

// Fórmulas escritas de verdad en la app que se leyeron mal. Lo esperado lo dice quien las escribió.
describe('letra real', () => {
  it.each(cases)('$latex', ({ latex, strokes }) => expect(latexOf(read({ strokes, fixes: [] }).row)).toBe(latex));
});
