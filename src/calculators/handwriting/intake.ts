/** Imágenes que llegan sin buscarlas en un archivo: pegadas, o soltadas encima. */
import type { Dispose } from '@/core/contracts';

interface Intake {
  take(image: File): void;
  /** Si hay un archivo encima, a punto de soltarse. */
  hover(over: boolean): void;
}

const imageOf = (data: DataTransfer | null): File | undefined => [...data?.files ?? []].find(({ type }) => type.startsWith('image/'));
const brings = ({ dataTransfer }: DragEvent): boolean => Boolean(dataTransfer?.types.includes('Files'));

export function bindIntake(root: HTMLElement, { take, hover }: Intake): Dispose {
  const stop = new AbortController(), { signal } = stop;
  document.addEventListener('paste', (event) => {
    const image = imageOf(event.clipboardData), target = event.target as Element;
    // Si trae también texto y se está escribiendo, lo que se pega es el texto. Y en las notas no se lee nada.
    if (!image || !root.clientWidth || target.closest('dialog, [popover]') || (event.clipboardData!.types.includes('text/plain') && target.closest('input, textarea'))) return;
    event.preventDefault();
    take(image);
  }, { signal });
  // Sin anular los dos avisos, el navegador abriría el archivo en lugar de la app.
  root.addEventListener('dragover', (event) => {
    if (!brings(event)) return;
    event.preventDefault();
    event.dataTransfer!.dropEffect = 'copy';
    hover(true);
  }, { signal });
  root.addEventListener('dragleave', (event) => { if (!root.contains(event.relatedTarget as Node | null)) hover(false); }, { signal });
  root.addEventListener('drop', (event) => {
    if (!brings(event)) return;
    event.preventDefault();
    hover(false);
    const file = imageOf(event.dataTransfer) ?? event.dataTransfer!.files[0];
    if (file) take(file); // si no es una imagen, al abrirla se dirá
  }, { signal });
  return () => stop.abort();
}

export const canPaste = (): boolean => typeof navigator.clipboard?.read === 'function';
/** Lo que hay copiado, para el botón de pegar. Falla si no es una imagen o no se da permiso. */
export async function pasted(): Promise<Blob> {
  for (const item of await navigator.clipboard.read()) {
    const type = item.types.find((name) => name.startsWith('image/'));
    if (type) return item.getType(type);
  }
  throw new Error('sin imagen');
}
