/** Lo que entra por una imagen: una foto que se rodea, o la cámara, con su recuadro y sus ajustes. */
import type { Dispose, KeyValueStore } from '@/core/contracts';
import type { Handlers, View } from '@/ui/hyper';
import { hasCamera, openCamera, type Camera } from './camera';
import { createChooser, type Choice } from './chooser';
import { createEye } from './eye';
import { bindFocus, type Box } from './focus';
import type { Stroke } from './ink';
import { createDarkroom } from './darkroom';
import { bindIntake, canPaste, pasted } from './intake';
import { cutOf, drawGray, openPhoto, plateOf } from './snapshot';
import { initialSettings, settingsCodec, type Settings } from './settings';
import { activeOf, changed, cssOf, isKind, isSimple, moved, plainTone, RANGES, type Kind, type Tone } from './tone';

export type Notice = '' | 'photo.reading' | 'photo.empty' | 'photo.failed' | 'paste.failed' | 'camera.failed' | 'camera.aim' | 'camera.reading';

interface Desk {
  /** Cómo se llama un filtro. */
  nameOf(kind: Kind): string;
  /** Pasa a la hoja lo escrito en una foto. */
  write(strokes: readonly Stroke[], picture: Blob, one: boolean): void;
  /** Lee en vivo, sin tocar la hoja. Falso si ahí no se lee nada, o si `current` deja de cumplirse. */
  follow(strokes: readonly Stroke[], picture: Blob, current: () => boolean): Promise<boolean>;
  /** Deja lo que se esté leyendo: ya no vale. */
  drop(): void;
  /** Pasa a la hoja lo último leído en vivo. */
  keep(): void;
  /** Hay que volver a pintar; `closed`, si se ha vuelto a la hoja. */
  changed(notice: Notice, closed?: boolean): void;
}

export interface Lens { readonly view: View; /** Si la hoja está tapada. */ readonly open: boolean; readonly actions: Handlers; dispose: Dispose }

/** Cada cuánto se echa un vistazo a la cámara, en milisegundos. */
const GLANCE = 150;
/** Con más trazos que estos no hay una fórmula, sino motas o una cuadrícula: leerlos tendría parada la cámara. */
const MESSY = 500;
/** En vivo se mira algo reducido: tarda menos. Para enseñarla con filtros mientras se mueve, aún más. */
const LIVE = 1200, SEEN = 700;

