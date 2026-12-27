import type { Dispose } from '@/core/contracts';
import type { Stroke } from './ink';
import { pictureOf } from './picture';
import type { Token } from './vision';
import type { Answer, Question } from './vision.worker';

export interface Watcher {
  /** Falso mientras carga, o si no se pudo cargar. */
  readonly ready: boolean;
  /** Lo que se lee, o null si entretanto se pidió otra cosa o falló. */
  read(strokes: readonly Stroke[]): Promise<readonly Token[] | null>;
  dispose: Dispose;
}

/** Habla con el modelo de imagen, que vive en su worker. `onReady` avisa cuando ya se puede usar. */
export function createWatcher(onReady: () => void): Watcher {
  const worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, (tokens: readonly Token[] | null) => void>();
  let ready = false, count = 0;
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    if ('ready' in data) {
      ready = data.ready;
      if (ready) onReady();
      return;
    }
    waiting.get(data.id)?.(data.tokens);
    waiting.delete(data.id);
  };
  return {
    get ready() { return ready; },
    read(strokes) {
      const question: Question = { id: ++count, picture: pictureOf(strokes) };
      worker.postMessage(question, [question.picture.pixels.buffer]);
      return new Promise((resolve) => { waiting.set(question.id, resolve); });
    },
    dispose() {
      worker.terminate();
      for (const resolve of waiting.values()) resolve(null);
      waiting.clear();
    },
  };
}
