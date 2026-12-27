import type { Mount, Rgba, Scene } from '@/core/contracts';
import { persist, restore } from '@/core/persist';
import { createStore } from '@/core/store';
import { bindActions, bindView } from '@/ui/hyper';
import { draw, settle } from '@/ui/math';
import { createChooser, type Choice } from './chooser';
import { lookCloser } from './closer';
import { pageCodec } from './codecs';
import { initialState, reduce, type State } from './engine';
import { frameOf, type Stroke } from './ink';
import modelUrl from './model/symbols.bin?url';
import { readModel } from './network';
import { bindPen } from './pen';
import { placed, strokesOf } from './photo';
import { createReader } from './reader';
import { blank, fromImage, fromStrokes, type Reading } from './reading';
import { grayOf, openPhoto } from './snapshot';
import { spansOf } from './spans';
import { choicesFor, isDoubtful } from './view-model';
import type { Token } from './vision';
import { createWatcher } from './watcher';

const THICKNESS = 3;
const codecs = { page: pageCodec };
/** Hasta dónde vale tocar cerca de un símbolo. */
const NEAR = 24;

const colorOf = (host: HTMLElement, name: string): Rgba => {
  const n = parseInt(getComputedStyle(host).getPropertyValue(`--${name}`).trim().slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
};

const mount: Mount = (root, { storage, graphics, i18n }) => {
  const store = createStore<State, Parameters<typeof reduce>[1]>({ ...initialState, ...restore<State>(storage, codecs) }, reduce);
  const host = root.querySelector<HTMLElement>('.ink-canvas')!;
  const formula = root.querySelector<HTMLElement>('.ink-formula')!;
  const picker = root.querySelector<HTMLInputElement>('input[type=file]')!;
  const update = bindView(root);
  let disposed = false;
  let scene: Scene | undefined;
  let live: Stroke | null = null;
  let read: ReturnType<typeof createReader> | undefined;
  let reading: Reading = blank;
  /** Lo último que leyó el modelo de imagen y para qué trazos: al corregir no hace falta volver a mirar. */
  let looked: { strokes: readonly Stroke[]; tokens: readonly Token[] } | undefined;
  /** Símbolo que se está corrigiendo. */
  let chosen: number | undefined;
  /** La última foto, y si se está eligiendo qué leer de ella. */
  let photo: ImageBitmap | undefined, picking = false;
  /** Clave del aviso, para que cambie con el idioma. */
  let status: '' | 'loading' | 'load.failed' | 'copied' | 'copy.failed' | 'photo.reading' | 'photo.empty' | 'photo.failed' = 'loading';
  /** Si lo guardado se escribió en una pantalla mayor, se ve más pequeño en vez de cortado. */
  let scale = 1;

  function paint(): void {
    const { page, past } = store.state;
    const filled = page.strokes.length > 0;
    update({
      empty: !filled && !live && !picking, picking, again: photo !== undefined, filled, canUndo: past.length > 0, choosing: chosen !== undefined,
      choices: chosen === undefined ? none : choicesFor(reading.options(chosen)), status: status && i18n.t(status), reader: watcher.ready ? 'image' : 'strokes',
    });
  }
  const none: readonly never[] = [];

  /** Cada símbolo es un botón: tocarlo ofrece otras lecturas. */
  function show(): void {
    const content = reading.box ? [draw(reading.box)] : [];
    for (const part of content.flatMap((element) => [...element.querySelectorAll<HTMLElement>('.math-text, .math-big, .math-upright')])) {
      const at = Number(part.dataset['from']);
      if (at < 0) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = part.className;
      button.textContent = part.textContent;
      Object.assign(button.dataset, part.dataset);
      button.dataset['do'] = `choose:${at}`;
      button.dataset['doubt'] = String(isDoubtful(reading.options(at)));
      button.setAttribute('aria-pressed', String(at === chosen));
      part.replaceWith(button);
    }
    formula.replaceChildren(...content);
    settle(formula);
  }

  function display(next: Reading): void {
    chosen = undefined;
    reading = next;
    if (status === 'photo.reading') status = '';
    show();
    paint();
  }

  async function readPage(): Promise<void> {
    const { page } = store.state;
    if (!page.strokes.length) return display(blank);
    // Sin el orden de escritura, el lector de trazos no sirve: se espera al otro.
    if (page.photo && !watcher.ready) {
      display(blank);
      status = watcher.failed ? 'load.failed' : 'photo.reading';
      return paint();
    }
    if (!watcher.ready) return display(read ? fromStrokes(read(page)) : blank);
    if (looked?.strokes !== page.strokes) {
      const fresh = (): boolean => !disposed && store.state.page.strokes === page.strokes;
      const look = async (strokes: readonly Stroke[]): Promise<readonly Token[] | null> => (fresh() ? watcher.read(strokes) : null);
      const spans = spansOf(page.strokes);
      let first: readonly Token[] | null = [];
      for (const span of spans) {
        const part = await look(span);
        first = part && first && [...first, ...part];
      }
      const tokens = first && read && !page.photo && spans.length === 1 ? await lookCloser(first, page.strokes, read({ ...page, fixes: [] }).row, look) : first;
      if (disposed || !tokens) return; // ya se está leyendo algo más nuevo
      looked = { strokes: page.strokes, tokens };
    }
    if (looked.strokes === store.state.page.strokes) display(fromImage(looked.tokens, store.state.page.said));
  }

  // Leer tarda más que un fotograma: primero se ve el trazo, y si ya se está escribiendo otro, se espera a que acabe.
  let waiting = 0;
  function readSoon(): void {
    clearTimeout(waiting);
    waiting = window.setTimeout(() => (live ? readSoon() : void readPage()), 60);
  }

  const watcher = createWatcher(() => void readPage());

  const unsubscribe = store.subscribe(() => {
    if (status !== 'loading' && status !== 'load.failed') status = '';
    chosen = undefined;
    paint();
    scene?.redraw();
    readSoon();
  });
  const stopSaving = persist(store, storage, codecs);

  const stopPen = bindPen(host, {
    move(points) {
      live = points;
      paint();
      scene?.redraw();
    },
    end(stroke) {
      live = null;
      store.dispatch({ type: 'draw', stroke: stroke.map((value) => value / scale) });
    },
  });

  async function copy(): Promise<void> {
    const { latex } = reading;
    if (!latex) return;
    try {
      await navigator.clipboard.writeText(latex);
      status = 'copied';
    } catch {
      status = 'copy.failed';
    }
    if (!disposed) paint();
  }

  /** Enseña la foto, o la quita. */
  function pick(on: boolean): void {
    picking = on;
    status = '';
    paint();
    if (on) chooser.show(photo!);
  }

  /** Pasa a la hoja lo rodeado, o todo lo escrito en la foto. */
  function take(choice?: Choice): void {
    const { scale: shrunk, left, top, ...gray } = grayOf(photo!, choice?.frame);
    const strokes = strokesOf(gray).map((stroke) => stroke.map((value, i) => value / shrunk + (i % 2 ? top : left))).filter((stroke) => !choice || choice.has(stroke));
    if (strokes.length) {
      picking = false;
      store.dispatch({ type: 'photo', strokes: placed(strokes, host.clientWidth, host.clientHeight) });
    }
    status = strokes.length ? 'photo.reading' : 'photo.empty';
    paint();
  }
  const chooser = createChooser(root.querySelector<HTMLCanvasElement>('.ink-shot')!, take);

  async function load(file: File): Promise<void> {
    try {
      const opened = await openPhoto(file);
      if (disposed) return opened.close();
      photo?.close();
      photo = opened;
      pick(true);
    } catch {
      status = 'photo.failed';
      if (!disposed) paint();
    }
  }

  const stopActions = bindActions(root, {
    photo(from) {
      picker.toggleAttribute('capture', from === 'camera');
      picker.click();
    },
    whole: () => take(),
    cancel: () => pick(false),
    again: () => pick(true),
    undo: () => store.dispatch({ type: 'undo' }),
    clear: () => store.dispatch({ type: 'clear' }),
    copy: () => void copy(),
    choose(index) {
      const at = Number(index);
      chosen = at === chosen ? undefined : at;
      show();
      paint();
    },
    dismiss() {
      chosen = undefined;
      show();
      paint();
    },
    fix(label) {
      if (chosen !== undefined) store.dispatch(reading.fix(chosen, label));
    },
  });

  // Los símbolos son pequeños: si se toca al lado de uno, vale el más cercano.
  const stop = new AbortController();
  picker.addEventListener('change', () => {
    const [file] = picker.files ?? [];
    picker.value = ''; // para poder elegir la misma otra vez
    if (file) void load(file);
  }, { signal: stop.signal });
  formula.addEventListener('click', (event) => {
    if ((event.target as Element).closest('button')) return;
    const distance = (button: Element): number => {
      const { left, right, top, bottom } = button.getBoundingClientRect();
      return Math.hypot(Math.max(left - event.clientX, 0, event.clientX - right), Math.max(top - event.clientY, 0, event.clientY - bottom));
    };
    const [near] = [...formula.querySelectorAll('button')].sort((a, b) => distance(a) - distance(b));
    if (near && distance(near) <= NEAR) near.click();
  }, { signal: stop.signal });

  void graphics.scene(host, (surface, width, height) => {
    const { strokes } = store.state.page;
    const { right, bottom } = frameOf(strokes);
    scale = strokes.length ? Math.min(1, (width - 8) / right, (height - 8) / bottom) : 1;
    surface.clear(colorOf(host, 'digit'));
    const ink = colorOf(host, 'on-surface');
    const line = (stroke: Stroke, by: number): void => {
      const thick = Math.max(THICKNESS * Math.min(by * 1.5, 1), 1); // muy reducido, un trazo grueso taparía la letra
      const points = Float32Array.from(stroke, (value) => value * by);
      // Un toque sin mover es un punto.
      if (points.length === 2) surface.rect(points[0]! - thick / 2, points[1]! - thick / 2, thick, thick, ink);
      else surface.polyline(points, thick, ink);
    };
    for (const stroke of strokes) line(stroke, scale);
    if (live) line(live, 1);
  }).then((created) => {
    if (disposed) created.dispose();
    else scene = created;
  });

  fetch(modelUrl).then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status))))).then((file) => {
    read = createReader(readModel(file));
    status = '';
  }, () => { status = 'load.failed'; }).then(() => {
    if (!disposed) void readPage();
  });

  const theme = new MutationObserver(() => scene?.redraw());
  theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  const stopLanguage = i18n.subscribe(paint);
  paint();

  return () => {
    disposed = true;
    clearTimeout(waiting);
    theme.disconnect();
    unsubscribe();
    stopSaving();
    watcher.dispose();
    chooser.dispose();
    photo?.close();
    stop.abort();
    stopPen();
    stopActions();
    stopLanguage();
    scene?.dispose();
  };
};

export default mount;
