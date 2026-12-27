import type { Calculation, Mount, Replace } from '@/core/contracts';
import { persist, restore } from '@/core/persist';
import { createStore } from '@/core/store';
import { bindActions, bindView, isEditing } from '@/ui/hyper';
import { draw, settle } from '@/ui/math';
import { packBox } from '@/ui/math-pack';
import { pageCodec, PHOTO } from './codecs';
import { emptyPage, initialState, pick, reduce, wordOf, type Page, type State } from './engine';
import { circled } from './chooser';
import { bindGestures } from './gestures';
import { boundsOf, groupsOf } from './group';
import { middleOf, type Stroke } from './ink';
import { createLens, type Notice } from './lens';
import modelUrl from './model/symbols.bin?url';
import { readModel } from './network';
import { magnet } from './magnet';
import { readPaper, type Paper } from './paper';
import { bindPen, touched, type Trail } from './pen';
import { placed } from './photo';
import { createReader } from './reader';
import { blank, fromImage, type Reading } from './reading';
import { createScribe, lookAlong } from './scribe';
import { createSketch } from './sketch';
import { choicesFor, isDoubtful } from './view-model';
import { fitted, meets, panned, plainView, readView, seen, toPaper, zoomed, type View } from './view';
import type { Token } from './vision';
import { createWatcher } from './watcher';

/** Fino, medio y grueso. */
const SIZES = [3, 5, 9];
/** Radio de la goma en la pantalla, y hasta dónde vale tocar cerca de un trazo o de un símbolo. */
const ERASER = 10, NEAR = 24;
const NOTE = 50_000;
/** Lo que amplía cada pulsación. */
const STEP = 1.25;
/** Hueco entre lo que ya hay y lo que se añade. */
const APART = 120;
const AIDS = ['none', 'loupe', 'offset'] as const;
/** Con la tinta separada, cuánto sale por encima del dedo. */
const LIFT = 56;
/** Pausa tras la que el imán coloca la expresión, en milisegundos. */
const REST = 900;
const codecs = { page: pageCodec };

