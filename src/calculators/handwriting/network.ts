/** Redes pequeñas, sin dependencias: son pocas operaciones y caben en una página. */
import { SIDE } from './raster';

type Layer = {
  readonly type: 'conv' | 'dense';
  readonly inputs: number;
  readonly outputs: number;
  /** Paso de la convolución: 2 reduce la imagen a la mitad. */
  readonly stride: number;
  readonly weights: Float32Array;
  readonly bias: Float32Array;
};
export type Network = readonly Layer[];
export interface Model {
  readonly labels: readonly string[];
  /** De un dibujo a la etiqueta. */
  readonly symbols: Network;
  /** De dos cajas a si la segunda va en línea, arriba o abajo. */
  readonly relation: Network;
  /** Cuánto más probable es una etiqueta detrás de otra que en general, en logaritmo. Sin anterior, al empezar. */
  pair(before: string | undefined, after: string): number;
}

type Shape = Pick<Layer, 'type' | 'inputs' | 'outputs' | 'stride'>;
interface Header { readonly labels: readonly string[]; readonly symbols: readonly Shape[]; readonly relation: readonly Shape[]; readonly pairStep: number }

/**
 * Lee el archivo del modelo: longitud de la cabecera (uint32), cabecera JSON, las capas de las dos redes
 * (una escala y un sesgo por salida, en float32, y los pesos en 8 bits) y la tabla de parejas, en 8 bits.
 */
export function readModel(file: ArrayBuffer): Model {
  const length = new DataView(file).getUint32(0, true);
  const { labels, symbols, relation, pairStep } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as Header;
  let at = 4 + length;
  const floats = (count: number): Float32Array => {
    const values = new Float32Array(file.slice(at, at + count * 4));
    at += count * 4;
    return values;
  };
  const network = (shapes: readonly Shape[]): Network => shapes.map((shape) => {
    const scale = floats(shape.outputs), bias = floats(shape.outputs);
    const each = shape.inputs * (shape.type === 'conv' ? 9 : 1);
    const weights = Float32Array.from(new Int8Array(file, at, each * shape.outputs), (value, i) => value * scale[Math.floor(i / each)]!);
    at += weights.length;
    return { ...shape, bias, weights };
  });
  const parts = { labels, symbols: network(symbols), relation: network(relation) };
  const pairs = new Int8Array(file, at, (labels.length + 1) * labels.length);
  const place = new Map(labels.map((label, i) => [label, i]));
  return { ...parts, pair: (before, after) => pairs[(place.get(before ?? '') ?? labels.length) * labels.length + place.get(after)!]! * pairStep };
}

/** Convolución de 3×3 con un borde de ceros, seguida de ReLU. */
function convolve(input: Float32Array, side: number, { inputs, outputs, stride, weights, bias }: Layer): Float32Array {
  const size = Math.ceil(side / stride), wide = side + 2;
  const padded = new Float32Array(inputs * wide * wide);
  for (let c = 0; c < inputs; c++) {
    for (let y = 0; y < side; y++) padded.set(input.subarray((c * side + y) * side, (c * side + y + 1) * side), (c * wide + y + 1) * wide + 1);
  }
  const output = new Float32Array(outputs * size * size);
  for (let o = 0; o < outputs; o++) {
    const map = output.subarray(o * size * size, (o + 1) * size * size).fill(bias[o]!);
    for (let c = 0; c < inputs; c++) {
      const w = (o * inputs + c) * 9;
      const a = weights[w]!, b = weights[w + 1]!, d = weights[w + 2]!, e = weights[w + 3]!, f = weights[w + 4]!, g = weights[w + 5]!, h = weights[w + 6]!, i = weights[w + 7]!, j = weights[w + 8]!;
      for (let y = 0, k = 0; y < size; y++) {
        let p = (c * wide + y * stride) * wide, q = p + wide, r = q + wide;
        for (let x = 0; x < size; x++, k++, p += stride, q += stride, r += stride) {
          map[k] = map[k]! + a * padded[p]! + b * padded[p + 1]! + d * padded[p + 2]! + e * padded[q]! + f * padded[q + 1]! + g * padded[q + 2]! + h * padded[r]! + i * padded[r + 1]! + j * padded[r + 2]!;
        }
      }
    }
    for (let k = 0; k < map.length; k++) if (map[k]! < 0) map[k] = 0;
  }
  return output;
}

function multiply(input: Float32Array, { inputs, outputs, weights, bias }: Layer): Float32Array {
  return Float32Array.from({ length: outputs }, (_, o) => {
    let sum = bias[o]!;
    for (let i = 0; i < inputs; i++) sum += weights[o * inputs + i]! * input[i]!;
    return sum;
  });
}

/** Logaritmo de la probabilidad de cada salida. */
export function run(layers: Network, input: Float32Array): Float32Array {
  let values = input, side = SIDE;
  layers.forEach((layer, i) => {
    if (layer.type === 'conv') {
      values = convolve(values, side, layer);
      side = Math.ceil(side / layer.stride);
    } else {
      values = multiply(values, layer);
      if (i < layers.length - 1) values = values.map((value) => Math.max(value, 0));
    }
  });
  const top = Math.max(...values);
  const total = Math.log(values.reduce((sum, value) => sum + Math.exp(value - top), 0)) + top;
  return values.map((value) => value - total);
}
