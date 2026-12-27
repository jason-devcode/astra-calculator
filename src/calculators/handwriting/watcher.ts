import type { Dispose } from '@/core/contracts';
import type { Stroke } from './ink';
import type { Gray } from './photo';
import { pictureOf } from './picture';
import type { Token } from './vision';
import type { Answer, Question } from './vision.worker';

export interface Watcher {
  /** Falso mientras carga, o si no se pudo cargar. */
  readonly ready: boolean;
  readonly failed: boolean;
  /** Lo que se lee, o null si entretanto se pidió otra cosa o falló. */
  read(strokes: readonly Stroke[]): Promise<readonly Token[] | null>;
  /** Lo escrito en una foto. Se busca en el worker para no parar la página. */
  strokes(photo: Gray): Promise<readonly Stroke[] | null>;
  /** Deja lo que esté leyendo: ya no hace falta. */
  cancel(): void;
  dispose: Dispose;
}

/** Habla con el modelo de imagen, que vive en su worker. `onSettled` avisa cuando ya se puede usar, o cuando se sabe que no. */
export function createWatcher(onSettled: () => void): Watcher {
  const worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, (tokens: readonly Token[] | null) => void>(), looking = new Map<number, (strokes: readonly Stroke[] | null) => void>();
  let ready = false, failed = false, count = 0;
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    if ('ready' in data) {
      ready = data.ready;
      failed = !ready;
      onSettled();
      return;
    }
    if ('strokes' in data) {
      looking.get(data.id)?.(data.strokes);
      looking.delete(data.id);
      return;
    }
    waiting.get(data.id)?.(data.tokens);
    waiting.delete(data.id);
  };
  return {
    get ready() { return ready; },
    get failed() { return failed; },
    read(strokes) {
      const id = ++count, picture = pictureOf(strokes);
      worker.postMessage({ id, picture } satisfies Question, [picture.pixels.buffer]);
      return new Promise((resolve) => { waiting.set(id, resolve); });
    },
    strokes(photo) {
      const id = ++count;
      worker.postMessage({ id, photo } satisfies Question, [photo.light.buffer]);
      return new Promise((resolve) => { looking.set(id, resolve); });
    },
    cancel() { worker.postMessage({ id: ++count, cancel: true } satisfies Question); },
    dispose() {
      worker.terminate();
      for (const resolve of waiting.values()) resolve(null);
      for (const resolve of looking.values()) resolve(null);
      waiting.clear();
      looking.clear();
    },
  };
}
