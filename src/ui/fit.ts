import type { Dispose } from '@/core/contracts';

/**
 * Encoge el número de la pantalla si no cabe. Los tamaños de calculator.css bastan casi siempre,
 * pero el ancho real depende de la letra del sistema y de si el usuario la tiene ampliada.
 */
export function bindFit(root: HTMLElement): { fit(): void; dispose: Dispose } {
  const box = root.querySelector<HTMLElement>('.calc-value')!;
  const number = root.querySelector<HTMLElement>('.calc-number')!;
  const SMALLEST = 8;

  function fit(): void {
    box.style.fontSize = '';
    if (box.clientWidth === 0) return; // oculto: hay un error en pantalla
    let size = parseFloat(getComputedStyle(box).fontSize);
    // Más de una vuelta: al encoger, un número de varias líneas puede cambiar por dónde se parte.
    for (let i = 0; i < 8; i++) {
      const { width, height } = number.getBoundingClientRect();
      const excess = Math.max(width / box.clientWidth, height / box.clientHeight);
      if (excess <= 1 || size <= SMALLEST) return;
      size = Math.max(SMALLEST, Math.min(size * 0.97, (size / excess) * 0.995));
      box.style.fontSize = `${size}px`;
    }
  }

  const observer = new ResizeObserver(fit);
  observer.observe(box);
  return { fit, dispose: () => observer.disconnect() };
}
