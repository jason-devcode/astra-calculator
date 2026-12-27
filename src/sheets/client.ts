import type { Calculation, Dispose, I18n, KeyValueStore, Replace } from '@/core/contracts';
import { createStore } from '@/core/store';
import { bindActions, bindView } from '@/ui/hyper';
import { createImages } from './images';
import { codec, ENTRY_LIMIT, initialState, nextId, opened, reduce, type Action, type Saved, type State } from './model';
import { createPresenter } from './presenter';

interface Options {
  readonly storage: KeyValueStore;
  readonly i18n: I18n;
  titleOf(calculator: string): string;
  /** Vuelve a la calculadora con lo que guardó. */
  open(calculator: string, data: unknown, replace: Replace): void;
}

const TOAST_MS = 4000;

/** La app de Android no descarga lo que crea la propia página. */
const canDownload = (): boolean => !('__TAURI_INTERNALS__' in window && /Android/.test(navigator.userAgent));

/** Conecta el panel de hojas. `add` guarda una cuenta en la hoja abierta sin interrumpir a quien calcula. */
export function mountSheets(root: HTMLElement, { storage, i18n, titleOf, open: reopen }: Options): { add(calculator: string, calculation: Calculation): Replace | undefined; dispose: Dispose } {
  const panel = root.querySelector<HTMLElement>('#sheets')!;
  const toast = root.querySelector<HTMLElement>('.toast')!;
  const store = createStore<State, Action>(codec.decode(storage.get('sheets')) ?? initialState, reduce);
  const present = createPresenter(i18n, titleOf);
  const patch = bindView(root);
  const images = createImages();
  let list = false;
  let exporting: '' | 'busy' | 'failed' = '';
  let unsaved = false;
  let timer = 0;

  const render = (): void => {
    const view = present(store.state, list);
    patch({ ...view, unsaved, canExport: view['hasAny'] === true && canDownload(), exportFailed: exporting === 'failed', toast: i18n.t(unsaved ? 'unsaved' : store.state.full ? 'full' : 'added', { title: String(view['name']) }) });
    watchEntries();
  };
  /** Al asomar en la pantalla, una nota pone su imagen y su fórmula: una hoja puede tener cientos. */
  async function fill(article: HTMLElement): Promise<void> {
    const entry = entryOf(Number(article.dataset['entry']));
    if (!entry?.calculation) return;
    const { pictured, formula } = entry.calculation;
    if (formula !== undefined) {
      const [{ draw, settle }, { unpackBox }] = await Promise.all([import('@/ui/math'), import('@/ui/math-pack')]);
      const box = unpackBox(formula), place = article.querySelector<HTMLElement>('.sheets-formula')!;
      if (box) { place.replaceChildren(draw(box)); settle(place); }
    }
    const image = pictured && await images.get(entry.id).catch(() => undefined);
    if (!image) return;
    const bitmap = await createImageBitmap(image), canvas = article.querySelector('canvas')!;
    Object.assign(canvas, { width: bitmap.width, height: bitmap.height });
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    bitmap.close();
  }
  const entryOf = (id: number) => store.state.sheets.flatMap(({ entries }) => entries).find((entry) => entry.id === id);
  const seen = new IntersectionObserver((changes) => {
    for (const { target, isIntersecting } of changes) {
      if (!isIntersecting) continue;
      seen.unobserve(target);
      void fill(target as HTMLElement);
    }
  }, { rootMargin: '200px' });
  /** Las notas recién dibujadas, para llenarlas cuando se vean. */
  const watched = new WeakSet<Element>();
  function watchEntries(): void {
    for (const article of panel.querySelectorAll('article')) if (!watched.has(article)) { watched.add(article); seen.observe(article); }
  }

  const replaceOf = (id: number, calculator: string): Replace => ({ image, exact: _, ...calculation }) => {
    if (!entryOf(id)) return false;
    if (image) void images.put(id, image).catch(() => undefined);
    store.dispatch({ type: 'replace', id, calculation: { calculator, ...calculation } });
    say();
    return true;
  };

  function say(): void {
    hideToast();
    toast.showPopover();
    timer = window.setTimeout(hideToast, TOAST_MS);
  }

  /** Todas las hojas, con sus imágenes, en un archivo. */
  async function save(): Promise<void> {
    if (exporting === 'busy') return;
    exporting = 'busy';
    try {
      const [{ filesOf }, { zip }] = await Promise.all([import('./export'), import('@/core/zip')]);
      const date = new Intl.DateTimeFormat(i18n.lang, { dateStyle: 'medium', timeStyle: 'short' });
      const file = zip(await filesOf(store.state.sheets, ({ title }) => title || i18n.t('untitled'), (at) => date.format(at), (id) => images.get(id)));
      // En sueco la fecha va como en ISO, con el día de aquí.
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: `astra-${new Intl.DateTimeFormat('sv').format()}.zip` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      exporting = '';
    } catch {
      exporting = 'failed';
    }
    render();
  }

  const show = (next: boolean): void => {
    list = next;
    render();
  };
  const hideToast = (): void => {
    clearTimeout(timer);
    toast.hidePopover();
  };
  const open = (): void => {
    hideToast();
    show(false);
    panel.showPopover();
  };
  const focusFirst = (): void => panel.querySelector('textarea')?.focus();

  const stopActions = bindActions(root, {
    list: () => show(true),
    open(id) {
      store.dispatch({ type: 'open', id: Number(id) });
      show(false);
    },
    create() {
      store.dispatch({ type: 'create' });
      show(false);
    },
    title: (_, text) => store.dispatch({ type: 'title', text }),
    note: (id, text) => store.dispatch({ type: 'note', id: Number(id), text }),
    reopen(id) {
      const calculation = entryOf(Number(id))?.calculation;
      panel.hidePopover();
      if (calculation) reopen(calculation.calculator, calculation.data, replaceOf(Number(id), calculation.calculator));
    },
    export: () => void save(),
    review: (id) => store.dispatch({ type: 'review', id: Number(id) }),
    remove: (id) => store.dispatch({ type: 'remove', id: Number(id) }),
    removeSheet: () => store.dispatch({ type: 'removeSheet' }),
    undo: () => store.dispatch({ type: 'undo' }),
    write() {
      const first = opened(store.state).entries[0];
      const blank = first && !first.calculation && !first.note; // ya hay una por escribir
      if (!blank) store.dispatch({ type: 'write', at: Date.now() });
      if (!store.state.full) focusFirst();
    },
    show: open,
    annotate() {
      open();
      focusFirst();
    },
  });

  const openers = new AbortController();
  document.addEventListener('click', (event) => {
    if ((event.target as Element).closest('[data-open-sheets]')) open();
  }, openers);

  const subscriptions = [
    store.subscribe((state) => {
      unsaved = !storage.set('sheets', codec.encode(state));
      render();
    }),
    i18n.subscribe(render),
  ];
  render();
  // Lo borrado en otra sesión ya no se puede deshacer: su imagen sobra.
  void images.keep(new Set(store.state.sheets.flatMap(({ entries }) => entries.map(({ id }) => id)))).catch(() => undefined);

  return {
    add(calculator, { expression, result, detail, data, formula, image, exact }) {
      const id = nextId(store.state.sheets), fits = opened(store.state).entries.length < ENTRY_LIMIT;
      const calculation: Saved = { calculator, expression, result, ...(detail && { detail }), ...(data !== undefined && { data }), ...(formula !== undefined && { formula }), ...(image && { pictured: true }) };
      if (image && fits) void images.put(id, image).catch(() => { unsaved = true; render(); });
      store.dispatch({ type: 'add', at: Date.now(), calculation, ...(exact && { reviewed: true }) });
      say();
      return fits ? replaceOf(id, calculator) : undefined;
    },
    dispose() {
      for (const unsubscribe of subscriptions) unsubscribe();
      stopActions();
      seen.disconnect();
      openers.abort();
      hideToast();
    },
  };
}
