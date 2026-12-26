import type { Mount, Scene } from '@/core/contracts';
import { persist, restore } from '@/core/persist';
import { createStore } from '@/core/store';
import { bindActions, bindView, isEditing } from '@/ui/hyper';
import { codecs } from './codecs';
import { blankRow, initialState, reduce, type Action, type State } from './engine';
import { bindGestures } from './gestures';
import { draw } from './math';
import { createPainter } from './painter';
import type { Special } from './special';
import { typeset } from './typeset';
import { decimalsOf, describeSpecial, itemsOf, nearest, present, sliderRange, tracePoint, withPoint, withValue } from './view-model';
import { initialWindow, pan, toPixel, toWorld, zoom, type Point } from './window';

/** A cuántos píxeles se considera que se señala algo. */
const REACH = 24;

const mount: Mount = (root, { storage, i18n, graphics, sheets }) => {
  const host = root.querySelector<HTMLElement>('.graph-plot')!;
  const store = createStore<State, Action>({ ...initialState, ...restore<State>(storage, codecs) }, reduce);
  const patch = bindView(root);
  const painter = createPainter(host, root.querySelector<HTMLElement>('.graph-labels')!, i18n);
  const fields = [...root.querySelectorAll<HTMLInputElement>('.graph-text')];
  const maths = [...root.querySelectorAll<HTMLElement>('.graph-math')];
  const composed: string[] = [];
  const sliders = [...root.querySelectorAll<HTMLInputElement>('.graph-slider')];
  const send = store.dispatch;
  const size = () => ({ width: host.clientWidth, height: host.clientHeight });

  let scene: Scene | undefined;
  let selected: number | null = null;
  /** Lo que se está leyendo: un punto cualquiera de la curva elegida o uno notable. */
  let reading: { x: number } | Special | null = null;
  let panel = storage.get('panel') !== false;
  let full = false;
  let frame = 0;
  let disposed = false;

  function readout(): (Point & { text: string }) | null {
    if (!reading || selected === null) return null;
    if ('kind' in reading) return { x: reading.x, y: reading.y, text: describeSpecial(store.state, reading, i18n) };
    return tracePoint(store.state, selected, reading.x, i18n);
  }

  function render(): void {
    itemsOf(store.state).forEach((item, i) => {
      if (item.kind !== 'value' || !item.slider) return;
      const { bound, step } = sliderRange(item.value);
      Object.assign(sliders[i]!, { min: String(-bound), max: String(bound), step: String(step) });
    });
    store.state.slots.forEach((slot, i) => {
      const text = slot?.text ?? '';
      if (composed[i] === text) return;
      composed[i] = text;
      const formula = typeset(text);
      maths[i]!.replaceChildren(...(formula ? [draw(formula)] : []));
    });
    const mode = full ? 'full' : panel ? 'panel' : 'plain';
    patch({ ...present(store.state, i18n), reading: readout()?.text ?? '', panel, full, mode });
    // Varios movimientos entre dos fotogramas se dibujan una vez.
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      scene?.redraw();
    });
  }

  function select(index: number | null, next: typeof reading = null): void {
    selected = index;
    reading = next;
    render();
  }

  /** Lee la curva que haya bajo el puntero. Un punto notable cercano atrae. */
  function point(px: number, py: number): void {
    const { state } = store;
    const special = painter.specialsOf(state, selected, size()).find(({ x, y }) => {
      const at = toPixel(state.window, size(), x, y);
      return Math.hypot(at.x - px, at.y - py) < REACH / 1.5;
    });
    if (special) return select(selected, special);
    const { x, y } = toWorld(state.window, size(), px, py);
    const index = nearest(state, x, y, REACH);
    select(index, index === null ? null : { x });
  }

  /** Punto que se puede arrastrar bajo el dedo. */
  function grab(px: number, py: number): ((x: number, y: number) => void) | null {
    const { slots, window } = store.state;
    const index = itemsOf(store.state).findIndex((item, i) => {
      if (item.kind !== 'point' || !item.free || !slots[i]!.visible) return false;
      const at = toPixel(window, size(), item.x, item.y);
      return Math.hypot(at.x - px, at.y - py) < REACH;
    });
    if (index < 0) return null;
    return (toX, toY) => {
      const to = toWorld(window, size(), toX, toY);
      send({ type: 'edit', index, text: withPoint(store.state.slots[index]!.text, to.x, to.y, decimalsOf(window)) });
    };
  }

  const move = (dx: number, dy: number): void => send({ type: 'window', window: pan(store.state.window, dx, dy) });
  const scale = (factor: number, px = host.clientWidth / 2, py = host.clientHeight / 2): void =>
    send({ type: 'window', window: zoom(store.state.window, size(), px, py, factor) });

  /** Llena la app siempre y, donde el sistema deja, también la pantalla. */
  function setFull(next: boolean): void {
    if (full === next) return;
    full = next;
    render();
    if (full) void document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) void document.exitFullscreen();
  }

  function addRow(): void {
    send({ type: 'add' });
    fields[blankRow(store.state)]?.focus();
  }

  const stopActions = bindActions(root, {
    text: (i, text) => send({ type: 'edit', index: Number(i), text }),
    slide: (i, value) => send({ type: 'edit', index: Number(i), text: withValue(store.state.slots[Number(i)]!.text, Number(value)) }),
    toggle: (i) => send({ type: 'toggle', index: Number(i) }),
    remove(i) {
      send({ type: 'remove', index: Number(i) });
      if (selected === Number(i)) select(null);
    },
    create(i) {
      const item = itemsOf(store.state)[Number(i)]!;
      if (item.kind === 'error') send({ type: 'create', name: item.name });
    },
    add: addRow,
    keep(i) {
      const index = Number(i);
      const name = present(store.state, i18n)[`name${index}`];
      sheets.add({ expression: [name, store.state.slots[index]!.text.trim()].filter(Boolean).join(' '), result: '' });
    },
    insert(text) {
      const field = fields.find((each) => each === document.activeElement) ?? fields[selected ?? blankRow(store.state)] ?? fields[0]!;
      field.focus();
      field.setRangeText(text, field.selectionStart!, field.selectionEnd!, 'end');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    },
    zoom: (direction) => scale(direction === 'in' ? 1.5 : 1 / 1.5),
    full: () => setFull(!full),
    panel() {
      panel = !panel;
      storage.set('panel', panel);
      render();
    },
    reset: () => send({ type: 'window', window: initialWindow }),
  });

  const stopGestures = bindGestures(host, { move, scale, tap: point, hover: point, leave: () => select(selected), grab });

  const listeners = new AbortController();
  root.addEventListener('focusin', (event) => {
    const index = fields.indexOf(event.target as HTMLInputElement);
    if (index >= 0) select(index); // como en GeoGebra: al entrar en una fila se marcan sus puntos
  }, listeners);
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && fields.includes(event.target as HTMLInputElement)) addRow();
  }, listeners);
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) setFull(false); // se salió con Escape o con un gesto del sistema
  }, listeners);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setFull(false);
    const step = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[event.key];
    if (!step || isEditing() || document.querySelector(':popover-open:not(.toast)')) return;
    event.preventDefault();
    move(step[0]!, step[1]!);
  }, listeners);

  const theme = new MutationObserver(() => {
    painter.forgetColors();
    render();
  });
  theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });

  const subscriptions = [persist(store, storage, codecs), store.subscribe(render), i18n.subscribe(render)];
  render();
  void graphics.scene(host, (surface, width, height) => {
    painter.paint(surface, { width, height }, store.state, selected, readout());
  }).then((created) => {
    if (disposed) created.dispose(); // se cambió de calculadora mientras cargaba
    else scene = created;
  });

  return () => {
    disposed = true;
    if (document.fullscreenElement) void document.exitFullscreen();
    cancelAnimationFrame(frame);
    for (const unsubscribe of subscriptions) unsubscribe();
    stopActions();
    stopGestures();
    listeners.abort();
    theme.disconnect();
    scene?.dispose();
  };
};

export default mount;
