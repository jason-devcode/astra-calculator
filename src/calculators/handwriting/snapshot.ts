import type { Frame } from './ink';
import type { Gray } from './photo';
import { plainTone, toned, type Tone } from './tone';

/** Con más píxeles no se lee mejor: el modelo mira 128 de alto. */
const LARGEST = 1600;

/** Cuánto se amplía un trozo pequeño, si no pasa de los píxeles de una foto entera: con rayas de tres, un igual se cierra y parece un menos. */
const GROWN = 2;

/** Lo que se guarda en memoria: de sobra para acercarse a una línea de la hoja. */
const KEPT = 3200;

/** Abre el archivo, ya girado como se hizo la foto. Falla si el sistema no conoce ese formato. */
export async function openPhoto(file: Blob): Promise<ImageBitmap> {
  const photo = await createImageBitmap(file), scale = KEPT / Math.max(photo.width, photo.height);
  if (scale >= 1) return photo;
  const small = await createImageBitmap(photo, { resizeWidth: Math.round(photo.width * scale), resizeHeight: Math.round(photo.height * scale), resizeQuality: 'high' });
  photo.close();
  return small;
}

/** Un trozo de la imagen tal como es, sin ajustes: para guardarlo con lo leído. Sin los datos de la foto, como el lugar. */
export async function cutOf(image: ImageBitmap, part: Frame = { left: 0, top: 0, right: image.width, bottom: image.height }): Promise<Blob> {
  const left = Math.max(Math.floor(part.left), 0), top = Math.max(Math.floor(part.top), 0);
  const across = Math.max(Math.min(Math.ceil(part.right), image.width) - left, 1), down = Math.max(Math.min(Math.ceil(part.bottom), image.height) - top, 1);
  const scale = Math.min(LARGEST / Math.max(across, down), 1);
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(Math.round(across * scale), 1), height: Math.max(Math.round(down * scale), 1) });
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image, left, top, across, down, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => { canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('sin imagen'))), 'image/jpeg', 0.9); });
}

/** La luz de cada píxel de la foto, o de una parte. */
export function grayOf(photo: ImageBitmap, part: Frame = { left: 0, top: 0, right: photo.width, bottom: photo.height }, tone: Tone = plainTone, largest = LARGEST): Gray & { readonly scale: number; readonly left: number; readonly top: number } {
  const left = Math.max(Math.floor(part.left), 0), top = Math.max(Math.floor(part.top), 0);
  const across = Math.max(Math.min(Math.ceil(part.right), photo.width) - left, 1), down = Math.max(Math.min(Math.ceil(part.bottom), photo.height) - top, 1);
  const side = Math.max(across, down), scale = side > largest ? largest / side : Math.max(Math.min(largest / Math.sqrt(across * down), GROWN), 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(Math.round(across * scale), 1);
  canvas.height = Math.max(Math.round(down * scale), 1);
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.fillStyle = '#fff'; // lo transparente es papel
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(photo, left, top, across, down, 0, 0, canvas.width, canvas.height);
  const { data, width, height } = pen.getImageData(0, 0, canvas.width, canvas.height);
  const light = new Uint8Array(width * height), tones = Uint8Array.from({ length: 256 }, (_, value) => toned(tone, value));
  for (let i = 0; i < light.length; i++) light[i] = tones[Math.floor(data[i * 4]! * 0.3 + data[i * 4 + 1]! * 0.59 + data[i * 4 + 2]! * 0.11)]!;
  return { width, height, light, scale, left, top };
}
