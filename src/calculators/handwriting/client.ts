import type { Calculation, Mount, Replace } from '@/core/contracts';
import { pdfOf } from '@/core/pdf';
import { createStore } from '@/core/store';
import { bindActions, bindView, isEditing } from '@/ui/hyper';
import { draw, settle, type Box } from '@/ui/math';
import { packBox } from '@/ui/math-pack';
import { printOf, type Print } from '@/ui/math-print';
import { pageCodec, PHOTO } from './codecs';
import { blockOf, currentOf, exportItems, exportSession, importFile, isLayer, layersOf, reduce, restoreBook, saveBook, visibleOf, type Action, type State } from './book';
import { emptyPage, isPrinted, pick, wordOf, type Page } from './engine';
import { bindCarry } from './carry';
import { circled } from './chooser';
import { changeFigure, detailsOf, drawn, frameOfFigure, freehand, hasOptions, LEADING, planesOf, pointsOfFigure, SHAPES, TEXT, touchesFigure, withPoint, type Figure, type Shape, type Text } from './figures';
import { LETTER as LETTERS, MARKS } from './geometry';
import { bindGestures } from './gestures';
import { boundsOf, groupsOf, letterOf } from './group';
import { frameOf, heightOf, joined, middleOf, widthOf, type Frame, type Stroke } from './ink';
import { likelier } from './likely';
import { createLens, type Found, type Notice } from './lens';
import { nibOf } from './vector';
import modelUrl from './model/symbols.bin?url';
import { readModel } from './network';
import { magnet } from './magnet';
import { createMemory } from './memory';
import { readPaper, type Paper } from './paper';
import { carriedBy, DIVISIONS, inPlane, NAMED, onPaper, planeUnder, snapped, type Plane } from './plane';
import { bindPen, touched, type Trail } from './pen';
import { placed } from './photo';
import { createReader } from './reader';
import { blank, fromImage, type Reading } from './reading';
import { createScribe, lookAlong } from './scribe';
import { createSketch, fontOf, type Inked, type Sheet, type Typeset } from './sketch';
import { cursorFor, type Grip, type Over } from './cursor';
import { changeStroke, cornersOf, growth, resized, shifted, still, type Change } from './transform';
import { placeOf } from './typeset';
import { choicesFor, isDoubtful } from './view-model';
import { fitted, meets, panned, plainView, readView, seen, toPaper, zoomed, type View } from './view';
import type { Token } from './vision';
import { createWatcher } from './watcher';

/** Fino, medio y grueso. */
const SIZES = [3, 5, 9];
/** Radio de la goma en la pantalla, y hasta dónde vale tocar cerca de un trazo o de un símbolo. */
const ERASER = 10, NEAR = 24;
const NOTE = 50_000;
/** Lado mayor de una imagen descargada, en píxeles. */
const LARGEST = 6000;
/** Lo que amplía cada pulsación. */
const STEP = 1.25;
/** Hueco entre lo que ya hay y lo que se añade. */
const APART = 120;
/** Alto de la letra de un texto por cada unidad de grosor del lápiz. */
const LETTER = 4.8;
const TOOLS = ['pen', 'eraser', 'hand', 'select', 'text', ...SHAPES] as const;
/** Aire del recuadro de lo seleccionado, y a cuánto se coge un asa, en píxeles. */
const AIR = 12, GRAB = 20;
/** Lo que se guarda además de lo escrito, y viaja con la sesión. */
const DESK = ['size', 'tool', 'neat', 'sketching', 'view', 'paper', 'zooming', 'folded', 'full', 'fullFormula', 'clean', 'aid', 'read'] as const;
const PANELS = ['pen', 'shapes', 'menu', 'paper', 'layers'] as const;
const AIDS = ['none', 'loupe', 'offset'] as const;
/** Con la tinta separada, cuánto sale por encima del dedo. */
const LIFT = 56;
/** Pausa tras la que el imán coloca la expresión, en milisegundos. */
const REST = 900;

