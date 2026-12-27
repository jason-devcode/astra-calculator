/** Ejecuta el modelo de imagen fuera del hilo de la página: mientras piensa, se puede seguir escribiendo. */
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import engineUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import decoderUrl from './model/decoder.onnx?url';
import encoderUrl from './model/encoder.onnx?url';
import vocabulary from './model/vocabulary.json';
import type { Stroke } from './ink';
import { strokesOf, type Gray } from './photo';
import type { Picture } from './picture';
import { look, type Parts, type Token } from './vision';

export type Question = { readonly id: number; readonly picture: Picture } | { readonly id: number; readonly photo: Gray } | { readonly id: number; readonly cancel: true };
/** Sin `id`: el modelo está listo, o no se pudo cargar. */
export type Answer = { readonly ready: boolean } | { readonly id: number; readonly tokens: readonly Token[] | null } | { readonly id: number; readonly strokes: readonly Stroke[] };

const answer = (message: Answer): void => postMessage(message);
let newest = 0;

env.wasm.wasmPaths = { wasm: engineUrl };
env.wasm.numThreads = 1; // con más haría falta aislar la página con cabeceras que la app instalada no manda

const open = (url: string): Promise<InferenceSession> => InferenceSession.create(url, { executionProviders: ['wasm'] });
const parts: Promise<Parts> = open(encoderUrl).then(async (encoder) => ({ encoder, decoder: await open(decoderUrl), vocabulary, Tensor }));
parts.then(() => answer({ ready: true }), () => answer({ ready: false }));

/** Deja llegar los mensajes pendientes, para saber si lo que se lee ya es viejo. */
const breathe = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve); });

let busy: Promise<unknown> = Promise.resolve();
onmessage = ({ data }: MessageEvent<Question>) => {
  const { id } = data;
  if ('photo' in data) return answer({ id, strokes: strokesOf(data.photo) });
  newest = id;
  if ('cancel' in data) return;
  const { picture } = data;
  busy = busy.then(async () => {
    await breathe();
    const tokens = id === newest ? await look(await parts, picture, () => id === newest) : null;
    answer({ id, tokens });
  }).catch(() => answer({ id, tokens: null }));
};
