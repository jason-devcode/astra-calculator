import { expect, it } from 'vitest';
import { run } from '../network';
import { rasterize } from '../raster';
import { createReader } from '../reader';
import { file, model } from './model';

const slow = process.env['CI'] ? 3 : 1;
const plus = (x: number): number[][] => [[x, 30, x + 40, 31], [x + 20, 10, x + 19, 50]];

it('reconocer un grupo de trazos queda muy por debajo de lo que se nota', () => {
  const image = rasterize(plus(0));
  for (let i = 0; i < 5; i++) run(model.symbols, image);
  const start = performance.now();
  for (let i = 0; i < 20; i++) run(model.symbols, image);
  expect((performance.now() - start) / 20).toBeLessThan(25 * slow);
});

it('añadir un trazo no vuelve a mirar los anteriores', () => {
  let looked = 0;
  // Cuenta cada vez que la red de símbolos empieza a trabajar.
  const symbols = new Proxy(model.symbols, { get: (layers, key) => (key === 'forEach' && looked++, Reflect.get(layers, key)) });
  const read = createReader({ ...model, symbols });
  const strokes = Array.from({ length: 20 }, (_, i) => plus(i * 60)).flat();
  read({ strokes, fixes: [] });
  looked = 0;
  read({ strokes: [...strokes, ...plus(1300)], fixes: [] });
  expect(looked).toBeLessThanOrEqual(8);
});

it('el modelo pesa menos de 700 KB', () => expect(file.length).toBeLessThan(700 * 1024));