const mount: Mount = (root, { storage, i18n, sheets }) => {
  const store = createStore<State, Parameters<typeof reduce>[1]>({ ...initialState, ...restore<State>(storage, codecs) }, reduce);
  const host = root.querySelector<HTMLElement>('.ink-canvas')!;
  const formula = root.querySelector<HTMLElement>('.ink-formula')!;
  const update = bindView(root);
  let disposed = false;
  /** Si hay un trazo a medias. */
  let live = false;
  let size = SIZES.find((value) => value === storage.get('size')) ?? SIZES[1]!;
  let tool: 'pen' | 'eraser' | 'hand' | 'select' = 'pen', neat = storage.get('neat') !== false;
  /** Lo que lleva tocado la goma desde que se apoyó. */
  let fading: ReadonlySet<number> = new Set();
  /** Los trazos seleccionados, y lo que se llevan arrastrados. */
  let picked: ReadonlySet<Stroke> = new Set(), drag: { x: number; y: number; dx: number; dy: number } | null = null;
  let read: ReturnType<typeof createReader> | undefined;
  let reading: Reading = blank;
  let view: View | undefined = storage.get('view') ? readView(storage.get('view')) : undefined;
  let paper = readPaper(storage.get('paper')), papering = false;
  /** Cómo se ve lo que tapa el dedo. */
  let aid = AIDS.find((name) => name === storage.get('aid')) ?? 'loupe';
  /** Las expresiones de la hoja, y un trazo de la que se está usando. */
  let groups: readonly (readonly number[])[] = [], anchor: Stroke | undefined;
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

  /** La expresión con la que se trabaja: la última escrita o tocada. */
  function current(): readonly number[] {
    const at = anchor ? store.state.page.strokes.indexOf(anchor) : -1;
    return groups.find((group) => group.includes(at)) ?? groups.at(-1) ?? [];
  }
  const typed = (): string | undefined => wordOf(store.state.page.words, current())?.typed;
  const eye = (): View => view ??= store.state.page.strokes.length ? fitted(boundsOf(store.state.page.strokes, store.state.page.strokes.map((_, i) => i)), host.clientWidth, host.clientHeight) : plainView;

  function paint(): void {
    const { page, past, next } = store.state;
    const filled = page.strokes.length > 0;
    update({
      ...lens.view, empty: !filled && !live && !lens.open, filled: filled && !lens.open, readable: Boolean(reading.latex) && (filled || lens.open), canUndo: past.length > 0 && !lens.open, canRedo: next.length > 0 && !lens.open, tool: tool === 'pen' ? size : tool, hasPicked: picked.size > 0 && !lens.open, neat, papering: papering && !lens.open, kind: paper.kind, gap: paper.gap, ruled: paper.kind !== 'blank', magnet: paper.magnet, look: paper.notebook ? 'notebook' : 'plain', aid, zoom: `${Math.round(eye().zoom * 100)} %`, paper: !lens.open, choosing: chosen !== undefined, typing: typing && filled && !lens.open, editable: filled && !lens.open, latex: typed() ?? reading.latex,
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

  /** Enseña lo que se sabe de la expresión actual. */
  function present(): void {
    if (lens.open) return; // debajo de la foto o la cámara no se lee
    const group = current(), next = group.length ? scribe.reading(store.state.page, group) : blank;
    if (!group.length) typing = false;
    if (next) return display(next);
    // Aún se está leyendo: sigue a la vista lo anterior, si era de aquí.
    if (group.every((i) => store.state.page.nibs[i]?.photo) && status === '') status = watcher.failed ? 'load.failed' : 'photo.reading';
    paint();
  }

  /** Reparte los trazos en expresiones y pide leer las nuevas. */
  function readPage(): void {
    if (lens.open) return scribe.want(emptyPage, []);
    const { page } = store.state;
    groups = groupsOf(page.strokes);
    const now = current(), looks = seen(eye(), host.clientWidth, host.clientHeight), near = (group: readonly number[]): number => (group === now ? 0 : meets(boundsOf(page.strokes, group), looks) ? 1 : 2);
    scribe.want(page, [...groups].sort((a, b) => near(a) - near(b)));
    sketch.redraw();
    present();
  }

  // Leer tarda más que un fotograma: primero se ve el trazo, y si ya se está escribiendo otro, se espera a que acabe.
  let waiting = 0;
  function readSoon(): void {
    clearTimeout(waiting);
    waiting = window.setTimeout(() => (live ? readSoon() : readPage()), 60);
  }

  const watcher = createWatcher(() => readPage());
  const scribe = createScribe(() => watcher, () => read, () => { if (!disposed) present(); });

  const unsubscribe = store.subscribe(() => {
    if (status !== 'loading' && status !== 'load.failed') status = '';
    chosen = undefined;
    paint();
    sketch.redraw();
    if (typing) readPage();
    else readSoon();
  });
  const stopSaving = persist(store, storage, codecs);

  const sketch = createSketch(host, () => {
    const { strokes, nibs } = store.state.page, group = current();
    const whole = group.every((i) => i < strokes.length);
    return { strokes, nibs, view: eye(), fading, paper, marked: picked.size ? null : groups.length > 1 && group.length && whole ? boundsOf(strokes, group) : null,
      picked: picked.size ? { strokes: new Set(strokes.flatMap((stroke, i) => (picked.has(stroke) ? [i] : []))), dx: drag?.dx ?? 0, dy: drag?.dy ?? 0 } : null };
  });

  /** Mueve o amplía el papel. */
  let saving = 0;
  function look(next: View): void {
    view = next;
    clearTimeout(saving);
    saving = window.setTimeout(() => storage.set('view', view), 300);
    sketch.redraw();
    paint();
  }
  const middle = (): [number, number] => [host.clientWidth / 2, host.clientHeight / 2];
  const lookAtAll = (): void => look(store.state.page.strokes.length ? fitted(boundsOf(store.state.page.strokes, store.state.page.strokes.map((_, i) => i)), host.clientWidth, host.clientHeight) : plainView);

  const stopGestures = bindGestures(host, {
    pan: (dx, dy) => look(panned(eye(), dx, dy)),
    zoom: (factor, x, y) => look(zoomed(eye(), factor, x, y)),
    holds: () => tool === 'hand',
    writes: () => live,
    tap(x, y) {
      const { strokes } = store.state.page, [px, py] = toPaper(eye(), [x, y]) as [number, number], reach = NEAR / eye().zoom;
      const [hit] = touched(strokes, px, py, reach), inside = groups.find((group) => { const { left, right, top, bottom } = boundsOf(strokes, group); return px >= left && px <= right && py >= top && py <= bottom; });
      const found = hit ?? inside?.[0];
      if (found === undefined) return;
      anchor = strokes[found];
      typing = false;
      sketch.redraw();
      present();
    },
  });

  function setPaper(change: Partial<Paper>): void {
    paper = readPaper({ ...paper, ...change });
    storage.set('paper', paper);
    paint();
    sketch.redraw();
  }

  /** Añade trazos debajo de lo que ya hay, y los enseña. */
  function bring(page: Page): readonly Stroke[] {
    const before = store.state.page.strokes.length;
    store.dispatch({ type: 'add', page });
    const { strokes } = store.state.page, added = strokes.slice(before);
    if (added.length) {
      anchor = added[0];
      look(fitted(boundsOf(added, added.map((_, i) => i)), host.clientWidth, host.clientHeight));
    }
    return added;
  }
  /** Los trazos de una foto, listos para la hoja. */
  function fromPhoto(strokes: readonly Stroke[]): Page {
    const { strokes: old } = store.state.page, bounds = old.length ? boundsOf(old, old.map((_, i) => i)) : undefined;
    return { ...emptyPage, strokes: placed(strokes, bounds?.left ?? 0, bounds ? bounds.bottom + APART : 0), nibs: strokes.map(() => ({ size: PHOTO, photo: true })) };
  }

  /** Lo que va tocando la goma se atenúa; se borra al levantarla, todo de una vez. */
  function rub({ points }: Trail): void {
    const [x, y] = points.slice(-2) as [number, number], reach = (ERASER + size / 2) / eye().zoom, [px, py] = toPaper(eye(), [x, y]) as [number, number];
    const more = touched(store.state.page.strokes, px, py, reach).filter((i) => !fading.has(i));
    if (more.length) {
      fading = new Set([...fading, ...more]);
      sketch.redraw();
    }
    sketch.live({ x, y, reach: ERASER });
  }

  const pickedOnes = (): number[] => store.state.page.strokes.flatMap((stroke, i) => (picked.has(stroke) ? [i] : []));
  function select(strokes: Iterable<Stroke>): void {
    picked = new Set(strokes);
    sketch.redraw();
    paint();
  }
  /** Rodea para elegir, o arrastra lo elegido. Un toque elige la expresión entera. */
  function choose({ points }: Trail, done: boolean): void {
    const paperPoints = toPaper(eye(), points), [sx, sy] = paperPoints as [number, number], [x, y] = paperPoints.slice(-2) as [number, number];
    const { strokes } = store.state.page, chosenNow = pickedOnes();
    if (points.length <= 4 && !drag && chosenNow.length) {
      const { left, right, top, bottom } = boundsOf(strokes, chosenNow), air = NEAR / eye().zoom;
      if (sx > left - air && sx < right + air && sy > top - air && sy < bottom + air) drag = { x: sx, y: sy, dx: 0, dy: 0 };
    }
    if (drag) {
      drag = { ...drag, dx: x - drag.x, dy: y - drag.y };
      if (done) {
        const { dx, dy } = drag, before = chosenNow.map((i) => strokes[i]!), after = before.map((stroke) => stroke.map((value, i) => value + (i % 2 ? dy : dx)));
        drag = null;
        if (Math.hypot(dx, dy) * eye().zoom < 3) return sketch.redraw();
        relocate(before, after);
        picked = new Set(after);
        anchor = after[0];
        store.dispatch({ type: 'move', strokes: chosenNow, to: after });
      }
      return sketch.redraw();
    }
    if (!done) return sketch.lasso(points);
    sketch.lasso(null);
    const wide = boundsOf([points], [0]), tap = Math.max(wide.right - wide.left, wide.bottom - wide.top) < 10;
    if (tap) {
      const [hit] = touched(strokes, x, y, NEAR / eye().zoom), group = groups.find((each) => each.includes(hit ?? -1)) ?? [];
      if (group.length) anchor = strokes[group[0]!];
      select(group.map((i) => strokes[i]!));
      return present();
    }
    select(strokes.filter((stroke) => circled(paperPoints, ...middleOf(boundsOf([stroke], [0])))));
  }

  /** Al parar de escribir, la expresión se apoya en su línea. */
  let resting = 0;
  function settleSoon(): void {
    clearTimeout(resting);
    if (!paper.magnet || paper.kind === 'blank') return;
    resting = window.setTimeout(() => {
      if (live || lens.open) return settleSoon();
      const group = [...current()], before = group.map((i) => store.state.page.strokes[i]!), dy = magnet(before, paper);
      if (!dy) return;
      const at = group.findIndex((i) => store.state.page.strokes[i] === anchor);
      const after = before.map((stroke) => stroke.map((value, i) => value + (i % 2 ? dy : 0)));
      relocate(before, after);
      if (at >= 0) anchor = after[at];
      store.dispatch({ type: 'move', strokes: group, to: after, quiet: true });
    }, REST);
  }
  /** Lo que se sabía de unos trazos vale para ellos en su nuevo sitio. */
  function relocate(before: readonly Stroke[], after: readonly Stroke[]): void {
    scribe.rename(before, after);
    const place = new Map(before.map((stroke, i) => [stroke, after[i]!])), move = (strokes: ReadonlySet<Stroke>): Set<Stroke> => new Set([...strokes].flatMap((stroke) => [stroke, place.get(stroke) ?? stroke]));
    if (origin) origin = { ...origin, strokes: move(origin.strokes) };
    if (kept) kept = { ...kept, strokes: move(kept.strokes) };
  }

  const stopPen = bindPen(host, {
    lift: () => (aid === 'offset' && tool === 'pen' ? LIFT : 0),
    move(trail) {
      const began = live !== (trail !== null);
      live = trail !== null;
      if (began) paint();
      if (!trail) {
        fading = new Set();
        drag = null;
        sketch.lasso(null);
        sketch.redraw();
        return sketch.live(null);
      }
      if (tool === 'select' && !trail.erases) return choose(trail, false);
      if (tool === 'eraser' || trail.erases) return rub(trail);
      sketch.live({ stroke: trail.points, nib: { size: size * eye().zoom, force: trail.force }, aid: trail.touch && aid !== 'none' ? aid : undefined });
    },
    end(trail) {
      live = false;
      sketch.live(null);
      if (tool === 'select' && !trail.erases) return choose(trail, true);
      if (tool === 'eraser' || trail.erases) {
        const gone = [...fading];
        fading = new Set();
        store.dispatch({ type: 'erase', gone });
        return paint();
      }
      store.dispatch({ type: 'draw', stroke: toPaper(eye(), trail.points), nib: { size, force: trail.force }, neat, pixel: 1 / eye().zoom });
      anchor = store.state.page.strokes.at(-1);
      settleSoon();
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
    const filming = lens.open && filmed, page = filming ? fromPhoto(filming.strokes) : pick(store.state.page, current());
    const data = pageCodec.encode(page), exact = !filming && typed() !== undefined;
    // Si se ha escrito algo más, la imagen ya no enseña lo mismo.
    const picture = filming ? filming.picture : origin && page.strokes.every((stroke) => origin!.strokes.has(stroke)) ? origin.picture : undefined;
    const calculation: Calculation = { expression: reading.latex, result: '', formula: packBox(reading.box), ...(exact && { exact: true }), ...(fits(data) && { data }), ...(picture && { image: picture }) };
    // Lo mismo, corregido: se cambia su nota en vez de añadir otra.
    if (!filming && kept && page.strokes.some((stroke) => kept!.strokes.has(stroke)) && kept.replace(calculation)) return;
    const replace = sheets.add(calculation);
    if (replace && !filming) kept = { strokes: new Set(page.strokes), replace };
  }
  const lens = createLens(root, storage, {
    strokesOf: (gray) => watcher.strokes(gray),
    write(strokes, picture) {
      origin = { strokes: new Set(bring(fromPhoto(strokes))), picture };
      status = 'photo.reading';
      paint();
    },
    async follow(strokes, picture) {
      const tokens = watcher.ready ? await lookAlong(strokes, (span) => watcher.read(span)) : null;
      if (disposed || !lens.open || !tokens?.length) return false;
      filmed = { strokes, tokens, picture };
      display(fromImage(tokens, undefined));
      return true;
    },
    keep() {
      if (!filmed) return;
      const strokes = bring(fromPhoto(filmed.strokes));
      scribe.learn(strokes, filmed.tokens);
      origin = { strokes: new Set(strokes), picture: filmed.picture };
    },
    changed(notice, closed) {
      status = notice;
      if (closed) {
        display(blank);
        readPage();
      } else {
        if (lens.open) scribe.want(emptyPage, []); // el lector, para la cámara
        paint();
      }
    },
  });

  const stopActions = bindActions(root, {
    ...lens.actions,
    undo: () => store.dispatch({ type: 'undo' }),
    redo: () => store.dispatch({ type: 'redo' }),
    neat() {
      neat = !neat;
      storage.set('neat', neat);
      paint();
    },
    zoom(way) {
      if (way === 'fit') return lookAtAll();
      look(zoomed(eye(), way === 'in' ? STEP : way === 'out' ? 1 / STEP : 1 / eye().zoom, ...middle()));
    },
    drop() { store.dispatch({ type: 'erase', gone: pickedOnes() }); select([]); },
    twin() {
      const { strokes, nibs } = store.state.page, ones = pickedOnes(), aside = 24 / eye().zoom, before = strokes.length;
      store.dispatch({ type: 'add', page: { ...emptyPage, strokes: ones.map((i) => strokes[i]!.map((value) => value + aside)), nibs: ones.map((i) => nibs[i] ?? null) } });
      anchor = store.state.page.strokes[before];
      select(store.state.page.strokes.slice(before));
    },
    papering() { papering = !papering; paint(); },
    kind: (kind) => setPaper({ kind: kind as Paper['kind'] }),
    gap: (_, value) => setPaper({ gap: Number(value) }),
    notebook: () => setPaper({ notebook: !paper.notebook, ...(!paper.notebook && paper.kind === 'blank' && { kind: 'lines' as const }) }),
    magnet: () => setPaper({ magnet: !paper.magnet }),
    aid(next) { aid = AIDS.find((name) => name === next) ?? 'none'; storage.set('aid', aid); paint(); },
    tool(next) {
      tool = next === 'eraser' || next === 'hand' || next === 'select' ? next : 'pen';
      if (tool !== 'select') select([]);
      if (tool === 'pen') {
        size = Number(next);
        storage.set('size', size);
      }
      paint();
    },
    clear: () => store.dispatch({ type: 'clear' }),
    picture: () => lens.actions[lens.view['canFilm'] ? 'camera' : 'photo']!('', ''),
    copy: () => void copy(),
    typing() {
      typing = !typing;
      chosen = undefined;
      show();
      paint();
      if (typing) root.querySelector<HTMLElement>('.ink-latex')!.focus();
    },
    type: (_, text) => store.dispatch({ type: 'type', strokes: current(), text }),
    save,
    choose(index) {
      if (typed() !== undefined) return; // ya está escrita a mano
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
      const correction = chosen === undefined ? null : reading.fix(chosen, label), group = current();
      if (!correction) return;
      if ('said' in correction) store.dispatch({ type: 'say', strokes: group, said: correction.said });
      else store.dispatch({ type: 'fix', fix: { ...correction.fix, strokes: correction.fix.strokes.map((i) => group[i]!) } });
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

  fetch(modelUrl).then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status))))).then((file) => {
    read = createReader(readModel(file));
    status = '';
  }, () => { status = 'load.failed'; }).then(() => {
    if (!disposed) readPage();
  });

  // Al final: si la app se abrió desde una nota, se llama ya.
  const stopOpening = sheets.onOpen((data, replace) => {
    const page = pageCodec.decode(data);
    if (!page?.strokes.length) return;
    if (lens.open) lens.actions['leave']!('', '');
    // Si sigue en la hoja, se va a ella; si no, se añade.
    const { strokes } = store.state.page, first = JSON.stringify(page.strokes[0]), still = strokes.find((stroke) => JSON.stringify(stroke.map((value) => Math.round(value * 100) / 100)) === first);
    const group = still && groupsOf(strokes).find((each) => each.includes(strokes.indexOf(still)) && each.length === page.strokes.length);
    if (still && group) {
      anchor = still;
      look(fitted(boundsOf(strokes, group), host.clientWidth, host.clientHeight));
      kept = { strokes: new Set(group.map((i) => strokes[i]!)), replace };
      return readPage();
    }
    const bounds = strokes.length ? boundsOf(strokes, strokes.map((_, i) => i)) : undefined, own = boundsOf(page.strokes, page.strokes.map((_, i) => i));
    const dx = (bounds?.left ?? 0) - own.left, dy = (bounds ? bounds.bottom + APART : 0) - own.top;
    kept = { strokes: new Set(bring({ ...page, strokes: page.strokes.map((stroke) => stroke.map((value, i) => value + (i % 2 ? dy : dx))) })), replace };
  });

  document.addEventListener('keydown', (event) => {
    if ((event.key === 'Delete' || event.key === 'Backspace') && picked.size && host.clientWidth && !isEditing()) {
      event.preventDefault();
      store.dispatch({ type: 'erase', gone: pickedOnes() });
      return select([]);
    }
    if (!(event.ctrlKey || event.metaKey) || !host.clientWidth || isEditing() || lens.open) return;
    const act = { z: event.shiftKey ? 'redo' : 'undo', y: 'redo' }[event.key.toLowerCase()] as 'undo' | 'redo' | undefined;
    if (act) { select([]); event.preventDefault(); store.dispatch({ type: act }); }
  }, { signal: stop.signal });

  const theme = new MutationObserver(() => sketch.redraw());
  theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  const stopLanguage = i18n.subscribe(paint);
  paint();

  return () => {
    disposed = true;
    clearTimeout(waiting);
    clearTimeout(saving);
    clearTimeout(resting);
    theme.disconnect();
    unsubscribe();
    stopSaving();
    watcher.dispose();
    lens.dispose();
    stopOpening();
    stop.abort();
    stopPen();
    stopGestures();
    stopActions();
    stopLanguage();
    sketch.dispose();
  };
};

export default mount;
