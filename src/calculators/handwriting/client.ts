import type { Calculation, Mount, Replace, Rgba, Scene } from '@/core/contracts';
import { persist, restore } from '@/core/persist';
import { createStore } from '@/core/store';
import { bindActions, bindView } from '@/ui/hyper';
import { draw, settle } from '@/ui/math';
import { packBox } from '@/ui/math-pack';
import { lookCloser } from './closer';
import { pageCodec } from './codecs';
import { initialState, reduce, type Page, type State } from './engine';
import { frameOf, type Stroke } from './ink';
import { createLens, type Notice } from './lens';
import modelUrl from './model/symbols.bin?url';
import { readModel } from './network';
import { bindPen } from './pen';
import { placed } from './photo';
import { createReader } from './reader';
import { blank, fromImage, fromStrokes, fromText, type Reading } from './reading';
import { spansOf } from './spans';
import { choicesFor, isDoubtful } from './view-model';
import type { Token } from './vision';
import { createWatcher } from './watcher';

const THICKNESS = 3;
const NOTE = 50_000;
const codecs = { page: pageCodec };
/** Hasta dónde vale tocar cerca de un símbolo. */
const NEAR = 24;

const colorOf = (host: HTMLElement, name: string): Rgba => {
  const n = parseInt(getComputedStyle(host).getPropertyValue(`--${name}`).trim().slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
};

const mount: Mount = (root, { storage, graphics, i18n, sheets }) => {
  const store = createStore<State, Parameters<typeof reduce>[1]>({ ...initialState, ...restore<State>(storage, codecs) }, reduce);
  const host = root.querySelector<HTMLElement>('.ink-canvas')!;
  const formula = root.querySelector<HTMLElement>('.ink-formula')!;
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
  /** Si se está escribiendo el LaTeX. */
  let typing = false;
  /** Lo último leído en vivo con la cámara. */
  let filmed: { strokes: readonly Stroke[]; tokens: readonly Token[]; picture: Blob } | undefined;
  /** La imagen de la que salieron esos trazos, y la nota donde ya están guardados. */
  let origin: { strokes: ReadonlySet<Stroke>; picture: Blob } | undefined, kept: { strokes: ReadonlySet<Stroke>; replace: Replace } | undefined;
  /** Clave del aviso, para que cambie con el idioma. */
  let status: '' | 'loading' | 'load.failed' | 'copied' | 'copy.failed' | Notice = 'loading';
  /** Si lo guardado se escribió en una pantalla mayor, se ve más pequeño en vez de cortado. */
  let scale = 1;

  function paint(): void {
    const { page, past } = store.state;
    const filled = page.strokes.length > 0;
    update({
      ...lens.view, empty: !filled && !live && !lens.open, filled: filled && !lens.open, readable: Boolean(reading.latex) && (filled || lens.open), canUndo: past.length > 0 && !lens.open, choosing: chosen !== undefined, typing: typing && filled && !lens.open, editable: filled && !lens.open, latex: store.state.page.typed ?? reading.latex,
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

  /** Una línea larga, tramo a tramo. */
  async function lookAlong(spans: readonly (readonly Stroke[])[], look: (strokes: readonly Stroke[]) => Promise<readonly Token[] | null>): Promise<readonly Token[] | null> {
    const tokens: Token[] = [];
    for (const span of spans) {
      const part = await look(span);
      if (!part) return null;
      tokens.push(...part);
    }
    return tokens;
  }

  async function readPage(): Promise<void> {
    if (lens.open) return; // debajo de la foto o la cámara no se lee
    const { page } = store.state;
    if (!page.strokes.length) {
      typing = false;
      return display(blank);
    }
    if (page.typed !== undefined) return display(fromText(page.typed));
    // Sin el orden de escritura, el lector de trazos no sirve: se espera al otro.
    if (page.photo && !watcher.ready) {
      display(blank);
      status = watcher.failed ? 'load.failed' : 'photo.reading';
      return paint();
    }
    if (!watcher.ready) return display(read ? fromStrokes(read(page)) : blank);
    if (looked?.strokes !== page.strokes) {
      const fresh = (): boolean => !disposed && !lens.open && store.state.page.strokes === page.strokes;
      const look = async (strokes: readonly Stroke[]): Promise<readonly Token[] | null> => (fresh() ? watcher.read(strokes) : null);
      const spans = spansOf(page.strokes), first = await lookAlong(spans, look);
      const tokens = first && read && !page.photo && spans.length === 1 ? await lookCloser(first, page.strokes, read({ ...page, fixes: [] }).row, look) : first;
      if (!fresh() || !tokens) return; // ya se está leyendo algo más nuevo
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
    if (store.state.page.typed !== undefined) void readPage();
    else readSoon();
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

  /** Lo que cabe en una nota: con más, se guarda solo el LaTeX. */
  const fits = (data: unknown): boolean => JSON.stringify(data).length <= NOTE;

  /** Guarda en las hojas lo leído, con sus trazos para volver a abrirlo. */
  function save(): void {
    if (!reading.latex || !reading.box) return;
    const page: Page = lens.open && filmed ? { strokes: placed(filmed.strokes, host.clientWidth, host.clientHeight), fixes: [], photo: true } : store.state.page;
    const data = pageCodec.encode(page), filming = lens.open && filmed;
    // Si se ha escrito algo más, la imagen ya no enseña lo mismo.
    const picture = filming ? filming.picture : origin && page.strokes.every((stroke) => origin!.strokes.has(stroke)) ? origin.picture : undefined;
    const calculation: Calculation = { expression: reading.latex, result: '', formula: packBox(reading.box), ...(page.typed !== undefined && { exact: true }), ...(fits(data) && { data }), ...(picture && { image: picture }) };
    // Lo mismo, corregido: se cambia su nota en vez de añadir otra.
    if (!filming && kept && page.strokes.some((stroke) => kept!.strokes.has(stroke)) && kept.replace(calculation)) return;
    const replace = sheets.add(calculation);
    if (replace && !filming) kept = { strokes: new Set(page.strokes), replace };
  }
  const lens = createLens(root, storage, {
    strokesOf: (gray) => watcher.strokes(gray),
    write(strokes, picture) {
      store.dispatch({ type: 'photo', strokes: placed(strokes, host.clientWidth, host.clientHeight) });
      origin = { strokes: new Set(store.state.page.strokes), picture };
      status = 'photo.reading';
      paint();
    },
    async follow(strokes, picture) {
      const tokens = watcher.ready ? await lookAlong(spansOf(strokes), (span) => watcher.read(span)) : null;
      if (disposed || !lens.open || !tokens?.length) return false;
      filmed = { strokes, tokens, picture };
      display(fromImage(tokens, undefined));
      return true;
    },
    keep() {
      if (!filmed) return;
      store.dispatch({ type: 'photo', strokes: placed(filmed.strokes, host.clientWidth, host.clientHeight) });
      const { strokes } = store.state.page;
      looked = { strokes, tokens: filmed.tokens };
      origin = { strokes: new Set(strokes), picture: filmed.picture };
    },
    changed(notice, closed) {
      status = notice;
      if (closed) {
        display(blank);
        void readPage();
      } else paint();
    },
  });

  const stopActions = bindActions(root, {
    ...lens.actions,
    undo: () => store.dispatch({ type: 'undo' }),
    clear: () => store.dispatch({ type: 'clear' }),
    copy: () => void copy(),
    typing() {
      typing = !typing;
      chosen = undefined;
      show();
      paint();
      if (typing) root.querySelector<HTMLElement>('.ink-latex')!.focus();
    },
    type: (_, text) => store.dispatch({ type: 'type', text }),
    save,
    choose(index) {
      if (store.state.page.typed !== undefined) return; // ya está escrita a mano
      if (lens.open) return; // en vivo la fórmula cambia sola: se corrige ya en la hoja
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

  // Al final: si la app se abrió desde una nota, se llama ya.
  const stopOpening = sheets.onOpen((data, replace) => {
    const page = pageCodec.decode(data);
    if (!page?.strokes.length) return;
    if (lens.open) lens.actions['leave']!('', '');
    store.dispatch({ type: 'open', page });
    kept = { strokes: new Set(page.strokes), replace };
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
    lens.dispose();
    stopOpening();
    stop.abort();
    stopPen();
    stopActions();
    stopLanguage();
    scene?.dispose();
  };
};

export default mount;
