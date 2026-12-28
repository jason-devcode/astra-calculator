/** El modelo de imagen: mira la fórmula entera y escribe su LaTeX trozo a trozo. No sabe si corre en un worker o en un test. */
import type { InferenceSession, Tensor, TensorConstructor } from 'onnxruntime-web';
import type { Option } from './layout';
import { HEIGHT, type Picture } from './picture';

/** Un trozo del LaTeX y lo que más podría ser, de más a menos probable. */
export interface Token { readonly label: string; readonly options: readonly Option[] }

export interface Parts {
  readonly encoder: InferenceSession;
  readonly decoder: InferenceSession;
  /** Los cuatro primeros no son LaTeX: relleno, inicio, fin y desconocido. */
  readonly vocabulary: readonly string[];
  readonly Tensor: TensorConstructor;
}

const START = 1, END = 2, SPECIAL = 4;
/** Trozos de más: una fórmula así de larga no cabe legible en la imagen. */
const LIMIT = 200;
const KEPT = 6;

function best(logits: Float32Array, vocabulary: readonly string[]): { index: number; options: Option[] } {
  let top = -Infinity, index = 0;
  logits.forEach((value, i) => { if (value > top) { top = value; index = i; } });
  const total = Math.log(logits.reduce((sum, value) => sum + Math.exp(value - top), 0)) + top;
  const options = [...logits.keys()].filter((i) => i >= SPECIAL).sort((a, b) => logits[b]! - logits[a]!).slice(0, KEPT)
    .map((i) => ({ label: vocabulary[i]!, score: logits[i]! - total }));
  return { index, options };
}

/** Cuántos símbolos seguidos se miran para saber si se repite, y de cuántos en cuántos como mucho. */
const LOOP = 24, ROUND = 4;
/** Si se ha quedado repitiendo lo mismo: ante algo ilegible no sabe parar, y cada símbolo cuesta. */
function loops(tokens: readonly Token[]): boolean {
  if (tokens.length < LOOP) return false;
  const last = tokens.slice(-LOOP);
  for (let round = 1; round <= ROUND; round++) if (last.every(({ label }, i) => i < round || label === last[i - round]!.label)) return true;
  return false;
}

/** `current` deja de ser cierto si ya hay algo más nuevo que leer: entonces se abandona y devuelve null. */
export async function look({ encoder, decoder, vocabulary, Tensor }: Parts, { width, pixels }: Picture, current: () => boolean): Promise<Token[] | null> {
  const seen = await encoder.run({ image: new Tensor('float32', pixels, [1, 1, HEIGHT, width]) });
  const layers = encoder.outputNames.map((name) => name.replace('mem_', ''));
  const [, heads, , size] = seen[encoder.outputNames[0]!]!.dims as [number, number, number, number];
  let past: Record<string, Tensor> = Object.fromEntries(layers.map((name) => [`past_${name}`, new Tensor('float32', new Float32Array(0), [1, heads, 0, size])]));
  const tokens: Token[] = [];
  let last = START;
  while (tokens.length < LIMIT) {
    if (!current()) return null;
    const out = await decoder.run({
      ids: new Tensor('int64', [BigInt(last)], [1, 1]), pos: new Tensor('int64', [BigInt(tokens.length)], [1]), ...seen, ...past,
    });
    const { index, options } = best(out['logits']!.data as Float32Array, vocabulary);
    if (index === END) break;
    last = index;
    tokens.push({ label: index < SPECIAL ? options[0]!.label : vocabulary[index]!, options });
    if (loops(tokens)) return tokens.slice(0, -LOOP + 1);
    past = Object.fromEntries(layers.map((name) => [`past_${name}`, out[`new_${name}`]!]));
  }
  return tokens;
}
