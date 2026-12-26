import type { Calculation, Dispose, I18n, KeyValueStore } from '@/core/contracts';
import { createStore } from '@/core/store';
import { bindActions, bindView } from '@/ui/hyper';
import { codec, initialState, opened, reduce, type Action, type State } from './model';
import { createPresenter } from './presenter';

interface Options {
  readonly storage: KeyValueStore;
  readonly i18n: I18n;
  titleOf(calculator: string): string;
  /** Vuelve a la calculadora con lo que guardó. */
  open(calculator: string, data: unknown): void;
}

const TOAST_MS = 4000;

/** Conecta el panel de hojas. `add` guarda una cuenta en la hoja abierta sin interrumpir a quien calcula. */
export function mountSheets(root: HTMLElement, { storage, i18n, titleOf, open: reopen }: Options): { add(calculator: string, calculation: Calculation): void; dispose: Dispose } {
  const panel = root.querySelector<HTMLElement>('#sheets')!;
  const toast = root.querySelector<HTMLElement>('.toast')!;
  const store = createStore<State, Action>(codec.decode(storage.get('sheets')) ?? initialState, reduce);
  const present = createPresenter(i18n, titleOf);
  const patch = bindView(root);
  let list = false;
  let unsaved = false;
  let timer = 0;

  const render = (): void => {
    const view = present(store.state, list);
    patch({ ...view, unsaved, toast: i18n.t(unsaved ? 'unsaved' : store.state.full ? 'full' : 'added', { title: String(view['name']) }) });
  };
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
      const calculation = opened(store.state).entries.find((entry) => entry.id === Number(id))?.calculation;
      panel.hidePopover();
      if (calculation) reopen(calculation.calculator, calculation.data);
    },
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

  return {
    add(calculator, calculation) {
      const { expression, result, detail, data } = calculation;
      store.dispatch({ type: 'add', at: Date.now(), calculation: { calculator, expression, result, ...(detail && { detail }), ...(data !== undefined && { data }) } });
      hideToast();
      toast.showPopover();
      timer = window.setTimeout(hideToast, TOAST_MS);
    },
    dispose() {
      for (const unsubscribe of subscriptions) unsubscribe();
      stopActions();
      openers.abort();
      hideToast();
    },
  };
}
