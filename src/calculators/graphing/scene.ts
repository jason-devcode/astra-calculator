/** La gráfica entera —filas, ventana y ajustes— como un dato que se puede guardar en una hoja y volver a abrir. */
import { codecs } from './codecs';
import { initialState, type State } from './engine';

export const encodeScene = ({ slots, window, settings }: State): unknown => ({
  slots: codecs.slots!.encode(slots), window: codecs.window!.encode(window), settings: codecs.settings!.encode(settings),
});

/** undefined si las filas no se pueden leer; lo demás tiene valores iniciales. */
export function decodeScene(raw: unknown): State | undefined {
  const { slots, window, settings } = (raw ?? {}) as Record<string, unknown>;
  const rows = codecs.slots!.decode(slots);
  return rows && {
    slots: rows,
    window: codecs.window!.decode(window) ?? initialState.window,
    settings: codecs.settings!.decode(settings) ?? initialState.settings,
  };
}
