/** Lo que entra por una imagen: una foto que se rodea, o la cámara, con su recuadro y sus ajustes. */
import type { Dispose, KeyValueStore } from '@/core/contracts';
import type { Handlers, View } from '@/ui/hyper';
import { hasCamera, openCamera, type Camera } from './camera';
import { createChooser, type Choice } from './chooser';
import { createEye } from './eye';
import { bindFocus, type Box } from './focus';
import type { Stroke } from './ink';
import type { Gray } from './photo';
import { bindIntake, canPaste, pasted } from './intake';
import { cutOf, grayOf, openPhoto } from './snapshot';
import { initialSettings, settingsCodec, type Settings } from './settings';
import { cssOf, plainTone, type Tone } from './tone';

export type Notice = '' | 'photo.reading' | 'photo.empty' | 'photo.failed' | 'paste.failed' | 'camera.failed' | 'camera.aim';

interface Desk {
  /** Lo escrito en una imagen. */
  strokesOf(gray: Gray): Promise<readonly Stroke[] | null>;
  /** Pasa a la hoja lo escrito en una foto. */
  write(strokes: readonly Stroke[], picture: Blob, one: boolean): void;
  /** Lee en vivo, sin tocar la hoja. Falso si ahí no se lee nada. */
  follow(strokes: readonly Stroke[], picture: Blob): Promise<boolean>;
  /** Pasa a la hoja lo último leído en vivo. */
  keep(): void;
  /** Hay que volver a pintar; `closed`, si se ha vuelto a la hoja. */
  changed(notice: Notice, closed?: boolean): void;
}

export interface Lens { readonly view: View; /** Si la hoja está tapada. */ readonly open: boolean; readonly actions: Handlers; dispose: Dispose }

/** Cada cuánto se echa un vistazo a la cámara, en milisegundos. */
const GLANCE = 150;
/** En vivo se mira algo reducido: tarda menos. */
const LIVE = 1200;