export function createLens(root: HTMLElement, storage: KeyValueStore, desk: Desk): Lens {
  const part = <T extends HTMLElement>(name: string): T => root.querySelector<T>(name)!;
  const picker = part<HTMLInputElement>('input[accept^=image]'), shot = part<HTMLCanvasElement>('.ink-shot'), video = part<HTMLVideoElement>('video'), seen = part<HTMLCanvasElement>('.ink-seen'), focus = part('.ink-focus'), slider = part('[data-input=expose]');
  const eye = createEye(), darkroom = createDarkroom(), stop = new AbortController();
  let stage: 'page' | 'offer' | 'pick' | 'camera' = 'page';
  /** Si hay un archivo encima, a punto de soltarse. */
  let dropping = false;
  /** `frozen` es la imagen que se ha dejado quieta, con la cámara aún abierta. */
  let photo: ImageBitmap | undefined, frozen: ImageBitmap | undefined, camera: Camera | undefined;
  let settings = settingsCodec.decode(storage.get('lens')) ?? initialSettings;
  let tuning = false, disposed = false, timer = 0, busy = false;
  /** Cambia cuando lo que se está leyendo deja de valer; `urgent`, si hay que leer aunque la imagen se mueva. */
  let turn = 0, urgent = false;
  /** Si aún hay que elegir los filtros para la foto que se acaba de abrir. */
  let asking = false;

  /** Cambia un ajuste y lo guarda. Lo siguiente se lee ya con él. */
  function set(change: Partial<Settings>): void {
    settings = { ...settings, ...change };
    storage.set('lens', settingsCodec.encode(settings));
    again();
  }
  /** Lo que se esté leyendo en vivo ya no vale: hay que volver a mirar. */
  function again(): void {
    turn++;
    eye.forget();
    if (busy) desk.drop();
  }
  /** Lo que se dice al cambiar algo: en vivo, que se está leyendo otra vez. */
  const reading = (): Notice => (camera && settings.mode === 'live' ? 'camera.reading' : '');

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
  const framed = ({ width, height }: { readonly width: number; readonly height: number }): Choice => {
    const { box } = settings;
    return { frame: { left: box.x * width, top: box.y * height, right: (box.x + box.width) * width, bottom: (box.y + box.height) * height }, has: () => true };
  };

  function closeCamera(): void {
    clearTimeout(timer);
    camera?.close();
    camera = undefined;
    frozen?.close();
    frozen = undefined;
  }
  function go(next: typeof stage, notice: Notice = ''): void {
    if (stage === 'camera' && next !== 'camera') closeCamera();
    stage = next;
    if (next === 'page') tuning = false;
    desk.changed(notice, next === 'page');
    if (next !== 'pick') return;
    asking = settings.auto;
    chooser.show(photo!);
    void render();
  }
  function hold(next: ImageBitmap): void {
    photo?.close();
    photo = next;
  }

  /** Para ver si hay cuadrícula conviene mirar algo más que lo elegido. */
  const looksWide = (): boolean => settings.auto || settings.tone.some(({ kind, on }) => kind === 'grid' && on);
  /** Los filtros que se han elegido solos pasan a los controles, para seguir desde ahí. */
  function adopt(tone: Tone): void {
    if (!settings.auto || JSON.stringify(tone) === JSON.stringify(settings.tone)) return;
    settings = { ...settings, tone };
    storage.set('lens', settingsCodec.encode(settings));
    show();
    if (stage === 'camera') void render();
  }

  /** Lo escrito en la parte elegida, en píxeles de la imagen entera. */
  async function extract(image: ImageBitmap, tone: Tone | undefined, choice?: Choice, largest?: number): Promise<readonly Stroke[]> {
    const { scale, left, top, ...plate } = plateOf(image, image, choice?.frame, largest, looksWide() && choice !== undefined);
    const print = await darkroom.strokes(plate, tone);
    if (!print || disposed) return [];
    if (!tone) adopt(print.tone);
    return print.strokes!.map((stroke) => stroke.map((value, i) => value / scale + (i % 2 ? top : left))).filter((stroke) => !choice || choice.has(stroke));
  }

  /** Enseña la imagen con sus filtros. Los sencillos los pone el navegador (cssOf). */
  async function develop(): Promise<void> {
    if (stage === 'pick' && photo) {
      const shown = photo;
      if (!asking && isSimple(settings.tone)) return chooser.show(shown);
      const print = await darkroom.light(plateOf(shown, shown), asking ? undefined : settings.tone);
      if (!print || stage !== 'pick' || shown !== photo) return;
      if (asking) { adopt(print.tone); asking = false; desk.changed(''); }
      if (isSimple(print.tone)) return chooser.show(shown);
      const canvas = document.createElement('canvas');
      drawGray(canvas, print.gray!);
      return chooser.show(shown, canvas);
    }
    if (!camera || (!frozen && isSimple(settings.tone))) { seen.hidden = true; return; }
    seen.style.filter = '';
    if (frozen && isSimple(settings.tone)) {
      // La imagen tal como salió de la cámara: sobre ella se van poniendo los filtros.
      const { left, top, width, height } = area();
      Object.assign(seen, { width: frozen.width, height: frozen.height });
      seen.getContext('2d')!.drawImage(frozen, 0, 0);
      Object.assign(seen.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, filter: cssOf(settings.tone) });
      seen.hidden = false;
      return;
    }
    const size = { width: video.videoWidth, height: video.videoHeight }, { left, top, width, height } = area(), box = settings.boxed ? settings.box : { x: 0, y: 0, width: 1, height: 1 };
    const print = await darkroom.light(plateOf(frozen ?? video, size, settings.boxed ? framed(size).frame : undefined, frozen ? LIVE : SEEN, settings.boxed && looksWide()), settings.tone);
    if (!print || !camera) return;
    drawGray(seen, print.gray!);
    Object.assign(seen.style, { left: `${left + box.x * width}px`, top: `${top + box.y * height}px`, width: `${box.width * width}px`, height: `${box.height * height}px` });
    seen.hidden = !frozen && isSimple(settings.tone);
  }
  /** Una imagen cada vez: con la cámara en marcha, tan seguidas como dé el aparato. */
  let rendering: Promise<void> | undefined, stale = false;
  function render(): Promise<void> {
    stale = true;
    return rendering ??= (async () => {
      while (!disposed && (stale || (camera && !frozen && !isSimple(settings.tone)))) {
        stale = false;
        await develop();
        await new Promise((resolve) => { requestAnimationFrame(resolve); });
      }
    })().catch(() => undefined).finally(() => { rendering = undefined; });
  }

  async function take(choice?: Choice): Promise<void> {
    desk.changed('photo.reading');
    if (asking) await rendering; // con los filtros que se ven
    if (disposed || stage !== 'pick') return;
    const [strokes, picture] = await Promise.all([extract(photo!, settings.tone, choice), cutOf(photo!, choice?.frame)]);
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

  const grab = (): Promise<ImageBitmap> => (frozen ? createImageBitmap(frozen) : camera!.shot());
  async function follow(): Promise<void> {
    const mine = turn, current = (): boolean => mine === turn && stage === 'camera', image = await grab();
    try {
      const choice = settings.boxed ? framed(image) : undefined, strokes = await extract(image, settings.auto ? undefined : settings.tone, choice, LIVE);
      const readable = strokes.length > 0 && strokes.length < MESSY && current() && await desk.follow(strokes, await cutOf(image, choice?.frame), current);
      if (current()) desk.changed(readable ? '' : 'camera.aim');
    } finally {
      image.close();
    }
  }
  /** Mira de vez en cuando y, si la imagen está quieta y es otra, la lee. */
  function watch(): void {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (!camera) return;
      const seen = settings.mode === 'live' && !busy && eye.glance(camera.sketch(settings.boxed ? settings.box : { x: 0, y: 0, width: 1, height: 1 }));
      if (!seen && !(urgent && !busy)) return watch();
      busy = true;
      urgent = false;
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
      void render();
    } catch {
      if (!disposed && stage === 'camera') go('page', 'camera.failed');
    }
  }
  async function snap(): Promise<void> {
    if (!camera) return;
    hold(await grab());
    go('pick');
    if (settings.boxed) void take(framed(photo!));
  }

  function show(): void {
    for (const element of [video, shot]) element.style.filter = cssOf(settings.tone);
  }
  /** A mano: desde aquí ya no se eligen solos. */
  function tune(tone: Tone): void {
    set({ tone, auto: false });
    asking = false;
    show();
    void render();
    desk.changed(reading());
  }
  /** El filtro que se está ajustando con el deslizador. */
  let picked: Kind | 'exposure' = 'paper';
  let listed: { key: string; filters: readonly View[] } = { key: '', filters: [] };
  /** Los filtros, en su orden, y lo que se sabe del elegido. La lista solo cambia si cambia algo de lo que enseña. */
  function filters(): View {
    const { tone } = settings, at = tone.findIndex(({ kind }) => kind === picked), filter = tone[at], active = new Set(activeOf(tone).map(({ kind }) => kind));
    const all = tone.map(({ kind, on }) => ({ name: desk.nameOf(kind), pick: `pickFilter:${kind}`, picked: kind === picked, state: active.has(kind) ? 'active' : on || kind === 'grid' ? '' : 'off' })), key = JSON.stringify(all);
    if (listed.key !== key) listed = { key, filters: all };
    const [from, to] = filter ? RANGES[filter.kind] : [0, 1];
    return { filters: listed.filters, picked, sorts: filter !== undefined, uses: filter?.on, slides: filter !== undefined && filter.kind !== 'grid', levelName: filter && desk.nameOf(filter.kind), level: filter && Math.round(((filter.value - from) / (to - from)) * 100), canUp: at > 0, canDown: at < tone.length - 1 };
  }
  async function freeze(): Promise<void> {
    if (!camera) return;
    if (frozen) {
      frozen.close();
      frozen = undefined;
      await video.play().catch(() => undefined);
    } else {
      video.pause();
      const image = await camera.shot();
      if (!camera) return image.close();
      frozen = image;
      tuning = true; // se congela para ajustarla
    }
    again();
    void render();
    desk.changed(reading());
  }
  show();

  const stopFocus = bindFocus(focus, () => { const { width, height } = area(); return [width || 1, height || 1]; }, (next: (box: Box) => Box) => {
    set({ box: next(settings.box) });
    place();
    if (frozen) void render();
  });
  picker.addEventListener('change', () => {
    const [file] = picker.files ?? [];
    picker.value = ''; // para poder elegir la misma otra vez
    if (file) void load(file);
  }, { signal: stop.signal });
  // Con la app escondida, o en otra calculadora, la cámara no se queda encendida.
  const leave = (): void => { if (camera && (document.hidden || !video.clientWidth)) go('page'); else { place(); if (frozen) void render(); } };
  document.addEventListener('visibilitychange', leave, { signal: stop.signal });
  video.addEventListener('resize', place, { signal: stop.signal });
  const resized = new ResizeObserver(leave);
  resized.observe(video);

  return {
    get view() {
      const { mode, boxed, auto, exposure } = settings, live = mode === 'live';
      return { offering: stage === 'offer', dropping, pastes: canPaste(), picking: stage === 'pick', adjusts: stage === 'pick' || stage === 'camera', filming: stage === 'camera', imaging: stage !== 'page', again: photo !== undefined, canFilm: hasCamera(), mode, shoots: stage === 'camera' && !live, keeps: stage === 'camera' && live, boxed, tuning,
        frozen: frozen !== undefined, moving: stage === 'camera' && !frozen, auto, ...filters(), exposure, exposes: camera?.exposure !== undefined };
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
      boxed() { set({ boxed: !settings.boxed }); if (frozen) void render(); desk.changed(''); },
      freeze: () => void freeze(),
      refresh() { again(); urgent = true; desk.changed('camera.reading'); },
      tuning() { tuning = !tuning; desk.changed(''); },
      auto() {
        if (settings.auto) { set({ auto: false }); return desk.changed(''); }
        set({ auto: true });
        asking = stage === 'pick';
        void render();
        desk.changed('');
      },
      pickFilter(name) {
        picked = isKind(name) ? name : 'exposure';
        // La cuadrícula no tiene grados: tocarla ya la pone o la quita.
        if (picked === 'grid') return tune(changed(settings.tone, 'grid', { on: !settings.tone.some(({ kind, on }) => kind === 'grid' && on) }));
        desk.changed('');
      },
      filter() { const filter = settings.tone.find(({ kind }) => kind === picked); if (filter) tune(changed(settings.tone, filter.kind, { on: !filter.on })); },
      level(_, percent) {
        if (picked === 'exposure') return;
        const [from, to] = RANGES[picked];
        tune(changed(settings.tone, picked, { value: from + (Number(percent) / 100) * (to - from), on: true }));
      },
      sort(by) {
        if (picked === 'exposure') return;
        tune(moved(settings.tone, picked, by === '1' ? 1 : -1));
        root.querySelector('.ink-chip [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      },
      plain() { camera?.expose(0); set({ exposure: 0 }); tune(plainTone); },
      expose(_, value) { set({ exposure: Number(value) }); camera?.expose(settings.exposure); },
      snap: () => void snap(),
      keep() { go('page'); desk.keep(); },
    },
    dispose() {
      disposed = true;
      closeCamera();
      darkroom.dispose();
      resized.disconnect();
      stopFocus();
      stopIntake();
      stop.abort();
      chooser.dispose();
      photo?.close();
    },
  };
}
