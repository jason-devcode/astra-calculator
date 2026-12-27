import type { Dispose } from '@/core/contracts';
import type { Failure, Order, Plate, Print } from './darkroom.worker';
import type { Tone } from './tone';

export interface Darkroom {
  /** Lo escrito en la imagen con esos filtros o, sin ellos, con los que se elijan solos. Null si no se pudo o se cerró entretanto. */
  strokes(plate: Plate, tone: Tone | undefined): Promise<Print | null>;
  /** Cómo queda la imagen. */
  light(plate: Plate, tone: Tone | undefined): Promise<Print | null>;
  dispose: Dispose;
}

/** Habla con los workers de los filtros: uno para leer y otro para enseñar, que así no espera al primero. Se abren la primera vez que hacen falta: sin fotos no gastan nada. */
export function createDarkroom(): Darkroom {
  const waiting = new Map<number, (print: Print | null) => void>();
  const workers = new Map<Order['want'], Worker>();
  let count = 0;
  const send = (want: Order['want'], plate: Plate, tone: Tone | undefined): Promise<Print | null> => {
    let worker = workers.get(want);
    if (!worker) {
      worker = new Worker(new URL('./darkroom.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Print | Failure>) => { waiting.get(data.id)?.('failed' in data ? null : data); waiting.delete(data.id); };
      workers.set(want, worker);
    }
    const id = ++count;
    worker.postMessage({ id, want, tone, ...plate } satisfies Order, [plate.image.data.buffer]);
    return new Promise((resolve) => { waiting.set(id, resolve); });
  };
  return {
    strokes: (plate, tone) => send('strokes', plate, tone),
    light: (plate, tone) => send('light', plate, tone),
    dispose() {
      for (const worker of workers.values()) worker.terminate();
      workers.clear();
      for (const resolve of waiting.values()) resolve(null);
      waiting.clear();
    },
  };
}
