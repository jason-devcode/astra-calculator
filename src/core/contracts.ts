/** Contratos entre el shell y las calculadoras. Es lo único que ambos lados comparten. */

export interface CalculatorManifest {
  /** Debe coincidir con el nombre de la carpeta. */
  readonly id: string;
  readonly title: string;
  /** Posición en el menú; la menor se abre primero. */
  readonly order: number;
}

export type Dispose = () => void;

/** Export default de `client.ts`: conecta el HTML ya renderizado y devuelve su limpieza. */
export type Mount = (root: HTMLElement, services: Services) => Dispose;

/** Dependencias inyectadas por el shell. Una calculadora nunca las importa. */
export interface Services {
  readonly storage: KeyValueStore;
  readonly graphics: Graphics;
}

export interface KeyValueStore {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

export type Rgba = readonly [r: number, g: number, b: number, a: number];

/** Superficie de dibujo en píxeles CSS, origen arriba a la izquierda. Color 0..1. */
export interface Surface {
  readonly backend: 'webgl' | 'canvas2d';
  readonly canvas: HTMLCanvasElement;
  resize(width: number, height: number, dpr: number): void;
  clear(color: Rgba): void;
  rect(x: number, y: number, width: number, height: number, color: Rgba): void;
  /** `points` = [x0, y0, x1, y1, …] */
  polyline(points: Float32Array, thickness: number, color: Rgba): void;
  dispose(): void;
}

export interface Scene {
  readonly backend: Surface['backend'];
  redraw(): void;
  dispose: Dispose;
}

export interface Graphics {
  /** Crea un canvas dentro de `host` y llama a `draw` al montar, redimensionar o cambiar de backend. */
  scene(
    host: HTMLElement,
    draw: (surface: Surface, width: number, height: number) => void,
    prefer?: Surface['backend'],
  ): Promise<Scene>;
}
