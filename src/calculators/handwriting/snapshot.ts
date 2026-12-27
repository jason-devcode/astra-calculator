import type { Gray } from './photo';

/** Con más píxeles no se lee mejor: el modelo mira 128 de alto. */
const LARGEST = 1600;

/** Abre el archivo de imagen y se queda con la luz de cada píxel. Falla si el sistema no conoce ese formato. */
export async function grayOf(file: Blob): Promise<Gray> {
  const image = await createImageBitmap(file); // ya girada como se hizo la foto
  const scale = Math.min(LARGEST / Math.max(image.width, image.height), 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(Math.round(image.width * scale), 1);
  canvas.height = Math.max(Math.round(image.height * scale), 1);
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.fillStyle = '#fff'; // lo transparente es papel
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const { data, width, height } = pen.getImageData(0, 0, canvas.width, canvas.height);
  const light = new Uint8Array(width * height);
  for (let i = 0; i < light.length; i++) light[i] = data[i * 4]! * 0.3 + data[i * 4 + 1]! * 0.59 + data[i * 4 + 2]! * 0.11;
  return { width, height, light };
}
