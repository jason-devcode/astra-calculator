import type { Dispose } from '@/core/contracts';
import { SKETCH } from './eye';
import type { Box } from './focus';

export interface Range { readonly min: number; readonly max: number; readonly step: number }
export interface Camera {
  /** Lo que admite la cámara para la exposición, si deja cambiarla. */
  readonly exposure: Range | undefined;
  expose(value: number): void;
  /** La imagen de ahora, a toda resolución. */
  shot(): Promise<ImageBitmap>;
  /** Un vistazo pequeño a esa parte, para saber si algo se mueve o ya es otra cosa. */
  sketch(part: Box): Uint8Array;
  close: Dispose;
}

export const hasCamera = (): boolean => typeof navigator.mediaDevices?.getUserMedia === 'function';

/** Abre la cámara de detrás, o la que haya. Falla si no hay o no se da permiso. */
export async function openCamera(video: HTMLVideoElement): Promise<Camera> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1440 } } });
  const close = (): void => {
    for (const track of stream.getTracks()) track.stop();
    video.srcObject = null;
  };
  try {
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    close();
    throw error;
  }
  const [track] = stream.getVideoTracks();
  // Fuera del estándar común: solo algunos móviles lo tienen.
  const able = (track?.getCapabilities?.() ?? {}) as { exposureCompensation?: Range } & Record<string, readonly string[] | undefined>, range = able.exposureCompensation;
  // Enfoque, luz y blancos, que los siga ajustando la cámara: algunas se quedan con lo primero que ven.
  const following = ['focusMode', 'exposureMode', 'whiteBalanceMode'].filter((name) => able[name]?.includes('continuous'));
  if (following.length) void track!.applyConstraints({ advanced: [Object.fromEntries(following.map((name) => [name, 'continuous'])) as MediaTrackConstraintSet] }).catch(() => undefined);
  const small = Object.assign(document.createElement('canvas'), SKETCH), pen = small.getContext('2d', { willReadFrequently: true })!;
  return {
    exposure: range && range.max > range.min ? range : undefined,
    expose(value) { void track?.applyConstraints({ advanced: [{ exposureCompensation: value } as MediaTrackConstraintSet] }).catch(() => undefined); },
    shot: () => createImageBitmap(video),
    sketch({ x, y, width, height }) {
      const { videoWidth, videoHeight } = video;
      pen.imageSmoothingQuality = 'medium'; // que cuente todo el papel, y no unos puntos sueltos
      pen.drawImage(video, x * videoWidth, y * videoHeight, width * videoWidth, height * videoHeight, 0, 0, SKETCH.width, SKETCH.height);
      const { data } = pen.getImageData(0, 0, SKETCH.width, SKETCH.height);
      return Uint8Array.from({ length: SKETCH.width * SKETCH.height }, (_, i) => (data[i * 4]! + data[i * 4 + 1]! + data[i * 4 + 2]!) / 3);
    },
    close,
  };
}
