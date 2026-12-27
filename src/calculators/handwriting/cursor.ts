/** El cursor del ratón sobre el papel: dice qué va a pasar al pulsar. */

/** Lo que tiene debajo con la herramienta de seleccionar: lo ya elegido, otra cosa, una esquina o una punta de una flecha. */
export type Over = 'picked' | 'thing' | { readonly corner?: number; readonly point?: number };
/** Si el ratón va a mover el papel, o ya lo mueve, sea cual sea la herramienta. */
export type Grip = 'ready' | 'moving';

const OF: Readonly<Record<string, string>> = { select: 'default', hand: 'grab', text: 'text' };

/** Lo que alcanza la goma. Con dos colores se ve en papel claro y oscuro. */
function ring(reach: number): string {
  const middle = reach + 2, circle = (color: string, width: number): string => `<circle cx="${middle}" cy="${middle}" r="${reach}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="${middle * 2}" height="${middle * 2}">${circle('#fff', 3)}${circle('#333', 1.5)}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(drawing)}") ${middle} ${middle}, crosshair`;
}

export function cursorFor({ tool, reach, over, grip }: { readonly tool: string; readonly reach: number; readonly over?: Over | undefined; readonly grip?: Grip | undefined }): string {
  if (grip) return grip === 'moving' ? 'grabbing' : 'grab';
  if (tool === 'eraser') return ring(reach);
  if (tool !== 'select' || !over) return OF[tool] ?? 'crosshair';
  if (over === 'thing') return 'pointer';
  if (over === 'picked' || over.corner === undefined) return 'move';
  return over.corner % 2 ? 'nesw-resize' : 'nwse-resize'; // en el orden de cornersOf
}