export function createLens(root: HTMLElement, storage: KeyValueStore, desk: Desk): Lens {
  const part = <T extends HTMLElement>(name: string): T => root.querySelector<T>(name)!;
  const picker = part<HTMLInputElement>('input[accept^=image]'), shot = part<HTMLCanvasElement>('.ink-shot'), video = part<HTMLVideoElement>('video'), focus = part('.ink-focus'), slider = part('[data-input=expose]');
  const eye = createEye(), stop = new AbortController();
  let stage: 'page' | 'offer' | 'pick' | 'camera' = 'page';
  /** Si hay un archivo encima, a punto de soltarse. */
  let dropping = false;
  let photo: ImageBitmap | undefined, camera: Camera | undefined;
  let settings = settingsCodec.decode(storage.get('lens')) ?? initialSettings;
  let tuning = false, disposed = false, timer = 0, busy = false;

  /** Cambia un ajuste y lo guarda. Lo siguiente se lee ya con él. */
  function set(change: Partial<Settings>): void {
    settings = { ...settings, ...change };
    storage.set('lens', settingsCodec.encode(settings));
    eye.forget();
  }

  /** Dónde se ve la imagen dentro de su hueco. */
  function area(): { left: number; top: number; width: number; height: number } {
    const { clientWidth, clientHeight, videoWidth, videoHeight } = video, scale = Math.min(clientWidth / videoWidth, clientHeight / videoHeight) || 0;
    const width = videoWidth * scale, height = videoHeight * scale;
    return { left: (clientWidth - width) / 2, top: (clientHeight - height) / 2, width, height };
  }
  function place(): void {
    const { left, top, width, height } = area(), { box } = settings;
    Object.assign(focus.style, { left: `${left + box.x * width}px`, top: `${top + box.y * height}px`, width: `${box.width * width}px`, height: `${box.height * height}px` });
  }
  const framed = ({ width, height }: ImageBitmap): Choice => {
    const { box } = settings;
    return { frame: { left: box.x * width, top: box.y * height, right: (box.x + box.width) * width, bottom: (box.y + box.height) * height }, has: () => true };
  };

  function closeCamera(): void {
    clearTimeout(timer);
    camera?.close();
    camera = undefined;
  }
  function go(next: typeof stage, notice: Notice = ''): void {
    if (stage === 'camera' && next !== 'camera') closeCamera();
    stage = next;
    if (next === 'page') tuning = false;
    desk.changed(notice, next === 'page');
    if (next === 'pick') chooser.show(photo!);
  }
  function hold(next: ImageBitmap): void {
    photo?.close();
    photo = next;
  }

  /** Lo escrito en la parte elegida, en píxeles de la imagen entera. */
  async function extract(image: ImageBitmap, choice?: Choice, largest?: number): Promise<readonly Stroke[]> {
    const { scale, left, top, ...gray } = grayOf(image, choice?.frame, settings.tone, largest);
    const strokes = await desk.strokesOf(gray) ?? [];
    return strokes.map((stroke) => stroke.map((value, i) => value / scale + (i % 2 ? top : left))).filter((stroke) => !choice || choice.has(stroke));
  }

  async function take(choice?: Choice): Promise<void> {
    desk.changed('photo.reading');
    const [strokes, picture] = await Promise.all([extract(photo!, choice), cutOf(photo!, choice?.frame)]);
    if (disposed || stage !== 'pick') return;
    if (!strokes.length) return desk.changed('photo.empty');
    go('page');
    desk.write(strokes, picture, choice !== undefined);
  }
  const chooser = createChooser(shot, (choice) => void take(choice));

  async function load(file: Blob): Promise<void> {
    try {
      const opened = await openPhoto(file);
      if (disposed) return opened.close();
      hold(opened);
      go('pick');
    } catch {
      if (!disposed) desk.changed('photo.failed');
    }
  }

  async function paste(): Promise<void> {
    const image = await pasted().catch(() => undefined);
    if (disposed) return;
    if (image) void load(image); else desk.changed('paste.failed');
  }
  const stopIntake = bindIntake(root, {
    take: (image) => void load(image),
    hover(over) {
      if (over === dropping) return;
      dropping = over;
      desk.changed('');
    },
  });

  async function follow(): Promise<void> {
    const image = await camera!.shot();
    try {
      const choice = settings.boxed ? framed(image) : undefined, strokes = await extract(image, choice, LIVE);
      const readable = strokes.length > 0 && stage === 'camera' && await desk.follow(strokes, await cutOf(image, choice?.frame));
      if (stage === 'camera') desk.changed(readable ? '' : 'camera.aim');
    } finally {
      image.close();
    }
  }
  /** Mira de vez en cuando y, si la imagen está quieta y es otra, la lee. */
  function watch(): void {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (!camera) return;
      if (settings.mode !== 'live' || busy || !eye.glance(camera.sketch())) return watch();
      busy = true;
      void follow().catch(() => undefined).finally(() => { busy = false; if (camera) watch(); });
    }, GLANCE);
  }

  async function start(): Promise<void> {
    go('camera');
    try {
      const opened = await openCamera(video);
      if (disposed || stage !== 'camera') return opened.close();
      camera = opened;
      if (camera.exposure) {
        const { min, max, step } = camera.exposure;
        Object.assign(slider, { min, max, step });
        if (settings.exposure) camera.expose(settings.exposure);
      }
      place();
      eye.forget();
      desk.changed('camera.aim');
      watch();
    } catch {
      if (!disposed && stage === 'camera') go('page', 'camera.failed');
    }
  }
  async function snap(): Promise<void> {
    if (!camera) return;
    hold(await camera.shot());
    go('pick');
    if (settings.boxed) void take(framed(photo!));
  }

  function show(): void {
    for (const element of [video, shot]) element.style.filter = cssOf(settings.tone);
  }
  function tune(tone: Tone, exposure = settings.exposure): void {
    set({ tone, exposure });
    show();
    desk.changed('');
  }
  show();

  const stopFocus = bindFocus(focus, () => { const { width, height } = area(); return [width || 1, height || 1]; }, (next: (box: Box) => Box) => {
    set({ box: next(settings.box) });
    place();
  });
  picker.addEventListener('change', () => {
    const [file] = picker.files ?? [];
    picker.value = ''; // para poder elegir la misma otra vez
    if (file) void load(file);
  }, { signal: stop.signal });
  // Con la app escondida, o en otra calculadora, la cámara no se queda encendida.
  const leave = (): void => { if (camera && (document.hidden || !video.clientWidth)) go('page'); else place(); };
  document.addEventListener('visibilitychange', leave, { signal: stop.signal });
  video.addEventListener('resize', place, { signal: stop.signal });
  const resized = new ResizeObserver(leave);
  resized.observe(video);

  return {
    get view() {
      const { mode, boxed, tone, exposure } = settings, live = mode === 'live';
      return { offering: stage === 'offer', dropping, pastes: canPaste(), picking: stage === 'pick', adjusts: stage === 'pick' || stage === 'camera', filming: stage === 'camera', imaging: stage !== 'page', again: photo !== undefined, canFilm: hasCamera(), mode, shoots: stage === 'camera' && !live, keeps: stage === 'camera' && live, boxed, tuning,
        bright: tone.bright, contrast: tone.contrast, exposure, exposes: camera?.exposure !== undefined };
    },
    get open() { return stage !== 'page'; },
    actions: {
      // Con ratón se elige de dónde sale la imagen; en un móvil, lo normal es la cámara.
      picture: () => (matchMedia('(pointer: fine)').matches ? go('offer') : hasCamera() ? void start() : picker.click()),
      photo: () => picker.click(),
      paste: () => void paste(),
      camera: () => void start(),
      whole: () => void take(),
      again: () => go('pick'),
      leave: () => go('page'),
      mode(next) { set({ mode: next === 'photo' ? 'photo' : 'live' }); desk.changed(next === 'live' ? 'camera.aim' : ''); },
      boxed() { set({ boxed: !settings.boxed }); desk.changed(''); },
      tuning() { tuning = !tuning; desk.changed(''); },
      tone: (name, value) => tune({ ...settings.tone, [name]: Number(value) }),
      plain() { camera?.expose(0); tune(plainTone, 0); },
      expose(_, value) { set({ exposure: Number(value) }); camera?.expose(settings.exposure); },
      snap: () => void snap(),
      keep() { go('page'); desk.keep(); },
    },
    dispose() {
      disposed = true;
      closeCamera();
      resized.disconnect();
      stopFocus();
      stopIntake();
      stop.abort();
      chooser.dispose();
      photo?.close();
    },
  };
}
