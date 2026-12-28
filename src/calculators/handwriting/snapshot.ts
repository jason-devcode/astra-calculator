import type { Plate } from './darkroom.worker';
import { unitOf } from './filters';
import type { Frame } from './ink';
import type { Gray } from './photo';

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
  const picture = new Promise<Blob>((resolve, reject) => { canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('sin imagen'))), 'image/jpeg', 0.9); });
  picture.catch(() => undefined); // quien la necesite ya verá el fallo
  return picture;
}

/** Lo que se añade alrededor de la parte elegida para reconocer la cuadrícula, como parte del lado mayor de la imagen. */
const MARGIN = 0.08;

/** Los píxeles de una parte de la imagen, listos para los filtros. `wide` añade algo de alrededor, que después se recorta. */
export function plateOf(photo: CanvasImageSource, size: { readonly width: number; readonly height: number }, part: Frame = { left: 0, top: 0, right: size.width, bottom: size.height }, largest = LARGEST, wide = false): Plate & { readonly scale: number; readonly left: number; readonly top: number } {
  const left = Math.max(Math.floor(part.left), 0), top = Math.max(Math.floor(part.top), 0);
  const across = Math.max(Math.min(Math.ceil(part.right), size.width) - left, 1), down = Math.max(Math.min(Math.ceil(part.bottom), size.height) - top, 1);
  // Con lo de alrededor ya son bastantes píxeles: ahí el tope es el lado, y no la superficie.
  const side = Math.max(across, down), scale = side > largest ? largest / side : Math.max(Math.min(largest / (wide ? side : Math.sqrt(across * down)), GROWN), 1);
  const air = wide ? Math.round(Math.max(size.width, size.height) * MARGIN) : 0, x = Math.max(left - air, 0), y = Math.max(top - air, 0), right = Math.min(left + across + air, size.width), bottom = Math.min(top + down + air, size.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(Math.round((right - x) * scale), 1);
  canvas.height = Math.max(Math.round((bottom - y) * scale), 1);
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.fillStyle = '#fff'; // lo transparente es papel
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(photo, x, y, right - x, bottom - y, 0, 0, canvas.width, canvas.height);
  const { data, width, height } = pen.getImageData(0, 0, canvas.width, canvas.height), inLeft = Math.min(Math.round((left - x) * scale), width - 1), inTop = Math.min(Math.round((top - y) * scale), height - 1);
  const inner = { left: inLeft, top: inTop, width: Math.max(Math.min(Math.round(across * scale), width - inLeft), 1), height: Math.max(Math.min(Math.round(down * scale), height - inTop), 1) };
  return { image: { width, height, data }, unit: unitOf(size.width, size.height, scale), inner, scale, left, top };
}

/** Una imagen en gris, para enseñarla. */
export function drawGray(canvas: HTMLCanvasElement, { width, height, light }: Gray): HTMLCanvasElement {
  const image = new ImageData(width, height);
  for (let at = 0; at < light.length; at++) { image.data[at * 4] = image.data[at * 4 + 1] = image.data[at * 4 + 2] = light[at]!; image.data[at * 4 + 3] = 255; }
  Object.assign(canvas, { width, height });
  canvas.getContext('2d')!.putImageData(image, 0, 0);
  return canvas;
}
