import { readFileSync } from 'node:fs';
import { InferenceSession, Tensor, env } from 'onnxruntime-web/wasm';
import { beforeAll, describe, expect, it } from 'vitest';
import { lookCloser } from '../closer';
import { frameOf } from '../ink';
import vocabulary from '../model/vocabulary.json';
import { strokesOf } from '../photo';
import { HEIGHT, pictureOf } from '../picture';
import { createReader } from '../reader';
import { fromImage } from '../reading';
import { choicesFor } from '../view-model';
import { look, type Parts, type Token } from '../vision';
import { textOf } from '../symbols';
import { model } from './model';
import { shot, type Mark } from './paper';
import cases from './real.json';

let parts: Parts;
beforeAll(async () => {
  env.wasm.numThreads = 1;
  const open = (name: string): Promise<InferenceSession> => InferenceSession.create(new Uint8Array(readFileSync(new URL(`../model/${name}.onnx`, import.meta.url))), { executionProviders: ['wasm'] });
  parts = { encoder: await open('encoder'), decoder: await open('decoder'), vocabulary, Tensor };
}, 30_000);
const read = async (strokes: readonly (readonly number[])[]): Promise<Token[]> => (await look(parts, pictureOf(strokes), () => true))!;

describe('la imagen que ve el modelo', () => {
  it('va centrada, sin deformar y con el ancho justo', () => {
    const { width, pixels } = pictureOf([[0, 0, 100, 0], [0, 100, 100, 100]]);
    expect(width).toBe(128);
    const lit = (x: number, y: number): boolean => pixels[y * width + x]! > 0.5;
    // Un cuadrado de 100 ocupa 112 de alto, con 8 de margen a cada lado.
    expect([lit(64, 8), lit(64, 120), lit(64, 64), lit(4, 8)]).toEqual([true, true, false, false]);
  });
  it('una fórmula larga no pasa de 512, y un punto no rompe nada', () => {
    expect(pictureOf([[0, 0, 5000, 10]]).width).toBe(512);
    expect(pictureOf([[5, 5]]).pixels).toHaveLength(pictureOf([[5, 5]]).width * HEIGHT);
  });
});

it('si se queda repitiendo lo mismo, para enseguida en vez de llegar al límite', async () => {
  // Un modelo de mentira que escribe siempre el mismo símbolo, y nunca el de acabar.
  let steps = 0;
  const vocabulary = ['a', 'b', 'c', 'd', 'x', 'y'], tensor = (): unknown => ({ dims: [1, 1, 0, 1], data: new Float32Array() });
  const stuck = {
    encoder: { outputNames: ['mem_k0'], run: async () => ({ mem_k0: tensor() }) },
    decoder: { run: async () => { steps++; return { logits: { data: Float32Array.from([0, 0, 0, 0, 9, 1]) }, new_k0: tensor() }; } },
    vocabulary, Tensor: class { constructor(readonly type: string, readonly data: unknown, readonly dims: readonly number[]) {} },
  } as unknown as Parts;
  expect((await look(stuck, pictureOf([[0, 0, 9, 9]]), () => true))!.map(({ label }) => label)).toEqual(['x']);
  expect(steps).toBeLessThan(30);
});

// Fórmulas escritas de verdad en la app. Lo esperado lo dice quien las escribió.
describe('letra real', () => {
  it.each(cases)('$latex: la estructura sale exacta y cada símbolo, a un toque como mucho', async ({ latex, strokes }) => {
    const expected = latex.match(/\\[a-zA-Z]+|\\.|\S/g)!;
    const tokens = await read(strokes);
    const reading = fromImage(tokens, undefined);
    expect(tokens).toHaveLength(expected.length);
    tokens.forEach(({ label }, i) => {
      if (label !== expected[i]) expect(choicesFor(reading.options(i)).map(({ text }) => text)).toContain(textOf(expected[i]!));
    });
  }, 20_000);

  it.each(cases.slice(1))('$latex: mirando de cerca el numerador, sale entera', async ({ latex, strokes }) => {
    const { row } = createReader(model)({ strokes, fixes: [] });
    const tokens = await lookCloser(await read(strokes), strokes, row, read);
    expect(fromImage(tokens!, undefined).latex).toBe(latex);
  }, 20_000);

  it('fotografiada en papel cuadriculado y con sombra se lee igual que en la hoja', async () => {
    const { strokes } = cases[0]!;
    const { left, top, right } = frameOf(strokes), scale = 700 / (right - left);
    const at = (value: number, i: number): number => (i % 2 ? (value - top) * scale + 150 : (value - left) * scale + 250);
    const marks = strokes.flatMap((stroke) => Array.from({ length: stroke.length / 2 - 1 }, (_, i) => stroke.slice(i * 2, i * 2 + 4).map(at) as unknown as Mark));
    const photo = shot({ marks, width: 1200, height: 900, grid: 60, light: (x, y) => 1 - 0.4 * x - (y > 0.6 ? 0.2 : 0) });
    expect((await read(strokesOf(photo))).map(({ label }) => label)).toEqual((await read(strokes)).map(({ label }) => label));
  }, 20_000);

  it('si ya hay algo más nuevo que leer, lo deja', async () => {
    expect(await look(parts, pictureOf(cases[0]!.strokes), () => false)).toBeNull();
  });
});
