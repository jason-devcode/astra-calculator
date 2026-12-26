import type { Mount, Scene } from '@/core/contracts';
import { persist, restore } from '@/core/persist';
import { createStore } from '@/core/store';
import { bindActions, bindView, isEditing } from '@/ui/hyper';
import { codecs } from './codecs';
import { erase, step, type, type Edit } from './edit';
import { blankRow, initialState, reduce, type Action, type State } from './engine';
import { bindGestures } from './gestures';
import { caretAt, draw, indexAt } from './math';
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
  /** Fila que se edita. En pantallas pequeñas es la única a la vista, salvo que se despliegue la lista. */
  let active = Math.max(0, store.state.slots.findIndex(Boolean));
  let all = false;
  let tab = ['numbers', 'functions', 'letters'].find((id) => id === storage.get('tab')) ?? 'numbers';
  let upper = false;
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
    if (!store.state.slots[active]) active = store.state.slots.findIndex(Boolean);
    const mode = full ? 'full' : panel ? 'panel' : 'plain';
    patch({ ...present(store.state, i18n), reading: readout()?.text ?? '', panel, full, mode, tab, upper, all,
      rows: all ? 'all' : 'one',
      count: String(store.state.slots.filter(Boolean).length),
      ...Object.fromEntries(fields.map((_, i) => [`active${i}`, i === active])),
    });
    // Varios movimientos entre dos fotogramas se dibujan una vez.
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      scene?.redraw();
    });
  }

  /** Repite dentro de la fórmula el cursor del campo que se está editando. */
  function showCaret(): void {
    maths.forEach((math, i) => {
      math.querySelector('.math-caret')?.remove();
      const field = fields[i]!;
      const formula = math.firstElementChild as HTMLElement | null;
      if (!formula || field !== document.activeElement || field.selectionStart !== field.selectionEnd) return;
      const at = caretAt(math, field.selectionStart!);
      if (!at) return;
      const caret = document.createElement('i');
      caret.className = 'math-caret';
      const { left, top, width } = math.getBoundingClientRect();
      Object.assign(caret.style, { left: `${at.x - left + math.scrollLeft}px`, top: `${at.top - top}px`, height: `${at.height}px` });
      math.append(caret);
      if (at.x > left + width - 8 || at.x < left + 8) math.scrollLeft += at.x - left - width / 2;
    });
  }

  function select(index: number | null, next: typeof reading = null): void {
    selected = index;
    if (index !== null) active = index;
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

  function showRows(next: boolean): void {
    all = next;
    if (all) (document.activeElement as HTMLElement | null)?.blur();
    render();
  }

  /** Aplica una tecla del panel al campo que se edita. */
  function change(apply: (edit: Edit) => Edit): void {
    const field = fields[active]!;
    if (field !== document.activeElement) field.focus();
    const { text, start, end } = apply({ text: field.value, start: field.selectionStart!, end: field.selectionEnd! });
    if (text !== field.value) send({ type: 'edit', index: active, text });
    field.setSelectionRange(start, end);
    field.scrollLeft = field.selectionStart === text.length ? field.scrollWidth : field.scrollLeft;
    showCaret();
  }

  function addRow(): void {
    send({ type: 'add' });
    const blank = blankRow(store.state);
    if (blank < 0) return;
    active = blank;
    all = false;
    render(); // antes de enfocar: en una pantalla pequeña aún está oculta
    fields[blank]!.focus();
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
      if (item.kind !== 'error') return;
      send({ type: 'create', name: item.name });
      showRows(true); // para que se vea su deslizador
    },
    add: addRow,
    keep(i) {
      const index = Number(i);
      const name = present(store.state, i18n)[`name${index}`];
      sheets.add({ expression: [name, store.state.slots[index]!.text.trim()].filter(Boolean).join(' '), result: '' });
    },
    list: () => showRows(!all),
    tab(id) {
      tab = id;
      storage.set('tab', tab);
      showRows(false);
    },
    type(key) {
      change((edit) => type(edit, upper ? key.toUpperCase() : key));
      upper = false;
      render();
    },
    press(key) {
      if (key === 'enter') return addRow();
      if (key === 'shift') upper = !upper;
      else change((edit) => (key === 'erase' ? erase(edit) : step(edit, key === 'left' ? -1 : 1)));
      render();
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
    if (index < 0) return;
    all = false;
    select(index); // como en GeoGebra: al entrar en una fila se marcan sus puntos
  }, listeners);
  root.addEventListener('click', (event) => {
    const math = (event.target as Element).closest<HTMLElement>('.graph-math');
    const formula = math?.firstElementChild as HTMLElement | undefined;
    if (!math || !formula) return;
    const index = indexAt(formula, event.clientX, event.clientY);
    const field = fields[maths.indexOf(math)]!;
    field.focus();
    field.setSelectionRange(index, index);
    showCaret();
  }, listeners);
  root.addEventListener('mousedown', (event) => {
    if ((event.target as Element).closest('.graph-math')) event.preventDefault(); // no quita el foco al campo
  }, listeners);
  // No todos los navegadores avisan con `selectionchange` dentro de un campo.
  document.addEventListener('selectionchange', showCaret, listeners);
  for (const type of ['keyup', 'input', 'focusin', 'focusout']) root.addEventListener(type, () => queueMicrotask(showCaret), listeners);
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
