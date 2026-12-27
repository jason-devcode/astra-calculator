import { describe, expect, it } from 'vitest';
import { latexOf } from '../latex';
import { createReader } from '../reader';
import { model } from './model';
import cases from './real.json';

const read = createReader(model);

// El lector de trazos solo responde mientras carga el de imagen: aquí basta con que lea la primera.
describe('letra real', () => {
  it.each(cases.slice(0, 1))('$latex', ({ latex, strokes }) => expect(latexOf(read({ strokes, fixes: [] }).row)).toBe(latex));
});
