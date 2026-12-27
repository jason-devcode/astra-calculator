import { expect, it } from 'vitest';
import { run } from '../network';
import { rasterize } from '../raster';
import { filtered } from '../filters';
import { strokesOf } from '../photo';
import { toneOf } from '../tone';
import { createReader } from '../reader';
import { outlineOf } from '../sketch';
import { tidy } from '../tidy';
import { file, model } from './model';
import { shot } from './paper';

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

it('dibujar y arreglar un trazo largo cabe de sobra en un fotograma', () => {
  const stroke = Array.from({ length: 800 }, (_, i) => [i / 2, 100 + 40 * Math.sin(i / 20)]).flat(), force = Array.from({ length: 800 }, () => 0.5);
  const times = Array.from({ length: 12 }, () => { const start = performance.now(); outlineOf(tidy(stroke, force).stroke, { size: 7 }, true); outlineOf(stroke, { size: 7, force }, false); return performance.now() - start; });
  expect(times.sort((a, b) => a - b)[6]).toBeLessThan(10 * slow);
});

it('limpiar una foto grande no se hace esperar', () => {
  const photo = shot({ marks: Array.from({ length: 30 }, (_, i) => [100 + i * 45, 300, 130 + i * 45, 700, 4]), width: 1600, height: 1200, grid: 50 });
  strokesOf(photo);
  const start = performance.now();
  expect(strokesOf(photo)).toHaveLength(30);
  expect(performance.now() - start).toBeLessThan(700 * slow);
});

it('quitar la cuadrícula de una foto grande tampoco', () => {
  const { width, height, light } = shot({ marks: Array.from({ length: 30 }, (_, i) => [100 + i * 45, 300, 130 + i * 45, 700, 4]), width: 1600, height: 1200, grid: 50 }), data = new Uint8ClampedArray(light.length * 4);
  light.forEach((value, at) => data.fill(value, at * 4, at * 4 + 3));
  const start = performance.now();
  expect(filtered({ width, height, data }, toneOf({ grid: 1 }), 1).light).toHaveLength(light.length);
  expect(performance.now() - start).toBeLessThan(2500 * slow);
});

it('el modelo pesa menos de 700 KB', () => expect(file.length).toBeLessThan(700 * 1024));
