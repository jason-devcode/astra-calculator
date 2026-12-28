import type { Dispose } from '@/core/contracts';
import type { Stroke } from './ink';
import { pictureOf } from './picture';
import type { Token } from './vision';
import type { Answer, Question } from './vision.worker';

export interface Watcher {
  /** Falso mientras carga, o si no se pudo cargar. */
  readonly ready: boolean;
  readonly failed: boolean;
  /** Cuántas cosas puede leer a la vez. */
  readonly lanes: number;
  /** Va cargando el segundo lector: con fotos hay líneas largas, que se leen por tramos. */
  prepare(): void;
  /** Lo que se lee, o null si entretanto se pidió otra cosa al mismo lector o falló. */
  read(strokes: readonly Stroke[], lane?: number): Promise<readonly Token[] | null>;
  /** Deja lo que esté leyendo: ya no hace falta. */
  cancel(): void;
  dispose: Dispose;
}

/** Con menos núcleos, un segundo lector le quitaría sitio al primero y a la pantalla. */
const CORES = 6;

/** Habla con el modelo de imagen, que vive en su worker. `onSettled` avisa cuando ya se puede usar, o cuando se sabe que no. */
export function createWatcher(onSettled: () => void): Watcher {
  let count = 0;
  /** Un lector en su worker. */
  function open(settled: (ready: boolean) => void): { ask(strokes: readonly Stroke[]): Promise<readonly Token[] | null>; cancel(): void; close(): void } {
    const worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' }), waiting = new Map<number, (tokens: readonly Token[] | null) => void>();
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ('ready' in data) return settled(data.ready);
      waiting.get(data.id)?.(data.tokens);
      waiting.delete(data.id);
    };
    return {
      ask(strokes) {
        const id = ++count, picture = pictureOf(strokes);
        worker.postMessage({ id, picture } satisfies Question, [picture.pixels.buffer]);
        return new Promise((resolve) => { waiting.set(id, resolve); });
      },
      cancel() { worker.postMessage({ id: ++count, cancel: true } satisfies Question); },
      close() {
        worker.terminate();
        for (const resolve of waiting.values()) resolve(null);
        waiting.clear();
      },
    };
  }
  let ready = false, failed = false, second: ReturnType<typeof open> | undefined, both = false, closed = false;
  const first = open((able) => { ready = able; failed = !able; onSettled(); });
  return {
    get ready() { return ready; },
    get failed() { return failed; },
    get lanes() { return both ? 2 : 1; },
    prepare() {
      if (second || closed || !ready || navigator.hardwareConcurrency < CORES) return;
      second = open((able) => { both = able; });
    },
    read: (strokes, lane = 0) => (lane && second ? second : first).ask(strokes),
    cancel() { first.cancel(); second?.cancel(); },
    dispose() { closed = true; first.close(); second?.close(); },
  };
}
