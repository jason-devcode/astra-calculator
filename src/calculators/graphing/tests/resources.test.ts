import { expect, it } from 'vitest';
import { compile } from '../formula';
import { sample } from '../plot';
import { initialWindow, pan } from '../window';

const SLACK = process.env['CI'] ? 3 : 1; // las máquinas de GitHub son compartidas y más lentas
const size = { width: 1600, height: 900 };
const formulas = ['sin(x)', 'x^2-3x+1', 'tan(x)', '1/x', 'exp(-x^2)cos(5x)', 'floor(x)'].map((text) => compile(text).formula);

it('rendimiento: mover seis curvas a pantalla completa cabe de sobra en un fotograma', () => {
  const frame = (i: number) => formulas.forEach((f) => sample(f, pan(initialWindow, i * 3, i), size));
  for (let i = 0; i < 40; i++) frame(i); // calienta el JIT
  const times = Array.from({ length: 60 }, (_, i) => {
    const t = performance.now();
    frame(i);
    return performance.now() - t;
  });
  expect(times.sort((a, b) => a - b)[30]).toBeLessThan(8 * SLACK);
});

it('memoria: recorrer la gráfica no retiene las curvas anteriores', () => {
  const heap = () => {
    globalThis.gc!();
    const { heapUsed, arrayBuffers } = process.memoryUsage();
    return heapUsed + arrayBuffers;
  };
  const wander = (steps: number) => {
    for (let i = 0; i < steps; i++) formulas.forEach((f) => sample(f, pan(initialWindow, i, i), size));
  };
  wander(30);
  const before = heap();
  wander(300);
  expect(heap() - before).toBeLessThan(1_000_000);
});
