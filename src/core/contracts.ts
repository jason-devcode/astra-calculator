/** Contratos entre el shell y las calculadoras. Es lo único que ambos lados comparten. */

export const LANGS = ['es', 'en'] as const;
export type Lang = (typeof LANGS)[number];

/** Textos de un módulo en un idioma. Admiten huecos `{nombre}`. */
export type Dictionary = Readonly<Record<string, string>>;

export interface CalculatorManifest {
  /** Debe coincidir con el nombre de la carpeta. */
  readonly id: string;
  readonly title: Readonly<Record<Lang, string>>;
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
  readonly i18n: I18n;
  readonly sheets: Sheets;
}

/** Una cuenta terminada, tal como se lee. */
export interface Calculation {
  readonly expression: string;
  readonly result: string;
  /** Lo que haga falta para entenderla después, como la base o el tamaño de palabra. */
  readonly detail?: string;
  /** Para volver a abrirla tal como estaba. JSON que solo entiende la calculadora que la guardó, y que debe validar al recibirlo. */
  readonly data?: unknown;
  /** Si `expression` es LaTeX, la fórmula para dibujarla, de `packBox` en ui/math-pack. */
  readonly formula?: unknown;
  /** El usuario la escribió o la comprobó: es exactamente lo que pone la imagen. */
  readonly exact?: true;
  /** La imagen de la que salió. */
  readonly image?: Blob;
}

/** Cambia una cuenta ya guardada por otra. Falso si ya no está. */
export type Replace = (calculation: Calculation) => boolean;

/** Hojas donde el usuario guarda cuentas con sus notas. */
export interface Sheets {
  /** Devuelve cómo corregirla después; undefined si no cabía. */
  add(calculation: Calculation): Replace | undefined;
  /** Recibe el `data` de una cuenta cuando el usuario la abre desde su hoja, también si eso acaba de abrir la calculadora. Con `replace` la cambia en su sitio. */
  onOpen(handler: (data: unknown, replace: Replace) => void): Dispose;
}

/** Textos de la propia calculadora y comunes, ya cargados al montar. Los del HTML los traduce el shell. */
export interface I18n {
  readonly lang: Lang;
  t(key: string, params?: Readonly<Record<string, string | number>>): string;
  /** Avisa tras cambiar de idioma, con los textos nuevos disponibles. */
  subscribe(listener: () => void): Dispose;
}

export interface KeyValueStore {
  get(key: string): unknown;
  /** Devuelve false si no se pudo guardar. */
  set(key: string, value: unknown): boolean;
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
