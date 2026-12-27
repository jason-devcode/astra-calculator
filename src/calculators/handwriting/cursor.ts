/** El cursor del ratón sobre el papel: dice qué va a pasar al pulsar. */
import { DRAWINGS, PENCIL } from './icons';

/** Lo que tiene debajo con la herramienta de seleccionar: lo ya elegido, otra cosa, una esquina o una punta de una flecha. */
export type Over = 'picked' | 'thing' | { readonly corner?: number; readonly point?: number };
/** Si el ratón va a mover el papel, o ya lo mueve, sea cual sea la herramienta. */
export type Grip = 'ready' | 'moving';

const OF: Readonly<Record<string, string>> = { select: 'default', hand: 'grab', text: 'text' };

/** Un cursor dibujado, que apunta con el punto `x`, `y`. Con dos colores se ve en papel claro y oscuro. */
function drawn(size: number, x: number, y: number, shapes: string, wide = 1.5): string {
  const layer = (color: string, width: number): string => `<g fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${shapes}</g>`;
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${layer('#fff', wide + 2)}${layer('#222', wide)}</svg>`)}") ${x} ${y}, crosshair`;
}
/** Lo que alcanza la goma. */
const ring = (reach: number): string => drawn(reach * 2 + 4, reach + 2, reach + 2, `<circle cx="${reach + 2}" cy="${reach + 2}" r="${reach}"/>`);
/** La cruz marca el punto exacto, y al lado va la figura que se va a dibujar. */
const crossed = (figure: string): string => drawn(32, 9, 9, `<path d="M9 2v14M2 9h14"/><g transform="translate(14 14) scale(.7)"><path d="${figure}"/></g>`);
/** El lápiz escribe con su punta. En modo dibujo deja detrás una raya suelta. */
const PENS = { write: drawn(26, 5, 21, `<g transform="translate(1 1)"><path d="${PENCIL}"/></g>`), sketch: drawn(28, 5, 21, `<g transform="translate(1 1)"><path d="${PENCIL}M11 22c2-3 4-3 5-1s3 2 6-1"/></g>`) };
const FIGURES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(DRAWINGS).map(([name, figure]) => [name, crossed(figure)]));

export function cursorFor({ tool, reach, over, grip, sketching = false }: { readonly tool: string; /** En modo dibujo, lo trazado no se lee. */ readonly sketching?: boolean; readonly reach: number; readonly over?: Over | undefined; readonly grip?: Grip | undefined }): string {
  if (grip) return grip === 'moving' ? 'grabbing' : 'grab';
  if (tool === 'eraser') return ring(reach);
  if (tool === 'pen') return sketching ? PENS.sketch : PENS.write;
  if (tool !== 'select' || !over) return OF[tool] ?? FIGURES[tool] ?? 'crosshair';
  if (over === 'thing') return 'pointer';
  if (over === 'picked' || over.corner === undefined) return 'move';
  return over.corner % 2 ? 'nesw-resize' : 'nwse-resize'; // en el orden de cornersOf
}