const mount: Mount = (root, { storage, i18n, sheets }) => {
  const store = createStore<State, Action>(restoreBook(storage), reduce);
  const host = root.querySelector<HTMLElement>('.ink-canvas')!;
  const formula = root.querySelector<HTMLElement>('.ink-formula')!;
  const update = bindView(root);
  let disposed = false;
  /** Si hay un trazo a medias. */
  let live = false;
  let size = SIZES[1]!;
  let tool: (typeof TOOLS)[number] = 'pen', neat = true;
  /** En modo dibujo, lo que se traza no es para leer. */
  let sketching = false;
  /** Lo que lleva tocado la goma desde que se apoyó. */
  let fading: ReadonlySet<number> = new Set(), rubbed: ReadonlySet<Figure> = new Set();
  /** Los trazos seleccionados, y lo que se llevan arrastrados. */
  let picked: ReadonlySet<Stroke> = new Set(), pickedFigures: ReadonlySet<Figure> = new Set(), drag: { x: number; y: number; change: Change; /** El asa de la que se tira, y lo que medía todo al empezar. */ corner?: number; point?: number; box: Frame } | null = null;
  let read: ReturnType<typeof createReader> | undefined;
  let reading: Reading = blank;
  let view: View | undefined;
  let paper = readPaper(undefined);
  /** El panel desplegado bajo las herramientas: solo uno a la vez. */
  let panel: (typeof PANELS)[number] | '' = '', zooming = false;
  /** Si la fórmula y sus botones, abajo, están recogidos. */
  let folded = false;
  /** A pantalla completa solo quedan el papel y las herramientas; la fórmula, si se pide. */
  let full = false, fullFormula = false;
  /** Si se enseña la vista previa de la expresión actual, junto a ella. */
  let peeking = false;
  /** Los trazos de la expresión que se está ajustando, si es el caso. */
  let loose: readonly number[] | null = null;
  /** La expresión que se lleva en el dedo, y dónde estaba. */
  let lifted: { readonly at: number; readonly frame: Frame } | null = null, carrying = false;
  /** Dónde está cada expresión ya leída, para poner su botón. */
  let tags: readonly { readonly at: number; readonly frame: Frame }[] = [];
  const chipBox = root.querySelector<HTMLElement>('.ink-chips')!, card = root.querySelector<HTMLElement>('.ink-peek')!, cardFormula = card.querySelector<HTMLElement>('.math')!;
  let chips: readonly { action: string; at: number }[] = [];
  const unfolded = (): boolean => lens.open || (full ? fullFormula : !folded);
  /** Si se ven las fórmulas en limpio en vez de la letra. */
  let cleaned = false;
  /** Cómo se ve lo que tapa el dedo. */
  let aid: (typeof AIDS)[number] = 'loupe';
  /** Deja la mesa como estaba guardada. Lo que no se entienda, como al principio. */
  function arrange(): void {
    size = SIZES.find((value) => value === storage.get('size')) ?? SIZES[1]!;
    tool = TOOLS.find((name) => name === storage.get('tool')) ?? 'pen';
    neat = storage.get('neat') !== false;
    sketching = storage.get('sketching') === true;
    view = storage.get('view') ? readView(storage.get('view')) : undefined;
    paper = readPaper(storage.get('paper'));
    zooming = storage.get('zooming') === true;
    folded = storage.get('folded') === true;
    full = storage.get('full') === true;
    fullFormula = storage.get('fullFormula') === true;
    cleaned = storage.get('clean') === true;
    aid = AIDS.find((name) => name === storage.get('aid')) ?? 'loupe';
  }
  arrange();
  /** Las expresiones de la hoja, y un trazo de la que se está usando. */
  let groups: readonly (readonly number[])[] = [], groupedFor: Page | undefined, anchor: Stroke | undefined;
  /** Símbolo que se está corrigiendo. */
  let chosen: number | undefined;
  /** Si se está escribiendo el LaTeX. */
  let typing = false;
  /** Lo último leído en vivo con la cámara. */
  let filmed: { found: Found; tokens: readonly Token[]; picture: Promise<Blob> } | undefined;
  /** La imagen de la que salieron esos trazos, y la nota donde ya están guardados. */
  let origin: { strokes: ReadonlySet<Stroke>; picture: Promise<Blob> } | undefined, kept: { strokes: ReadonlySet<Stroke>; replace: Replace } | undefined;
  /** Clave del aviso, para que cambie con el idioma. */
  let status: '' | 'loading' | 'load.failed' | 'copied' | 'copy.failed' | 'saved' | 'saved.pdf' | 'save.failed' | 'full' | 'opened' | 'mode.draw' | 'mode.write' | 'import.failed' | Notice = 'loading';

  /** La expresión con la que se trabaja: la última escrita o tocada. */
  function current(): readonly number[] {
    const at = anchor ? store.state.page.strokes.indexOf(anchor) : -1;
    return groups.find((group) => group.includes(at)) ?? groups.at(-1) ?? [];
  }
  const typed = (): string | undefined => wordOf(store.state.page.words, current())?.typed;
  const eye = (): View => view ??= store.state.page.strokes.length ? fitted(boundsOf(store.state.page.strokes, store.state.page.strokes.map((_, i) => i)), host.clientWidth, host.clientHeight) : plainView;

  function paint(): void {
    const { page, past, next, book } = store.state;
    const filled = page.strokes.length > 0, any = filled || Boolean(page.figures?.length);
    const blankPage = !any && !live && !writing && !lens.open;
    update({
      ...options(),
      ...lens.view, empty: !any && !live && !writing && !lens.open, filled: any && !lens.open, readable: Boolean(reading.latex) && (filled || lens.open), canUndo: past.length > 0 && !lens.open, canRedo: next.length > 0 && !lens.open, tool: tool === 'pen' ? size : tool, hasPicked: (picked.size + pickedFigures.size > 0 || loose !== null) && !lifted && !lens.open, hasInk: picked.size > 0 && !loose, isLoose: loose !== null, whole: !loose, loosable: !loose && pickedGroup() !== undefined, droppable: picked.size + pickedFigures.size > 0, isPen: tool === 'pen', sketching, scribing: !sketching, blankDraw: sketching && blankPage, blankWrite: !sketching && blankPage, panel, zooming, unfolded: unfolded(), chips, chipped: !lens.open && !live && ((tool === 'pen' && !sketching) || tool === 'hand'), peeking: peeking && !lens.open && Boolean(reading.latex), full: full && !lens.open, barred: !full || lens.open, isMenu: panel === 'menu' || panel === 'paper' || panel === 'layers', isShaping: panel === 'shapes' || tool === 'text' || SHAPES.some((name) => name === tool), neat, cleaned, printed: isPrinted(store.state.page, picked.size ? pickedOnes() : current()), ...layerRows(book), kind: paper.kind, gap: paper.gap, ruled: paper.kind !== 'blank', magnet: paper.magnet, look: paper.notebook ? 'notebook' : 'plain', aid, zoom: `${Math.round(eye().zoom * 100)} %`, paper: !lens.open, choosing: chosen !== undefined, typing: typing && filled && !lens.open, editable: current().length > 0 && !lens.open, latex: typed() ?? reading.latex,
      choices: chosen === undefined ? none : choicesFor(reading.options(chosen)), status: status && i18n.t(status), reader: watcher.ready ? 'image' : 'strokes',
    });
    aim();
    if (peeking && cardFormula.firstElementChild) settle(cardFormula);
    placeChips();
  }
  /** Cada botón, encima de su expresión, y la vista previa, donde quepa. Solo se mueven: no se rehacen. */
  function placeChips(): void {
    const { zoom, x, y } = eye(), buttons = [...chipBox.querySelectorAll<HTMLElement>('.ink-tag')], wide = host.clientWidth, high = host.clientHeight;
    const onScreen = ({ left, top, right, bottom }: Frame): Frame => ({ left: (left - x) * zoom, top: (top - y) * zoom, right: (right - x) * zoom, bottom: (bottom - y) * zoom });
    tags.forEach(({ at, frame }, i) => {
      // La que se lleva en el dedo va con su asa.
      const { dx, dy } = lifted?.at === at && drag ? drag.change : still;
      const button = buttons[i], { left, top, right, bottom } = onScreen({ left: frame.left + dx, top: frame.top + dy, right: frame.right + dx, bottom: frame.bottom + dy });
      if (!button) return;
      // Muy lejos o fuera de la vista, sobra.
      button.hidden = right < 0 || left > wide || bottom < 0 || top > high || bottom - top < 16;
      button.style.translate = `${Math.max(4, left - 8)}px ${Math.max(4, top - 38)}px`;
    });
    if (!card.offsetWidth) return;
    const { strokes } = store.state.page, group = current();
    if (!group.length || !group.every((i) => i < strokes.length)) return;
    const { left, top, bottom } = onScreen(boundsOf(strokes, group)), { offsetWidth, offsetHeight } = card, under = bottom + 12;
    const place = under + offsetHeight < high - 8 ? under : top - 12 - offsetHeight;
    card.style.translate = `${Math.max(8, Math.min(left - 8, wide - offsetWidth - 8))}px ${Math.max(8, Math.min(place, high - offsetHeight - 8))}px`;
  }
  /** Enseña la vista previa de la expresión actual, o la quita. */
  function peek(on: boolean): void {
    peeking = on;
    show();
    paint();
  }
  const none: readonly never[] = [];
  /** Las filas del panel de capas. Cambiar un nombre no las rehace: el campo perdería el foco. */
  let rows: { key: string; items: readonly Record<string, unknown>[] } = { key: '', items: [] };
  function layerRows({ items, current }: State['book']): { layers: typeof rows.items } {
    const key = JSON.stringify([i18n.lang, current, items.map((item) => [item.id, item.hidden, isLayer(item) && item.inside, isLayer(item) && item.page.strokes.length > 0])]);
    if (key !== rows.key) rows = { key, items: items.map((item, at) => {
      const layer = isLayer(item), nested = layer && item.inside;
      return {
        name: item.name || i18n.t(layer ? 'layer.name' : 'folder.name', { number: item.id }), rename: `rename:${item.id}`, use: `use:${item.id}`, hide: `hide:${item.id}`, indent: `indent:${item.id}`, up: `up:${item.id}`, down: `down:${item.id}`, drop: `dropItem:${item.id}`, take: `take:${item.id}`,
        shown: !item.hidden, isLayer: layer, isFolder: !layer, isCurrent: item.id === current, acts: !layer || item.id === current, row: layer ? (nested ? 'nested' : 'layer') : 'folder', nested,
        canUp: at > 0, canDown: at < items.length - 1, canIndent: layer && (nested || items.slice(0, at).some((other) => !isLayer(other))),
      };
    }) };
    return { layers: rows.items };
  }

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
    cardFormula.replaceChildren(...(peeking && reading.box ? [draw(reading.box)] : []));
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
    // Debajo de la foto o la cámara no se lee. Y si la hoja acaba de cambiar, los grupos son los de antes: enseguida se rehacen.
    if (lens.open || groupedFor !== store.state.page) return;
    const group = current(), next = group.length ? scribe.reading(store.state.page, group) : blank;
    if (!group.length) typing = false;
    if (next) return display(next);
    // Aún se está leyendo: sigue a la vista lo anterior, si era de aquí.
    if (group.every((i) => store.state.page.nibs[i]?.photo) && status === '') status = watcher.failed ? 'load.failed' : 'photo.reading';
    paint();
  }

  /** Las expresiones de una hoja: las que no son la actual cambian poco, y se recuerdan. */
  const grouped = new WeakMap<Page, readonly (readonly number[])[]>();
  function groupsIn(page: Page): readonly (readonly number[])[] {
    let known = grouped.get(page);
    if (!known) grouped.set(page, known = groupsOf(page.strokes, page.bonds, (bond) => isPrinted(page, bond)));
    return known;
  }
  const others = (): Page[] => { const { book } = store.state; return visibleOf(book).filter(({ id }) => id !== currentOf(book).id).map(({ page }) => page); };

  /** Reparte los trazos en expresiones y pide leer las nuevas. */
  function readPage(): void {
    if (lens.open) return scribe.want([]);
    const { page } = store.state;
    groups = groupsIn(page);
    groupedFor = page;
    const now = current(), looks = seen(eye(), host.clientWidth, host.clientHeight);
    const near = (group: readonly number[]): number => (group === now ? 0 : meets(boundsOf(page.strokes, group), looks) ? 1 : 2);
    const mine = [...groups].sort((a, b) => near(a) - near(b)).map((group) => pick(page, group));
    // Las demás capas a la vista, por si se ven en limpio.
    scribe.want([...mine, ...others().flatMap((other) => groupsIn(other).filter((group) => cleaned || isPrinted(other, group)).map((group) => pick(other, group)))]);
    refresh();
    present();
  }

  // Leer tarda más que un fotograma: primero se ve el trazo, y si ya se está escribiendo otro, se espera a que acabe.
  let waiting = 0;
  function readSoon(): void {
    clearTimeout(waiting);
    waiting = window.setTimeout(() => (live ? readSoon() : readPage()), 60);
  }

  const watcher = createWatcher(() => readPage());
  const scribe = createScribe(() => watcher, () => read, () => {
    if (disposed) return;
    refresh();
    present();
  }, (strokes) => memory.recall(strokes));

  /** Lo leído en todas las capas, para la próxima vez. Se guarda al parar, no con cada trazo. */
  let memory = createMemory(storage.get('read')), remembering = 0;
  function remember(): void {
    clearTimeout(remembering);
    const read = layersOf(store.state.book).flatMap(({ page }) => groupsIn(page).flatMap((group) => { const strokes = group.map((i) => page.strokes[i]!), tokens = scribe.tokens(strokes); return tokens?.length ? [[strokes, tokens] as const] : []; }));
    if (memory.keep(read)) storage.set('read', memory.plain);
  }

  let savedBook = store.state.book;
  const unsubscribe = store.subscribe(({ book }) => {
    // Si aparecen o faltan trazos por otra vía, ya no se sabe cuáles se ajustaban.
    if (loose && store.state.page.strokes.length !== cleanFor.length) loose = null;
    const fits = saveBook(storage, savedBook, book);
    savedBook = book;
    // Hasta que se vuelva a leer, lo que cambió se ve como se escribió; lo demás sigue en limpio.
    const { strokes } = store.state.page;
    cleanNow = cleanNow.filter((formula) => formula.strokes.every((i) => strokes[i] === cleanFor[i]));
    cleanFor = strokes;
    if (status !== 'loading' && status !== 'load.failed') status = '';
    if (!fits) status = 'full';
    chosen = undefined;
    paint();
    sketch.redraw();
    if (typing) readPage();
    else readSoon();
  });

  /** Las fórmulas ya compuestas. Componer una cuesta: se hace una vez por lectura. */
  const prints = new WeakMap<Box, Print>();
  function cleanOnes(page: Page, all: readonly (readonly number[])[]): readonly Typeset[] {
    return all.flatMap((group) => {
      if (!group.every((i) => i < page.strokes.length) || !(cleaned || isPrinted(page, group))) return [];
      const box = scribe.reading(page, group)?.box;
      if (!box) return []; // aún sin leer: se ve la letra
      const key = JSON.stringify(packBox(box)), known = boxes.get(key) ?? box;
      boxes.set(key, known);
      let print = prints.get(known);
      if (!print) prints.set(known, print = printOf(known));
      return [{ print, strokes: group, ...placeOf(print, boundsOf(page.strokes, group), group.every((i) => page.nibs[i]?.photo) ? Infinity : letterOf(page.strokes, group)) }];
    });
  }
  const boxes = new Map<string, Box>();
  /** Se rehace al cambiar algo, no en cada fotograma. */
  let cleanNow: readonly Typeset[] = [], cleanFor: readonly Stroke[] = [];
  let under: readonly Inked[] = [], over: readonly Inked[] = [];
  function refresh(): void {
    if (groupedFor !== store.state.page) return sketch.redraw();
    clearTimeout(remembering);
    remembering = window.setTimeout(remember, 800);
    cleanNow = cleanOnes(store.state.page, groups);
    const { book } = store.state, shown = visibleOf(book), at = shown.findIndex(({ id }) => id === currentOf(book).id);
    const inked = ({ page }: { page: Page }): Inked => ({ strokes: page.strokes, nibs: page.nibs, figures: page.figures, clean: cleanOnes(page, groupsIn(page)) });
    // Con la actual oculta, se pinta igual mientras se escriba en ella: si no, no se vería lo que se hace.
    under = shown.slice(0, Math.max(at, 0)).map(inked);
    over = shown.slice(at + 1).map(inked);
    cleanFor = store.state.page.strokes;
    const { strokes } = store.state.page;
    tags = groups.flatMap((group, at) => (scribe.reading(store.state.page, group)?.latex ? [{ at, frame: boundsOf(strokes, group) }] : []));
    if (chips.length !== tags.length || tags.some(({ at }, i) => chips[i]!.action !== `peek:${at}`)) chips = tags.map(({ at }) => ({ action: `peek:${at}`, at }));
    sketch.redraw();
  }

  const sketch = createSketch(host, () => {
    const { strokes, nibs } = store.state.page, group = current();
    const whole = group.every((i) => i < strokes.length);
    return { strokes, nibs, figures: store.state.page.figures?.filter((figure) => !rubbed.has(figure)), under, over, view: eye(), fading, paper, clean: loose ? cleanNow.filter((each) => !each.strokes.includes(loose![0]!)) : cleanNow, loose: (loose ?? []).flatMap((i) => (strokes[i] ? [frameOf([strokes[i]])] : [])), marked: picked.size + pickedFigures.size || loose ? null : groups.length > 1 && group.length && whole ? boundsOf(strokes, group) : null,
      picked: pickedNow() };
  });

  /** Lo seleccionado tal como va quedando, con su recuadro y sus asas. */
  function pickedNow(): Sheet['picked'] {
    if (!picked.size && !pickedFigures.size) return null;
    const { strokes } = store.state.page, change = drag?.change ?? still, figures = figuresNow(), ones = strokes.flatMap((stroke, i) => (picked.has(stroke) ? [i] : []));
    const box = lifted ? null : aired(joined([...ones.map((i) => frameOf([changeStroke(change, strokes[i]!)])), ...[...pickedFigures].map((figure) => frameOfFigure(figureNow(figure)))]));
    return { figures, strokes: new Set(ones), change, box, handles: box ? handlesOf(box, [...pickedFigures].map(figureNow)).flatMap(({ x, y }) => [x, y]) : [], lifted: lifted?.frame ?? null };
  }
  const aired = ({ left, top, right, bottom }: Frame): Frame => { const air = AIR / eye().zoom; return { left: left - air, top: top - air, right: right + air, bottom: bottom + air }; };
  /** La única figura seleccionada, si no hay nada más. */
  const alone = (): Figure | undefined => (picked.size === 0 && pickedFigures.size === 1 ? [...pickedFigures][0] : undefined);
  const figureNow = (figure: Figure): Figure => {
    if (drag?.point === undefined) return changeFigure(figure, drag?.change ?? still);
    const points = pointsOfFigure(figure), { dx, dy } = drag.change;
    const [x, y] = [points[drag.point * 2]! + dx, points[drag.point * 2 + 1]! + dy];
    return withPoint(figure, drag.point, ...(figure.kind === 'vector' ? snapped(planesHere(), x, y) : [x, y] as [number, number]));
  };
  const planesHere = (): Plane[] => planesOf(store.state.page.figures ?? []);
  /** Lo que cambia con lo seleccionado: también los vectores de un plano, que van con él. */
  function figuresNow(): Map<Figure, Figure> {
    const now = new Map([...pickedFigures].map((figure) => [figure, figureNow(figure)] as const));
    for (const [figure, next] of [...now]) if (figure.kind === 'plane') for (const [vector, moved] of ridersOf(figure, next as Plane)) if (!now.has(vector)) now.set(vector, moved);
    return now;
  }
  const ridersOf = (before: Plane, after: Plane): [Figure, Figure][] => (store.state.page.figures ?? []).flatMap((each) => (each.kind === 'vector' && planeUnder(planesHere(), each) === before ? [[each, carriedBy(before, after, each)] as [Figure, Figure]] : []));
  /** Cambia una opción de la figura seleccionada. */
  function reshape<K extends Figure['kind']>(kinds: readonly K[], how: (figure: Extract<Figure, { kind: K }>) => Figure): void {
    const figure = alone();
    if (!figure || !(kinds as readonly string[]).includes(figure.kind)) return;
    const next = how(figure as Extract<Figure, { kind: K }>);
    pickedFigures = new Set([next]);
    store.dispatch({ type: 'move', strokes: [], to: [], figures: new Map([[figure, next], ...(figure.kind === 'plane' ? ridersOf(figure, next as Plane) : [])]) });
  }
  /** Lo que enseña el panel de la figura seleccionada. */
  function options(): Record<string, unknown> {
    const figure = alone(), corners = figure?.kind === 'triangle' || figure?.kind === 'angle' ? figure : undefined, plane = figure?.kind === 'plane' ? figure : undefined, vector = figure?.kind === 'vector' ? figure : undefined;
    const under = vector && planeUnder(planesHere(), vector), round = (value: number): number => Math.round(value * 100) / 100 + 0;
    const [ax, ay] = under ? inPlane(under, vector.x, vector.y).map(round) : [], [bx, by] = under ? inPlane(under, vector.x + vector.width, vector.y + vector.height).map(round) : [];
    return {
      isCorners: corners !== undefined, lettered: corners?.marks === 'letters', isTriangle: corners?.kind === 'triangle', marks: corners?.marks, letter0: corners?.letters[0], letter1: corners?.letters[1], letter2: corners?.letters[2],
      isPlane: plane !== undefined, across: plane?.across, up: plane?.up, nameX: plane?.names[0], nameY: plane?.names[1], grid: plane?.grid, numbers: plane?.numbers, positive: plane?.positive,
      isVector: vector !== undefined, vectorName: vector?.name, onPlane: under !== undefined, parts: vector?.parts, ax, ay, bx, by, greeked: vector !== undefined || corners?.marks === 'letters',
    };
  }
  /** La casilla a la que va una letra griega: la última que se tocó. */
  let letterAt = 0;
  const setLetter = (at: number, text: string): void => reshape(['triangle', 'angle'], (figure) => ({ ...figure, letters: figure.letters.map((old, i) => (i === at ? text.slice(0, LETTERS) : old)) }));
  /** De dónde se puede tirar: las puntas de una flecha, o las esquinas del recuadro. */
  function handlesOf(box: Frame, figures: readonly Figure[]): { x: number; y: number; corner?: number; point?: number }[] {
    const points = !picked.size && figures.length === 1 ? pointsOfFigure(figures[0]!) : [];
    if (points.length) return points.flatMap((x, i) => (i % 2 ? [] : [{ x, y: points[i + 1]!, point: i / 2 }]));
    return cornersOf(box).map(([x, y], corner) => ({ x, y, corner }));
  }

  /** Lo que se ve, letra o limpio, para llevarlo a un archivo: todo, o solo lo seleccionado. */
  function framed(some: boolean): { sheet: Omit<Sheet, 'view'>; frame: Frame } | undefined {
    const { strokes, nibs, figures } = store.state.page, ones = some ? pickedOnes() : strokes.map((_, i) => i), chosenOnes = new Set(ones), place = new Map(ones.map((old, now) => [old, now]));
    const mine: Inked = { figures: some ? [...pickedFigures] : figures, strokes: ones.map((i) => strokes[i]!), nibs: ones.map((i) => nibs[i] ?? null), clean: cleanNow.filter((formula) => formula.strokes.every((i) => chosenOnes.has(i))).map((formula) => ({ ...formula, strokes: formula.strokes.map((i) => place.get(i)!) })) };
    const layers = some ? [mine] : [...under, mine, ...over];
    const frames = layers.flatMap((layer) => [...(layer.strokes.length ? [frameOf(layer.strokes)] : []), ...(layer.figures ?? []).flatMap((figure) => [frameOfFigure(figure), ...detailsOf(figure, planesOf(layer.figures ?? [])).labels.map(({ text, x, y, size: tall }) => ({ left: x - text.length * tall * 0.3, top: y - tall / 2, right: x + text.length * tall * 0.3, bottom: y + tall / 2 }))]), ...layer.clean.map(({ print, x, y, size: letter }) => ({ left: x, top: y, right: x + print.width * letter, bottom: y + print.height * letter }))]);
    if (!frames.length) return undefined;
    const around = joined(frames), air = 24, frame = { left: around.left - air, top: around.top - air, right: around.right + air, bottom: around.bottom + air };
    return { sheet: { ...mine, under: some ? [] : under, over: some ? [] : over, fading: new Set(), paper, marked: null, loose: [], picked: null }, frame };
  }
  /** Descarga lo que se ve en una imagen, o el lienzo entero en un PDF de una página. */
  async function download(kind: 'png' | 'pdf'): Promise<void> {
    const what = framed(kind === 'png' && picked.size + pickedFigures.size > 0);
    if (!what) return;
    const { sheet, frame } = what, wide = widthOf(frame), high = heightOf(frame), scale = Math.min(4, LARGEST / Math.max(wide, high));
    try {
      let file = await sketch.picture(sheet, frame, scale, kind === 'png' ? 'image/png' : 'image/jpeg');
      // Una unidad del papel es un píxel de pantalla: 96 por pulgada, y un punto son 72.
      if (kind === 'pdf') file = new Blob([pdfOf(new Uint8Array(await file.arrayBuffer()), { width: Math.ceil(wide * scale), height: Math.ceil(high * scale) }, wide * 0.75, high * 0.75)], { type: 'application/pdf' });
      await (await import('@/ui/save')).saveFile(file, `astra-${new Intl.DateTimeFormat('sv').format()}.${kind}`);
      status = kind === 'png' ? 'saved' : 'saved.pdf';
    } catch {
      status = 'save.failed';
    }
    if (!disposed) paint();
  }

  /** Mueve o amplía el papel. */
  let saving = 0;
  function look(next: View): void {
    view = next;
    placeField();
    clearTimeout(saving);
    saving = window.setTimeout(() => storage.set('view', view), 300);
    sketch.redraw();
    paint();
  }
  const middle = (): [number, number] => [host.clientWidth / 2, host.clientHeight / 2];
  function lookAtAll(): void {
    const pages = [store.state.page, ...others()], strokes = pages.flatMap((page) => page.strokes), frames = [...(strokes.length ? [frameOf(strokes)] : []), ...pages.flatMap((page) => page.figures ?? []).map(frameOfFigure)];
    look(frames.length ? fitted(joined(frames), host.clientWidth, host.clientHeight) : plainView);
  }

  const stopGestures = bindGestures(host, {
    pan: (dx, dy) => { if (!carrying) look(panned(eye(), dx, dy)); },
    zoom: (factor, x, y) => { if (!carrying) look(zoomed(eye(), factor, x, y)); },
    holds: () => tool === 'hand',
    writes: () => live,
    grip(now) { grip = now; aim(); },
    tap(x, y) {
      if (carrying) return;
      const thing = thingAt(...toPaper(eye(), [x, y]) as [number, number]);
      if (!thing) return;
      if (!isGroup(thing)) return pickFigure(thing);
      anchor = store.state.page.strokes[thing[0]!];
      typing = false;
      sketch.redraw();
      present();
    },
  });

  /** Con otra capa delante, lo elegido en la anterior ya no vale. */
  function switchTo(act: () => void): void {
    finish();
    picked = new Set();
    pickedFigures = new Set();
    loose = null;
    anchor = undefined;
    typing = false;
    cleanNow = [];
    act();
    readPage();
  }
  const opener = root.querySelector<HTMLInputElement>('.ink-open')!;
  /** Descarga unas capas, o la sesión, en un archivo. */
  async function takeOut(content: string, called = ''): Promise<void> {
    const name = called.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || new Intl.DateTimeFormat('sv').format();
    try {
      await (await import('@/ui/save')).saveFile(new Blob([content], { type: 'application/json' }), `astra-${name}.json`);
      status = 'saved';
    } catch {
      status = 'save.failed';
    }
    if (!disposed) paint();
  }
  async function takeIn(file: File): Promise<void> {
    const { items, session } = importFile(await file.text());
    if (disposed) return;
    if (session) return resume(session);
    if (items.some(isLayer)) return switchTo(() => { store.dispatch({ type: 'import', items }); lookAtAll(); });
    status = 'import.failed';
    paint();
  }

  /** Entra o sale de pantalla completa. Lo escrito no se mueve de donde se ve. */
  function fill(on: boolean): void {
    if (on === full) return;
    const { top } = host.getBoundingClientRect();
    full = on;
    panel = '';
    typing = false;
    storage.set('full', full);
    paint();
    look(panned(eye(), 0, top - host.getBoundingClientRect().top));
    // En un ordenador, también sin la ventana. En el móvil la app ya la ocupa toda.
    if (!matchMedia('(pointer: fine)').matches) return;
    if (full) void document.documentElement.requestFullscreen?.().catch(() => undefined);
    else if (document.fullscreenElement) void document.exitFullscreen();
  }
  /** Lo que se guarda en un archivo para seguir después, aquí o en otro sitio. */
  function sessionFile(): string {
    finish();
    remember();
    storage.set('view', eye());
    return exportSession(store.state.book, Object.fromEntries(DESK.map((name) => [name, storage.get(name)])));
  }
  /** Pone una sesión en lugar de la que hay. Deshacer devuelve lo escrito antes. */
  function resume({ book, desk }: { book: State['book']; desk: Readonly<Record<string, unknown>> }): void {
    // Lo leído, antes que las capas: así no se vuelve a leer.
    for (const name of DESK) storage.set(name, desk[name] ?? null);
    memory = createMemory(storage.get('read'));
    switchTo(() => store.dispatch({ type: 'open', book }));
    arrange();
    panel = '';
    status = 'opened';
    paint();
    // Puede venir de otra pantalla: si aquí no se ve nada, se busca.
    const looks = seen(eye(), host.clientWidth, host.clientHeight), { page } = store.state;
    if ((page.strokes.length || page.figures?.length) && !page.strokes.some((stroke) => meets(frameOf([stroke]), looks)) && !page.figures?.some((figure) => meets(frameOfFigure(figure), looks))) lookAtAll();
    refresh();
  }
  function typeLatex(): void {
    typing = !typing;
    chosen = undefined;
    show();
    paint();
    if (typing) root.querySelector<HTMLElement>('.ink-latex')!.focus();
  }
  function open(next: typeof panel): void {
    panel = next;
    paint();
  }
  /** Coge una herramienta. Lo desplegado se recoge: ya se ha elegido. */
  function take(next: string | number): void {
    finish();
    panel = '';
    back = null;
    tool = TOOLS.find((name) => name === next) ?? 'pen';
    storage.set('tool', tool);
    loose = null;
    if (tool !== 'select') select([]);
    if (tool === 'pen') {
      size = Number(next);
      storage.set('size', size);
    }
    paint();
  }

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
  /** Los trazos de una foto, listos para la hoja. Con `one`, son una sola fórmula por separados que estén: así la ha señalado el usuario. */
  function fromPhoto({ strokes, widths }: Found, one: boolean): Page {
    const { strokes: old } = store.state.page, bounds = old.length ? boundsOf(old, old.map((_, i) => i)) : undefined;
    const put = placed(strokes, bounds?.left ?? 0, bounds ? bounds.bottom + APART : 0), scale = widthOf(frameOf(put)) / Math.max(widthOf(frameOf(strokes)), 1);
    return { ...emptyPage, strokes: put, nibs: strokes.map((_, i) => (widths ? nibOf(widths[i]!, scale) : { size: PHOTO, photo: true })), ...(one && { bonds: [strokes.map((_, i) => i)] }) };
  }

  /** Lo que va tocando la goma se atenúa; se borra al levantarla, todo de una vez. */
  function rub({ points }: Trail): void {
    const [x, y] = points.slice(-2) as [number, number], reach = (ERASER + size / 2) / eye().zoom, [px, py] = toPaper(eye(), [x, y]) as [number, number];
    const more = touched(store.state.page.strokes, px, py, reach).filter((i) => !fading.has(i));
    const figures = (store.state.page.figures ?? []).filter((figure) => !rubbed.has(figure) && touchesFigure(figure, px, py, reach, touched));
    if (more.length || figures.length) {
      fading = new Set([...fading, ...more]);
      rubbed = new Set([...rubbed, ...figures]);
      sketch.redraw();
    }
    sketch.live({ x, y, reach: ERASER });
  }

  /** Lo que queda de las expresiones de las que salen esos trazos. */
  const restOf = (ones: readonly number[]): number[][] => { const out = new Set(ones); return groups.filter((group) => group.some((i) => out.has(i))).map((group) => group.filter((i) => !out.has(i))); };
  /** La expresión seleccionada entera, si es una y tiene varios trazos. */
  const pickedGroup = (): readonly number[] | undefined => {
    if (picked.size < 2 || pickedFigures.size) return undefined;
    const { strokes } = store.state.page;
    return groups.find((group) => group.length === picked.size && group.every((i) => picked.has(strokes[i]!)));
  };
  const pickedOnes = (): number[] => store.state.page.strokes.flatMap((stroke, i) => (picked.has(stroke) ? [i] : []));
  function select(strokes: Iterable<Stroke>, figures: Iterable<Figure> = []): void {
    picked = new Set(strokes);
    pickedFigures = new Set(figures);
    sketch.redraw();
    paint();
  }
  /** Deja lo seleccionado donde se ha arrastrado. */
  function dropPicked(): void {
    if (!drag) return;
    const { strokes } = store.state.page, chosenNow = pickedOnes(), { change } = drag, before = chosenNow.map((i) => strokes[i]!), after = before.map((stroke) => changeStroke(change, stroke));
    const figures = figuresNow(), chosenFigures = [...pickedFigures].map((figure) => figures.get(figure)!);
    drag = null;
    if (Math.hypot(change.dx, change.dy) * eye().zoom < 3 && change.wide === 1 && change.high === 1) return;
    relocate(before, after);
    picked = new Set(after);
    pickedFigures = new Set(chosenFigures);
    anchor = after[0] ?? anchor;
    store.dispatch({ type: 'move', strokes: chosenNow, to: after, figures, grows: growth(change), ...(loose && { together: loose }) });
  }
  /** Borra lo seleccionado. Si se está ajustando una expresión, se sigue con lo que queda de ella. */
  function dropAway(): void {
    const { strokes } = store.state.page, left = loose?.map((i) => strokes[i]!).filter((stroke) => !picked.has(stroke));
    store.dispatch({ type: 'erase', gone: pickedOnes(), figures: [...pickedFigures] });
    loose = left?.length ? left.map((stroke) => store.state.page.strokes.indexOf(stroke)) : null;
    if (left?.length) anchor = left[0];
    select([]);
  }
  /** Entra a mover los trazos de la expresión seleccionada uno a uno, o vuelve a tratarla entera. */
  function adjust(on: boolean): void {
    const { strokes } = store.state.page, group = on ? pickedGroup() : loose;
    loose = on && group ? group : null;
    if (group?.length) anchor = strokes[group[0]!];
    select(on ? [] : (group ?? []).flatMap((i) => (strokes[i] ? [strokes[i]] : [])));
    present();
  }
  /** Lo que hay en un punto. Primero lo pequeño: un plano, que lo tiene todo dentro, solo si no hay otra cosa. */
  function thingAt(x: number, y: number): Figure | readonly number[] | undefined {
    const { strokes, figures = [] } = store.state.page, near = NEAR / eye().zoom, groups = groupsIn(store.state.page), on = (figure: Figure): boolean => touchesFigure(figure, x, y, near / 2, touched);
    const groupOf = (reach: number): readonly number[] | undefined => { const [hit] = touched(strokes, x, y, reach); return hit === undefined ? undefined : groups.find((group) => group.includes(hit)); };
    const holds = ({ left, top, right, bottom }: Frame): boolean => x >= left && x <= right && y >= top && y <= bottom;
    return figures.findLast((figure) => figure.kind !== 'plane' && on(figure)) ?? groupOf(near / 2) ?? figures.findLast(on) ?? groupOf(near)
      ?? groups.find((group) => holds(boundsOf(strokes, group))) ?? figures.findLast((figure) => figure.kind === 'plane' && holds(frameOfFigure(figure)));
  }
  const isGroup = (thing: Figure | readonly number[]): thing is readonly number[] => Array.isArray(thing);
  /** Con el lápiz solo cuentan las líneas de las figuras: dentro de ellas, y sobre lo trazado, se sigue escribiendo. */
  function shapeAt(x: number, y: number): Figure | undefined {
    return store.state.page.figures?.findLast((figure) => figure.kind !== 'free' && figure.kind !== 'text' && touchesFigure(figure, x, y, 8 / eye().zoom, touched));
  }
  /** La herramienta a la que se vuelve al tocar fuera, si se seleccionó sin pedir la de seleccionar. */
  let back: (typeof TOOLS)[number] | null = null;
  function pickFigure(figure: Figure): void {
    const from = tool === 'select' ? back : tool === 'hand' ? 'hand' : 'pen';
    take('select');
    back = from;
    select([], [figure]);
  }
  /** El asa que hay ahí, si hay alguna. */
  function handleAt(x: number, y: number): { corner?: number; point?: number } | undefined {
    if (!picked.size && !pickedFigures.size) return undefined;
    const box = pickedBox(), { zoom } = eye();
    const [near] = handlesOf(aired(box), [...pickedFigures]).map((each) => ({ ...each, far: Math.hypot(each.x - x, each.y - y) * zoom })).sort((a, b) => a.far - b.far);
    // Dentro de lo seleccionado se mueve, aunque sea tan pequeño que las asas queden encima.
    const inner = near?.corner !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom;
    return near && near.far < GRAB && !inner ? near : undefined;
  }
  /** Si ahí se coge lo seleccionado. */
  function onPicked(x: number, y: number): boolean {
    if (!picked.size && !pickedFigures.size) return false;
    const { left, right, top, bottom } = pickedBox(), air = NEAR / eye().zoom;
    return x > left - air && x < right + air && y > top - air && y < bottom + air;
  }
  const pickedBox = (): Frame => joined([...[...picked].map((stroke) => frameOf([stroke])), ...[...pickedFigures].map(frameOfFigure)]);
  /** Por dónde va el ratón sin pulsar, y si algo lo tiene cogido para mover el papel. */
  let hover: readonly [number, number] | null = null, grip: Grip | undefined, aiming = 0;
  function overAt(x: number, y: number): Over | undefined {
    const handle = handleAt(x, y);
    if (handle) return handle;
    if (loose) return touchedLoose(x, y).length ? 'picked' : undefined;
    return onPicked(x, y) ? 'picked' : thingAt(x, y) ? 'thing' : undefined;
  }
  /** Pone el cursor que toca. Mientras se arrastra algo, se queda el que había. */
  function aim(): void {
    if (drag && !carrying) return;
    const over = hover && tool === 'select' && !lens.open ? overAt(...toPaper(eye(), hover) as [number, number]) : undefined;
    const cursor = cursorFor({ tool, sketching, reach: ERASER, over, grip: carrying ? 'moving' : grip });
    if (host.style.cursor !== cursor) host.style.cursor = cursor;
  }
  /** Los trazos sueltos que hay ahí, primero el más corto: es el que cuesta más acertar. */
  function touchedLoose(x: number, y: number): number[] {
    const { strokes } = store.state.page, near = touched(strokes, x, y, NEAR / 2 / eye().zoom), size = (i: number): number => { const frame = frameOf([strokes[i]!]); return widthOf(frame) + heightOf(frame); };
    return near.filter((i) => loose!.includes(i)).sort((a, b) => size(a) - size(b));
  }
  /** Rodea para elegir, o arrastra lo elegido. Un toque elige la expresión entera. */
  function choose({ points }: Trail, done: boolean): void {
    const paperPoints = toPaper(eye(), points), [sx, sy] = paperPoints as [number, number], [x, y] = paperPoints.slice(-2) as [number, number];
    const { strokes } = store.state.page;
    if (loose && points.length <= 4 && !drag) {
      const [hit] = handleAt(sx, sy) ? [] : touchedLoose(sx, sy);
      if (hit !== undefined) {
        const stroke = strokes[hit]!;
        if (!picked.has(stroke)) select([stroke]);
        drag = { x: sx, y: sy, change: still, box: joined([...picked].map((each) => frameOf([each]))) };
      } else if (!handleAt(sx, sy)) select([]);
    }
    if (points.length <= 4 && !drag && picked.size + pickedFigures.size) {
      const box = pickedBox();
      const near = handleAt(sx, sy);
      if (near) drag = { x: sx, y: sy, change: still, box, ...(near.corner !== undefined ? { corner: near.corner } : { point: near.point! }) };
      else if (onPicked(sx, sy)) {
        // Dentro del recuadro puede haber otra cosa, como un vector en su plano: si se coge ella, se mueve ella.
        const thing = loose ? undefined : thingAt(sx, sy), grabbed = [...pickedFigures].some((figure) => touchesFigure(figure, sx, sy, NEAR / 2 / eye().zoom, touched));
        if (thing && !grabbed && !isGroup(thing) && thing.kind !== 'plane' && !pickedFigures.has(thing)) select([], [thing]);
        drag = { x: sx, y: sy, change: still, box: pickedBox() };
      }
    }
    if (drag) {
      const dx = x - drag.x, dy = y - drag.y, only = alone();
      drag = { ...drag, change: drag.corner === undefined ? shifted(dx, dy) : resized(drag.box, drag.corner, dx, dy, (only !== undefined && only.kind !== 'text') || (loose !== null && picked.size === 1)) };
      // Un toque sin arrastrar no mueve: elige lo que haya debajo, aunque estuviera dentro de otra cosa.
      const tapped = done && !loose && drag.corner === undefined && drag.point === undefined && Math.hypot(dx, dy) * eye().zoom < 3;
      if (!tapped) {
        if (done) dropPicked();
        return sketch.redraw();
      }
      drag = null;
    }
    if (!done) return sketch.lasso(points);
    sketch.lasso(null);
    const figures = store.state.page.figures ?? [], wide = boundsOf([points], [0]), tap = Math.max(wide.right - wide.left, wide.bottom - wide.top) < 10;
    if (loose) {
      if (tap) return adjust(false);
      const own = new Set(loose);
      return select(strokes.filter((stroke, i) => own.has(i) && circled(paperPoints, ...middleOf(frameOf([stroke])))));
    }
    if (tap) {
      const thing = thingAt(x, y);
      if (!thing) return back ? take(back === 'pen' ? size : back) : select([]);
      if (!isGroup(thing)) return thing.kind === 'text' && pickedFigures.has(thing) ? write(thing.x, thing.y, thing) : select([], [thing]); // otro toque abre un texto
      anchor = strokes[thing[0]!];
      select(thing.map((i) => strokes[i]!));
      return present();
    }
    const inside = (frame: Frame): boolean => circled(paperPoints, ...middleOf(frame));
    select(strokes.filter((stroke) => inside(frameOf([stroke]))), figures.filter((figure) => inside(frameOfFigure(figure))));
  }

  /** El campo de un texto, en su sitio del papel. Al salir de él, el texto queda en el papel. */
  const field = root.querySelector<HTMLTextAreaElement>('.ink-text')!;
  let writing: { x: number; y: number; size: number; old: Figure | undefined } | null = null;
  function measure(text: string, letter: number): { width: number; height: number } {
    const pen = document.createElement('canvas').getContext('2d')!, lines = text.split('\n');
    pen.font = fontOf(letter);
    return { width: Math.max(...lines.map((line) => pen.measureText(line).width)), height: lines.length * letter * LEADING };
  }
  function placeField(): void {
    if (!writing) return;
    const { x, y, size: letter } = writing, { zoom, x: left, y: top } = eye(), { width, height } = measure(field.value || ' ', letter);
    Object.assign(field.style, { left: `${(x - left) * zoom}px`, top: `${(y - top) * zoom}px`, font: `${letter * zoom}px/${LEADING} system-ui, sans-serif`, width: `${(width + letter * 2) * zoom}px`, height: `${(height + letter * 0.4) * zoom}px` });
  }
  function write(x: number, y: number, old?: Figure): void {
    finish();
    writing = { x, y, size: old?.size ?? (size * LETTER) / eye().zoom, old };
    field.value = old?.kind === 'text' ? old.text : '';
    select([]);
    sketch.hide(old ?? null);
    field.hidden = false;
    placeField();
    paint();
    field.focus();
  }
  function finish(): void {
    if (!writing) return;
    const { x, y, size: letter, old } = writing, text = field.value.trimEnd().slice(0, TEXT);
    writing = null;
    field.hidden = true;
    sketch.hide(null);
    if (text) {
      if (old?.kind !== 'text' || old.text !== text) store.dispatch({ type: 'figure', figure: { kind: 'text', x, y, size: letter, text, ...measure(text, letter) }, ...(old && { instead: old }) });
    } else if (old) store.dispatch({ type: 'erase', gone: [], figures: [old] });
    paint();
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
  /** Lo que se sabía de unos trazos vale para ellos en su nuevo sitio. Si se mueve solo parte de una expresión, hay que volver a leerla. */
  function relocate(before: readonly Stroke[], after: readonly Stroke[]): void {
    const { strokes } = store.state.page, moved = new Set(before);
    if (restOf(strokes.flatMap((stroke, i) => (moved.has(stroke) ? [i] : []))).every((rest) => !rest.length) && !loose) scribe.rename(before, after);
    const place = new Map(before.map((stroke, i) => [stroke, after[i]!])), move = (strokes: ReadonlySet<Stroke>): Set<Stroke> => new Set([...strokes].flatMap((stroke) => [stroke, place.get(stroke) ?? stroke]));
    if (origin) origin = { ...origin, strokes: move(origin.strokes) };
    if (kept) kept = { ...kept, strokes: move(kept.strokes) };
  }

  const isShape = (name: string): name is Shape => SHAPES.some((shape) => shape === name);
  const sketched = (kind: Shape, { points }: Trail): ReturnType<typeof drawn> => {
    const [from, to] = [points.slice(0, 2), points.slice(-2)].map((point) => { const [x, y] = toPaper(eye(), point) as [number, number]; return kind === 'vector' ? snapped(planesHere(), x, y) : [x, y] as [number, number]; }) as [[number, number], [number, number]];
    return drawn(kind, from, to, (size * 0.7) / eye().zoom);
  };

  const stopCarry = bindCarry(host.parentElement!, host, {
    find(x, y, pointer) {
      // Con un lápiz, quedarse quieto es pensar: solo se levanta con la mano.
      if (lens.open || !(tool === 'hand' || (tool === 'pen' && pointer !== 'pen'))) return undefined;
      const [px, py] = toPaper(eye(), [x, y]) as [number, number], thing = tool === 'hand' ? thingAt(px, py) : shapeAt(px, py);
      if (thing || sketching) return thing;
      return groupsIn(store.state.page).find((group) => { const { left, right, top, bottom } = boundsOf(store.state.page.strokes, group); return px >= left && px <= right && py >= top && py <= bottom; });
    },
    lift(what, x, y) {
      const { strokes } = store.state.page, [px, py] = toPaper(eye(), [x, y]) as [number, number], thing = typeof what === 'number' ? groups[what] : what;
      if (!thing || (typeof what === 'number' && groupedFor !== store.state.page)) return;
      clearTimeout(resting);
      carrying = true;
      live = false; // lo que empezaba a escribirse no era un trazo
      sketch.live(null);
      peeking = false;
      panel = '';
      const frame = isGroup(thing) ? boundsOf(strokes, thing) : frameOfFigure(thing);
      lifted = { at: isGroup(thing) ? groups.indexOf(thing) : -1, frame };
      drag = { x: px, y: py, change: still, box: frame };
      if (!isGroup(thing)) return select([], [thing]);
      anchor = strokes[thing[0]!];
      select(thing.map((i) => strokes[i]!));
      present();
    },
    move(x, y) {
      if (!drag || !lifted) return;
      const [px, py] = toPaper(eye(), [x, y]) as [number, number];
      drag = { ...drag, change: shifted(px - drag.x, py - drag.y) };
      sketch.redraw();
      placeChips();
    },
    drop(done) {
      if (done) dropPicked();
      drag = null;
      lifted = null;
      const [figure] = pickedFigures;
      if (figure && done) pickFigure(figure); // queda seleccionada, con sus opciones
      else select([]);
      readPage();
      settleSoon();
      setTimeout(() => { carrying = false; aim(); }); // el lápiz y los gestos aún tienen que enterarse de que se ha soltado
    },
  });
  const stopPen = bindPen(host, {
    lift: () => (aid === 'offset' && tool === 'pen' ? LIFT : 0),
    move(trail) {
      if (carrying) return;
      const began = live !== (trail !== null);
      live = trail !== null;
      if (began) paint();
      if (!trail) {
        fading = new Set();
        rubbed = new Set();
        drag = null;
        sketch.lasso(null);
        sketch.shape(null);
        sketch.redraw();
        return sketch.live(null);
      }
      if (tool === 'select' && !trail.erases) return choose(trail, false);
      if (tool === 'text') return;
      if (isShape(tool)) return sketch.shape(sketched(tool, trail));
      if (tool === 'eraser' || trail.erases) return rub(trail);
      sketch.live({ stroke: trail.points, nib: { size: size * eye().zoom, force: trail.force }, aid: trail.touch && aid !== 'none' ? aid : undefined });
    },
    end(trail) {
      if (carrying) return;
      live = false;
      sketch.live(null);
      if (tool === 'select' && !trail.erases) return choose(trail, true);
      if (tool === 'text' && !trail.erases) {
        const [x, y] = toPaper(eye(), trail.points.slice(0, 2)) as [number, number], old = (store.state.page.figures ?? []).findLast((figure): figure is Text => figure.kind === 'text' && touchesFigure(figure, x, y, 4 / eye().zoom, touched));
        return old ? write(old.x, old.y, old) : write(x, y - (size * LETTER) / eye().zoom / 2);
      }
      if (isShape(tool) && !trail.erases) {
        const figure = sketched(tool, trail);
        sketch.shape(null);
        // Un toque sin arrastrar no dibuja nada.
        const { left, top, right, bottom } = frameOfFigure(figure);
        if (Math.hypot(right - left, bottom - top) * eye().zoom <= 8) return paint();
        store.dispatch({ type: 'figure', figure });
        if (hasOptions(figure.kind)) pickFigure(figure);
        return paint();
      }
      if (tool === 'eraser' || trail.erases) {
        const gone = [...fading], figures = [...rubbed];
        fading = new Set();
        rubbed = new Set();
        store.dispatch({ type: 'erase', gone, figures });
        return paint();
      }
      // Un toque en la línea de una figura la selecciona, en vez de dejar un punto.
      const { left, top, right, bottom } = frameOf([trail.points]), shape = Math.max(right - left, bottom - top) < 6 ? shapeAt(...toPaper(eye(), trail.points.slice(0, 2)) as [number, number]) : undefined;
      if (shape) return pickFigure(shape);
      if (sketching) return store.dispatch({ type: 'figure', figure: freehand(toPaper(eye(), trail.points), trail.force, size, neat, 1 / eye().zoom) });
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
  async function save(): Promise<void> {
    if (!reading.latex || !reading.box) return;
    const filming = lens.open && filmed, page = filming ? fromPhoto(filming.found, true) : pick(store.state.page, current());
    const data = pageCodec.encode(page), exact = !filming && typed() !== undefined;
    // Si se ha escrito algo más, la imagen ya no enseña lo mismo.
    const picture = filming ? filming.picture : origin && page.strokes.every((stroke) => origin!.strokes.has(stroke)) ? origin.picture : undefined;
    const drawn: Calculation = { expression: reading.latex, result: '', formula: packBox(reading.box), ...(exact && { exact: true }), ...(fits(data) && { data }) };
    // El navegador tarda en preparar la imagen, a veces un segundo: solo se espera aquí, que es donde hace falta.
    const image = await picture?.catch(() => undefined), calculation = image ? { ...drawn, image } : drawn;
    if (disposed) return;
    // Lo mismo, corregido: se cambia su nota en vez de añadir otra.
    if (!filming && kept && page.strokes.some((stroke) => kept!.strokes.has(stroke)) && kept.replace(calculation)) return;
    const replace = sheets.add(calculation);
    if (replace && !filming) kept = { strokes: new Set(page.strokes), replace };
  }
  /** Lo que ya leyó el modelo de unos trazos: los mismos no se leen dos veces. */
  const readBefore = new WeakMap<readonly Stroke[], readonly Token[]>();
  const lens = createLens(root, storage, {
    nameOf: (kind) => i18n.t(`filter.${kind}`),
    write(found, picture, one) {
      origin = { strokes: new Set(bring(fromPhoto(found, one))), picture };
      status = 'photo.reading';
      paint();
    },
    drop: () => watcher.cancel(),
    async follow(found, picture, current) {
      const tokens = readBefore.get(found.strokes) ?? (watcher.ready ? await lookAlong(found.strokes, (span, lane) => (current() ? watcher.read(span, lane) : Promise.resolve(null)), watcher.lanes) : null);
      if (!current() || disposed || !lens.open || !tokens?.length) return false;
      readBefore.set(found.strokes, tokens);
      const read = likelier(tokens);
      filmed = { found, tokens: read, picture };
      display(fromImage(read, undefined));
      return true;
    },
    keep() {
      if (!filmed) return;
      const strokes = bring(fromPhoto(filmed.found, true));
      scribe.learn(strokes, filmed.tokens);
      origin = { strokes: new Set(strokes), picture: filmed.picture };
    },
    changed(notice, closed) {
      status = notice;
      if (closed) {
        display(blank);
        readPage();
      } else {
        if (lens.open) { scribe.want([]); watcher.prepare(); } // el lector, para la cámara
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
    drop: () => dropAway(),
    adjust: (on) => adjust(on === 'on'),
    marks: (marks) => reshape(['triangle', 'angle'], (figure) => ({ ...figure, marks: MARKS.find((name) => name === marks) ?? 'none' })),
    letter(at, text) { letterAt = Number(at); setLetter(letterAt, text); },
    greek(text) {
      if (alone()?.kind === 'vector') return reshape(['vector'], (figure) => ({ ...figure, name: text }));
      setLetter(letterAt, text);
    },
    divide: (side, text) => {
      const count = Number(text);
      if (Number.isInteger(count) && count >= 1 && count <= DIVISIONS) reshape(['plane'], (plane) => ({ ...plane, [side]: count }));
    },
    axis: (at, text) => reshape(['plane'], (plane) => ({ ...plane, names: at === '0' ? [text.slice(0, NAMED), plane.names[1]] : [plane.names[0], text.slice(0, NAMED)] })),
    flip: (what) => reshape(['plane'], (plane) => ({ ...plane, [what]: !plane[what as 'grid'] })),
    vectorName: (_, text) => reshape(['vector'], (vector) => ({ ...vector, name: text.slice(0, NAMED) })),
    parts: () => reshape(['vector'], (vector) => ({ ...vector, parts: !vector.parts })),
    // Una coordenada escrita, en el plano que tiene debajo.
    end(which, text) {
      const value = Number(text.replace(',', '.'));
      if (text.trim() && Number.isFinite(value) && Math.abs(value) <= 10 * DIVISIONS) reshape(['vector'], (vector) => {
        const plane = planeUnder(planesHere(), vector);
        if (!plane) return vector;
        const at = which.startsWith('b') ? 1 : 0, now = inPlane(plane, vector.x + at * vector.width, vector.y + at * vector.height);
        now[which.endsWith('y') ? 1 : 0] = value;
        return withPoint(vector, at, ...onPaper(plane, ...now));
      });
    },
    // Del origen hacia dentro, para moverlo después.
    addVector() {
      const plane = alone();
      if (plane?.kind !== 'plane') return;
      const [x, y] = onPaper(plane, 0, 0), [ex, ey] = onPaper(plane, Math.min(2, plane.across), Math.min(3, plane.up)), vector = drawn('vector', [x, y], [ex, ey], plane.size);
      store.dispatch({ type: 'figure', figure: vector });
      select([], [vector]);
    },
    unite() {
      const ones = pickedOnes();
      anchor = store.state.page.strokes[ones[0]!];
      store.dispatch({ type: 'bond', strokes: ones, rest: restOf(ones) });
      select([]);
    },
    // Lo seleccionado, o la expresión actual, pasa de la letra a LaTeX y al revés.
    print() {
      const ones = picked.size ? pickedOnes() : [...current()];
      if (!ones.length) return;
      anchor = store.state.page.strokes[ones[0]!];
      store.dispatch({ type: 'print', strokes: ones, rest: restOf(ones), on: !isPrinted(store.state.page, ones) });
      select([]);
      readPage();
    },
    twin() {
      const { strokes, nibs, figures = [] } = store.state.page, ones = pickedOnes(), aside = 24 / eye().zoom, before = strokes.length, copies = [...pickedFigures].map((figure) => changeFigure(figure, shifted(aside, aside)));
      store.dispatch({ type: 'add', page: { ...emptyPage, strokes: ones.map((i) => strokes[i]!.map((value) => value + aside)), nibs: ones.map((i) => nibs[i] ?? null), figures: copies } });
      anchor = store.state.page.strokes[before] ?? anchor;
      select(store.state.page.strokes.slice(before), store.state.page.figures?.slice(figures.length));
    },
    clean() {
      cleaned = !cleaned;
      panel = '';
      storage.set('clean', cleaned);
      refresh();
      paint();
    },
    download(kind) { open(''); void download(kind === 'pdf' ? 'pdf' : 'png'); },
    // Pulsar el que ya está abierto, o «Más» desde uno de los suyos, lo cierra.
    panel(name) {
      const same = name === panel || (name === 'menu' && (panel === 'paper' || panel === 'layers'));
      open(same ? '' : PANELS.find((known) => known === name) ?? '');
    },
    // El lápiz, si ya se está usando, enseña sus opciones.
    pen() {
      if (tool === 'pen') return open(panel === 'pen' ? '' : 'pen');
      take(size);
    },
    fold() {
      if (full) storage.set('fullFormula', fullFormula = !fullFormula);
      else storage.set('folded', folded = !folded);
      typing = false;
      chosen = undefined;
      show();
      paint();
    },
    full: () => fill(!full),
    peek(at) {
      const [first] = groups[Number(at)] ?? [], stroke = store.state.page.strokes[first ?? -1];
      if (!stroke) return;
      const same = peeking && groups[Number(at)] === current();
      anchor = stroke;
      typing = false;
      peeking = !same;
      sketch.redraw();
      present();
    },
    // Pasa de escribir fórmulas a dibujar, siempre con el lápiz en la mano.
    sketching() {
      storage.set('sketching', sketching = !sketching);
      peeking = false;
      take(size);
      status = sketching ? 'mode.draw' : 'mode.write';
      paint();
    },
    shut: () => peek(false),
    // Corregir se hace abajo, así que se despliega.
    correct() {
      peeking = false;
      if (full) storage.set('fullFormula', fullFormula = true);
      else storage.set('folded', folded = false);
      if (!typing) typeLatex();
    },
    zooming() { storage.set('zooming', zooming = !zooming); paint(); },
    layer: () => switchTo(() => store.dispatch({ type: 'layer', name: '' })),
    folder: () => store.dispatch({ type: 'folder', name: '' }),
    use: (id) => switchTo(() => store.dispatch({ type: 'use', id: Number(id) })),
    hide: (id) => store.dispatch({ type: 'hide', id: Number(id) }),
    indent: (id) => store.dispatch({ type: 'indent', id: Number(id) }),
    up: (id) => store.dispatch({ type: 'shift', id: Number(id), by: -1 }),
    down: (id) => store.dispatch({ type: 'shift', id: Number(id), by: 1 }),
    dropItem: (id) => switchTo(() => store.dispatch({ type: 'drop', id: Number(id) })),
    rename: (id, name) => store.dispatch({ type: 'rename', id: Number(id), name }),
    take(id) { const items = blockOf(store.state.book.items, Number(id)); void takeOut(exportItems(items), items[0]?.name); },
    session() { open(''); void takeOut(sessionFile()); },
    bringIn: () => opener.click(),
    kind: (kind) => setPaper({ kind: kind as Paper['kind'] }),
    gap: (_, value) => setPaper({ gap: Number(value) }),
    notebook: () => setPaper({ notebook: !paper.notebook, ...(!paper.notebook && paper.kind === 'blank' && { kind: 'lines' as const }) }),
    magnet: () => setPaper({ magnet: !paper.magnet }),
    aid(next) { aid = AIDS.find((name) => name === next) ?? 'none'; storage.set('aid', aid); paint(); },
    tool: (next) => take(next),
    clear() { panel = ''; store.dispatch({ type: 'clear' }); },
    picture() { panel = ''; lens.actions['picture']!('', ''); },
    copy: () => void copy(),
    typing: () => typeLatex(),
    type: (_, text) => store.dispatch({ type: 'type', strokes: current(), text }),
    save: () => void save(),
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
    const group = still && groups.find((each) => each.includes(strokes.indexOf(still)) && each.length === page.strokes.length);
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

  // En táctil, el ratón de mentira llega al levantar el dedo y le quitaría el foco al texto recién abierto.
  // Al volver al papel, lo desplegado se recoge.
  // Antes que nadie: con la mano, el gesto se queda el aviso y no llegaría aquí.
  host.parentElement!.addEventListener('pointerdown', ({ target }) => {
    if (!host.contains(target as Element)) return;
    if (peeking) peek(false);
    if (panel) open('');
  }, { signal: stop.signal, capture: true });
  host.addEventListener('mousedown', (event) => event.preventDefault(), { signal: stop.signal });
  // Una vez por fotograma. Un dedo no tiene cursor.
  host.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || event.buttons) return;
    const { left, top } = host.getBoundingClientRect();
    hover = [event.clientX - left, event.clientY - top];
    aiming ||= requestAnimationFrame(() => { aiming = 0; aim(); });
  }, { signal: stop.signal });
  field.addEventListener('input', placeField, { signal: stop.signal });
  field.addEventListener('blur', finish, { signal: stop.signal });
  field.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.stopPropagation(); field.blur(); } }, { signal: stop.signal });
  opener.addEventListener('change', () => {
    const [file] = opener.files ?? [];
    opener.value = '';
    if (file) void takeIn(file);
  }, { signal: stop.signal });
  document.addEventListener('keydown', (event) => {
    if ((event.key === 'Delete' || event.key === 'Backspace') && picked.size + pickedFigures.size && host.clientWidth && !isEditing()) {
      event.preventDefault();
      return dropAway();
    }
    if (event.key === 'Escape' && host.clientWidth && !isEditing() && (panel || peeking || loose || full)) return panel ? open('') : peeking ? peek(false) : loose ? adjust(false) : fill(false);
    if (!(event.ctrlKey || event.metaKey) || !host.clientWidth || isEditing() || lens.open) return;
    const act = { z: event.shiftKey ? 'redo' : 'undo', y: 'redo' }[event.key.toLowerCase()] as 'undo' | 'redo' | undefined;
    if (act) { select([]); event.preventDefault(); store.dispatch({ type: act }); }
  }, { signal: stop.signal });

  // Al dejar la app no se pierde lo que estaba a medias: un texto abierto, o por dónde se iba.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    finish();
    remember();
    if (view) storage.set('view', view);
  }, { signal: stop.signal });
  // Al abrirse el teclado el papel se encoge: el texto que se escribe sube hasta que se ve.
  const shrunk = new ResizeObserver(() => {
    if (!writing || !host.clientHeight) return;
    host.parentElement!.scrollTop = 0;
    const over = field.offsetTop + field.offsetHeight + 16 - host.clientHeight;
    if (over > 0) look(panned(eye(), 0, -Math.min(over, Math.max(field.offsetTop - 64, 0))));
  });
  shrunk.observe(host);
  // Salir con Escape o desde el sistema cuenta igual.
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) fill(false); }, { signal: stop.signal });

  const theme = new MutationObserver(refresh);
  theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  const stopLanguage = i18n.subscribe(paint);
  paint();
  // Sin esperar al lector: lo que ya se leyó otro día se ve enseguida como se dejó.
  readPage();
  if (groups.length && groups.every((group) => scribe.reading(store.state.page, group)?.latex)) {
    status = '';
    paint();
  }

  return () => {
    disposed = true;
    clearTimeout(remembering);
    clearTimeout(waiting);
    clearTimeout(saving);
    clearTimeout(resting);
    theme.disconnect();
    shrunk.disconnect();
    unsubscribe();
    watcher.dispose();
    lens.dispose();
    stopOpening();
    stop.abort();
    stopPen();
    stopCarry();
    cancelAnimationFrame(aiming);
    stopGestures();
    stopActions();
    stopLanguage();
    sketch.dispose();
  };
};

export default mount;
