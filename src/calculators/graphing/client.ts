import type { KeyValueStore, Mount, Scene } from '@/core/contracts';
import { persist, restore } from '@/core/persist';
import { createStore } from '@/core/store';
import { confirm } from '@/ui/confirm';
import { bindActions, bindView, isCovered, isEditing } from '@/ui/hyper';
import { draw, type Box } from '@/ui/math';
import { codecs } from './codecs';
import { dependentsOf } from './document';
import { erase, nearestStop, nextStop, step, type, wholeParts, type Edit } from './edit';
import { blankRow, initialState, reduce, type Action, type State } from './engine';
import { bindGestures } from './gestures';
import { caretAt, indexAt } from './math';
import { createPainter } from './painter';
import { decodeScene, encodeScene } from './scene';
import { readNumber, type TextSetting, type Toggle } from './settings';
import { advance, sliderFor, snap, withLimit, type Run, type Slider } from './slider';
import type { Special } from './special';
import { typeset } from './typeset';
import { decimalsOf, describeSpecial, formatNumber, itemsOf, nearest, present, tracePoint, withPoint, withValue } from './view-model';
import { initialWindow, pan, rangeOf, toPixel, toWorld, withRange, zoom, type Axis, type Point } from './window';

/** Teclas físicas que abren una estructura, igual que las del panel. */
const STRUCTURES: Readonly<Record<string, string>> = { '(': '(_)', '/': '/(_)', '^': '^(_)', '|': '|_|', ')': ')' };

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
  /** La fórmula de cada fila; null si está vacía o no se entiende, y entonces se ve el texto. */
  const boxes: (Box | null)[] = [];
  /** Extremo fijo de la selección mientras se amplía. */
  let anchor = 0;
  const sliders = [...root.querySelectorAll<HTMLInputElement>('.graph-slider')];
  const ranges = [...root.querySelectorAll<HTMLInputElement>('[data-range]')];
  const limits = [...root.querySelectorAll<HTMLInputElement>('[data-limit]')];
  const send = store.dispatch;
  const size = () => ({ width: host.clientWidth, height: host.clientHeight });

  /** Variables en marcha, por fila. */
  const playing = new Map<number, Run>();
  const openLimits = new Set<number>();
  /** Lo que falta por guardar: durante la animación cambia en cada fotograma. */
  const unsaved = new Map<string, unknown>();
  const saving: KeyValueStore = {
    get: storage.get,
    set: (key, value) => (playing.size ? Boolean(unsaved.set(key, value)) : storage.set(key, value)),
  };
  function save(): void {
    for (const [key, value] of unsaved) storage.set(key, value);
    unsaved.clear();
  }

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

  /** Los extremos de cada eje siguen a la gráfica, salvo el que se está escribiendo. */
  function showRanges(): void {
    for (const input of ranges) {
      if (input === document.activeElement) continue;
      const [axis, end] = input.dataset['range']!.split(':') as [Axis, 'min' | 'max'];
      const unit = axis === 'x' ? store.state.window.ux : store.state.window.uy;
      input.value = formatNumber(Number(rangeOf(store.state.window, size(), axis)[end].toFixed(decimalsOf(unit))), i18n.t('point'));
    }
  }

  function setRange(input: HTMLInputElement): void {
    const [axis, end] = input.dataset['range']!.split(':') as [Axis, 'min' | 'max'];
    const value = readNumber(input.value);
    const range = { ...rangeOf(store.state.window, size(), axis), ...(value !== null && { [end]: value }) };
    const window = value === null ? null : withRange(store.state.window, size(), axis, range.min, range.max);
    if (window) send({ type: 'window', window });
    input.blur(); // si no valía, vuelve a verse el que hay
    showRanges();
  }

  function sliderOf(index: number): Slider | null {
    const item = itemsOf(store.state)[index]!;
    return item.kind === 'value' && item.slider ? sliderFor(store.state.slots[index]!.slider, item.value) : null;
  }

  const setValue = (index: number, value: number): void => {
    const { text } = store.state.slots[index]!;
    const next = withValue(text, value);
    if (next !== text) send({ type: 'edit', index, text: next });
  };

  function setLimit(input: HTMLInputElement): void {
    const [index, part] = input.dataset['limit']!.split(':') as [string, keyof Slider];
    const i = Number(index);
    const [slider, value] = [sliderOf(i), readNumber(input.value)];
    const next = slider && value !== null && withLimit(slider, part, value);
    if (next) {
      const { value: now } = itemsOf(store.state)[i] as { value: number };
      const inside = Math.min(next.max, Math.max(next.min, now));
      if (inside !== now) setValue(i, inside); // antes que los límites: si no, se ampliarían para abarcarlo
      send({ type: 'slider', index: i, slider: next });
    }
    input.blur(); // si no valía, vuelve a verse el que hay
    render();
  }

  let last = 0;
  let timer = 0;
  function tick(now: number): void {
    const seconds = (now - last) / 1000;
    last = now;
    for (const [index, run] of [...playing]) {
      const slider = sliderOf(index);
      if (!slider) continue;
      const next = advance(run, slider, seconds);
      playing.set(index, next);
      setValue(index, snap(next.value, slider));
    }
    timer = playing.size ? requestAnimationFrame(tick) : 0;
    if (!timer) save();
  }

  function pause(index: number): void {
    if (!playing.delete(index)) return;
    if (!playing.size) save();
    render();
  }

  function play(index: number): void {
    const slider = sliderOf(index);
    const item = itemsOf(store.state)[index]!;
    if (!slider || item.kind !== 'value') return;
    send({ type: 'slider', index, slider }); // fija los límites: los automáticos dependen del valor
    playing.set(index, { value: item.value, direction: item.value >= slider.max ? -1 : 1 });
    if (!timer) {
      last = performance.now();
      timer = requestAnimationFrame(tick);
    }
    render();
  }

  function render(): void {
    fields.forEach((_, i) => {
      const slider = sliderOf(i);
      if (!slider) {
        playing.delete(i); // ya no es una variable
        openLimits.delete(i);
        return;
      }
      Object.assign(sliders[i]!, { min: String(slider.min), max: String(slider.max), step: String(slider.step) });
    });
    for (const input of limits) {
      const [index, part] = input.dataset['limit']!.split(':') as [string, keyof Slider];
      const slider = sliderOf(Number(index));
      if (slider && input !== document.activeElement) input.value = formatNumber(slider[part], i18n.t('point'));
    }
    store.state.slots.forEach((slot, i) => {
      const text = slot?.text ?? '';
      if (composed[i] === text) return;
      composed[i] = text;
      const formula = (boxes[i] = typeset(text));
      maths[i]!.replaceChildren(...(formula ? [draw(formula)] : []));
    });
    if (!store.state.slots[active]) active = store.state.slots.findIndex(Boolean);
    const mode = full ? 'full' : panel ? 'panel' : 'plain';
    patch({ ...present(store.state, i18n), reading: readout()?.text ?? '', panel, full, mode, tab, upper, all,
      rows: all ? 'all' : 'one',
      count: String(store.state.slots.filter(Boolean).length),
      ...Object.fromEntries(fields.flatMap((_, i) => [[`active${i}`, i === active], [`playing${i}`, playing.has(i)], [`limits${i}`, openLimits.has(i)]])),
    });
    // Varios movimientos entre dos fotogramas se dibujan una vez.
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      scene?.redraw();
      showRanges();
    });
  }

  const caret = document.createElement('i');
  caret.className = 'math-caret';

  /** Pinta en la fórmula el cursor o la selección del campo que se está editando. */
  function showCaret(): void {
    let shown = false;
    maths.forEach((math, i) => {
      for (const part of math.querySelectorAll('.math-selected')) part.classList.remove('math-selected');
      const field = fields[i]!;
      if (!math.firstElementChild || field !== document.activeElement) return;
      const [start, end] = [field.selectionStart!, field.selectionEnd!];
      if (start !== end) {
        for (const part of math.querySelectorAll<HTMLElement>('[data-from]')) {
          const [from, to] = [Number(part.dataset['from']), Number(part.dataset['to'])];
          if (from >= start && to <= end && !part.parentElement!.closest('.math-selected')) part.classList.add('math-selected');
        }
        return;
      }
      const at = caretAt(math, start);
      if (!at) return;
      const { left, top, width } = math.getBoundingClientRect();
      Object.assign(caret.style, { left: `${at.x - left + math.scrollLeft}px`, top: `${at.top - top}px`, height: `${at.height}px` });
      if (caret.parentElement !== math) math.append(caret); // siempre el mismo: recrearlo en cada aviso parpadea
      shown = true;
      if (at.x > left + width - 8 || at.x < left + 8) math.scrollLeft += at.x - left - width / 2;
    });
    if (!shown) caret.remove();
  }

  /** Lleva la selección de la fila hasta `focus`, sin partir ninguna estructura. */
  function extend(index: number, focus: number): void {
    const [start, end] = wholeParts(boxes[index]!, anchor, focus);
    fields[index]!.setSelectionRange(start, end, focus < anchor ? 'backward' : 'forward');
    showCaret();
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
      send({ type: 'edit', index, text: withPoint(store.state.slots[index]!.text, to.x, to.y, window) });
    };
  }

  /** Una fila como se lee: `f(x) = x^2`, aunque el nombre sea automático. */
  const rowText = (index: number): string =>
    [present(store.state, i18n)[`name${index}`], store.state.slots[index]!.text.trim()].filter(Boolean).join(' ');

  /** Lo último guardado o abierto: si no ha cambiado nada, sustituirlo no pierde trabajo. */
  let kept = '';
  const fingerprint = (): string => JSON.stringify(encodeScene(store.state));

  function saveScene(): void {
    const rows = store.state.slots.flatMap((slot, i) => (slot?.text.trim() ? [rowText(i)] : []));
    sheets.add({ expression: rows.join('\n'), result: '', data: encodeScene(store.state) });
    kept = fingerprint();
  }

  async function openScene(data: unknown): Promise<void> {
    const scene = decodeScene(data);
    if (!scene) return;
    const unsavedWork = store.state.slots.some((slot) => slot?.text.trim()) && ![kept, JSON.stringify(encodeScene(scene))].includes(fingerprint());
    if (unsavedWork && !await confirm(root.querySelector<HTMLDialogElement>('#graph-confirm-open')!, i18n.t('scene.body'))) return;
    playing.clear();
    openLimits.clear();
    all = true; // que se vea lo que trae
    select(null);
    send({ type: 'open', scene });
    save();
    kept = fingerprint();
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
  function change(apply: (edit: Edit, box: Box | null) => Edit): void {
    pause(active);
    const field = fields[active]!;
    if (field !== document.activeElement) field.focus();
    const { text, start, end } = apply({ text: field.value, start: field.selectionStart!, end: field.selectionEnd! }, boxes[active] ?? null);
    if (text !== field.value) send({ type: 'edit', index: active, text });
    field.setSelectionRange(start, end);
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
    text(i, text) {
      pause(Number(i)); // quien escribe manda
      send({ type: 'edit', index: Number(i), text });
    },
    play: (i) => (playing.has(Number(i)) ? pause(Number(i)) : play(Number(i))),
    limits(i) {
      if (!openLimits.delete(Number(i))) openLimits.add(Number(i));
      render();
    },
    slide(i, value) {
      const index = Number(i);
      pause(index);
      const slider = sliderOf(index);
      if (slider && !store.state.slots[index]!.slider) send({ type: 'slider', index, slider }); // que no cambien al arrastrar
      setValue(index, Number(value));
    },
    toggle: (i) => send({ type: 'toggle', index: Number(i) }),
    async remove(i) {
      const index = Number(i);
      const lost = dependentsOf(store.state.slots, index);
      const rows = lost.map(rowText).join('\n');
      if (lost.length && !await confirm(root.querySelector<HTMLDialogElement>('#graph-confirm-remove')!, i18n.t('remove.body', { rows }))) return;
      for (const each of [index, ...lost]) pause(each);
      if (selected !== null && [index, ...lost].includes(selected)) select(null);
      send({ type: 'remove', index });
    },
    create(i) {
      const item = itemsOf(store.state)[Number(i)]!;
      if (item.kind !== 'error') return;
      send({ type: 'create', name: item.name });
      showRows(true); // para que se vea su deslizador
    },
    add: addRow,
    keep(i) {
      sheets.add({ expression: rowText(Number(i)), result: '' });
    },
    list: () => showRows(!all),
    tab(id) {
      tab = id;
      storage.set('tab', tab);
      showRows(false);
    },
    type(key) {
      change((edit, box) => type(edit, upper ? key.toUpperCase() : key, box));
      upper = false;
      render();
    },
    press(key) {
      if (key === 'enter') return addRow();
      if (key === 'shift') upper = !upper;
      else change((edit, box) => (key === 'erase' ? erase(edit, box) : step(edit, key === 'left' ? -1 : 1, box)));
      render();
    },
    zoom: (direction) => scale(direction === 'in' ? 1.5 : 1 / 1.5),
    switch: (name) => send({ type: 'switch', name: name as Toggle }),
    thickness: (_, value) => send({ type: 'thickness', value: Number(value) }),
    name: (name, text) => send({ type: 'name', name: name as TextSetting, text }),
    unit(arg) {
      const [axis, unit] = arg.split(':') as ['X' | 'Y', string];
      send({ type: 'name', name: `unit${axis}`, text: unit === '1' ? '' : unit });
    },
    defaults: () => send({ type: 'defaults' }),
    save: saveScene,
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
  // Tocar la fórmula pone el cursor; arrastrar selecciona.
  for (const [i, math] of maths.entries()) {
    const indexOf = (event: PointerEvent): number =>
      nearestStop(fields[i]!.value, boxes[i]!, indexAt(math.firstElementChild as HTMLElement, event.clientX, event.clientY));
    let dragging = false;
    math.addEventListener('mousedown', (event) => event.preventDefault(), listeners); // el foco es del campo
    math.addEventListener('pointerdown', (event) => {
      if (!boxes[i] || event.button !== 0) return;
      anchor = indexOf(event);
      fields[i]!.focus();
      math.setPointerCapture(event.pointerId);
      dragging = true;
      extend(i, anchor);
    }, listeners);
    math.addEventListener('pointermove', (event) => {
      if (dragging) extend(i, indexOf(event));
    }, listeners);
    for (const type of ['pointerup', 'pointercancel'] as const) math.addEventListener(type, () => (dragging = false), listeners);
  }
  // No todos los navegadores avisan con `selectionchange` dentro de un campo.
  document.addEventListener('selectionchange', showCaret, listeners);
  for (const type of ['keyup', 'input', 'focusin', 'focusout']) root.addEventListener(type, () => queueMicrotask(showCaret), listeners);
  for (const [inputs, commit] of [[ranges, setRange], [limits, setLimit]] as const) {
    for (const input of inputs) {
      input.addEventListener('change', () => commit(input), listeners);
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') commit(input);
      }, listeners);
    }
  }
  document.addEventListener('visibilitychange', save, listeners); // el sistema puede cerrar la app sin avisar
  // El teclado físico edita con las mismas reglas que el panel.
  root.addEventListener('keydown', (event) => {
    const { key } = event;
    const index = fields.indexOf(event.target as HTMLInputElement);
    const box = boxes[index] ?? null;
    if (index < 0 || (event.ctrlKey && !event.altKey) || event.metaKey) return;
    if (!box && fields[index]!.value.trim()) return; // sin fórmula se edita el texto, como en cualquier campo
    const by = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
    if (by && event.shiftKey) {
      const { selectionStart, selectionEnd, selectionDirection, value } = fields[index]!;
      const focus = selectionDirection === 'backward' ? selectionStart! : selectionEnd!;
      if (selectionStart === selectionEnd) anchor = focus;
      extend(index, nextStop(value, box, focus, by));
    } else if (by) change((edit) => step(edit, by, box));
    else if (key === 'Backspace') change((edit) => erase(edit, box));
    else if (key === 'Delete') change((edit) => (edit.start === edit.end ? erase(step(edit, 1, box), box) : erase(edit, box)));
    else if (STRUCTURES[key]) change((edit) => type(edit, STRUCTURES[key]!, box));
    else return;
    event.preventDefault();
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
    if (!step || isEditing() || isCovered()) return;
    event.preventDefault();
    move(step[0]!, step[1]!);
  }, listeners);

  const theme = new MutationObserver(() => {
    painter.forgetColors();
    render();
  });
  theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });

  const subscriptions = [persist(store, saving, codecs), store.subscribe(render), i18n.subscribe(render)];
  render();
  const stopOpening = sheets.onOpen((data) => void openScene(data));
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
    cancelAnimationFrame(timer);
    save();
    for (const unsubscribe of subscriptions) unsubscribe();
    stopOpening();
    stopActions();
    stopGestures();
    listeners.abort();
    theme.disconnect();
    scene?.dispose();
  };
};

export default mount;
