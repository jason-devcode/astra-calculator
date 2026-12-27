import type { Mount, Rgba, Scene } from '@/core/contracts';
import { persist, restore } from '@/core/persist';
import { createStore } from '@/core/store';
import { bindActions, bindView } from '@/ui/hyper';
import { draw } from '@/ui/math';
import { pageCodec } from './codecs';
import { initialState, reduce, type State } from './engine';
import { frameOf, type Stroke } from './ink';
import { boxOf, latexOf } from './latex';
import modelUrl from './model/symbols.bin?url';
import { readModel } from './network';
import { bindPen } from './pen';
import { createReader, type Reading } from './reader';
import type { Found } from './segment';
import { choicesFor, isDoubtful } from './view-model';

const THICKNESS = 3;
const codecs = { page: pageCodec };
const blank: Reading = { row: [], glyphs: [] };

const colorOf = (host: HTMLElement, name: string): Rgba => {
  const n = parseInt(getComputedStyle(host).getPropertyValue(`--${name}`).trim().slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
};

const mount: Mount = (root, { storage, graphics, i18n }) => {
  const store = createStore<State, Parameters<typeof reduce>[1]>({ ...initialState, ...restore<State>(storage, codecs) }, reduce);
  const host = root.querySelector<HTMLElement>('.ink-canvas')!;
  const formula = root.querySelector<HTMLElement>('.ink-formula')!;
  const update = bindView(root);
  let disposed = false;
  let scene: Scene | undefined;
  let live: Stroke | null = null;
  let read: ReturnType<typeof createReader> | undefined;
  let reading = blank;
  /** Símbolo que se está corrigiendo. */
  let chosen: Found | undefined;
  /** Clave del aviso, para que cambie con el idioma. */
  let status: '' | 'loading' | 'load.failed' | 'copied' | 'copy.failed' = 'loading';
  /** Si lo guardado se escribió en una pantalla mayor, se ve más pequeño en vez de cortado. */
  let scale = 1;

  function paint(): void {
    const { page, past } = store.state;
    const filled = page.strokes.length > 0;
    update({
      empty: !filled && !live, filled, canUndo: past.length > 0, choosing: chosen !== undefined,
      choices: chosen ? choicesFor(chosen) : none, status: status && i18n.t(status),
    });
  }
  const none: readonly never[] = [];

  /** Cada símbolo es un botón: tocarlo ofrece otras lecturas. */
  function show(): void {
    const content = reading.row.length ? [draw(boxOf(reading.row, (glyph) => reading.glyphs.indexOf(glyph as Found)))] : [];
    for (const part of content.flatMap((element) => [...element.querySelectorAll<HTMLElement>('.math-text')])) {
      const glyph = reading.glyphs[Number(part.dataset['from'])]!;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = part.className;
      button.textContent = part.textContent;
      button.dataset['do'] = `choose:${part.dataset['from']}`;
      button.dataset['doubt'] = String(isDoubtful(glyph));
      button.setAttribute('aria-pressed', String(glyph === chosen));
      part.replaceWith(button);
    }
    formula.replaceChildren(...content);
  }

  function readPage(): void {
    chosen = undefined;
    reading = read && store.state.page.strokes.length ? read(store.state.page) : blank;
    show();
    paint();
  }

  // Leer tarda más que un fotograma: primero se ve el trazo, y si ya se está escribiendo otro, se espera a que acabe.
  let waiting = 0;
  function readSoon(): void {
    clearTimeout(waiting);
    waiting = window.setTimeout(() => (live ? readSoon() : readPage()), 60);
  }

  const unsubscribe = store.subscribe(() => {
    if (status === 'copied' || status === 'copy.failed') status = '';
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
    if (!read) return;
    try {
      await navigator.clipboard.writeText(latexOf(read(store.state.page).row));
      status = 'copied';
    } catch {
      status = 'copy.failed';
    }
    if (!disposed) paint();
  }

  const stopActions = bindActions(root, {
    undo: () => store.dispatch({ type: 'undo' }),
    clear: () => store.dispatch({ type: 'clear' }),
    copy: () => void copy(),
    choose(index) {
      const glyph = reading.glyphs[Number(index)];
      chosen = glyph === chosen ? undefined : glyph;
      show();
      paint();
    },
    dismiss() {
      chosen = undefined;
      show();
      paint();
    },
    fix(label) {
      if (chosen) store.dispatch({ type: 'fix', fix: { strokes: chosen.strokes, label } });
    },
  });

  void graphics.scene(host, (surface, width, height) => {
    const { strokes } = store.state.page;
    const { right, bottom } = frameOf(strokes);
    scale = strokes.length ? Math.min(1, (width - 8) / right, (height - 8) / bottom) : 1;
    surface.clear(colorOf(host, 'digit'));
    const ink = colorOf(host, 'on-surface');
    const line = (stroke: Stroke, by: number): void => {
      const points = Float32Array.from(stroke, (value) => value * by);
      // Un toque sin mover es un punto.
      if (points.length === 2) surface.rect(points[0]! - THICKNESS / 2, points[1]! - THICKNESS / 2, THICKNESS, THICKNESS, ink);
      else surface.polyline(points, THICKNESS, ink);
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
    if (!disposed) readPage();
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
    stopPen();
    stopActions();
    stopLanguage();
    scene?.dispose();
  };
};

export default mount;
