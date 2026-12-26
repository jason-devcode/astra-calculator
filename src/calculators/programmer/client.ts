import type { Mount } from '@/core/contracts';
import { persist, persistPart, restore } from '@/core/persist';
import { createStore } from '@/core/store';
import { bindCaret } from '@/ui/caret';
import { bindFit } from '@/ui/fit';
import { keepRow } from '@/ui/history';
import { bindActions, bindView, isEditing } from '@/ui/hyper';
import { codecs, session, SESSION_KEYS } from './codecs';
import type { Base, Width } from './contracts';
import { initialState, reduce, tidy, type Action, type State } from './engine';
import { createPresenter } from './view-model';
import { format, parseNumber } from './word';

const BASES: readonly unknown[] = [2, 8, 10, 16];
const WIDTHS: readonly unknown[] = [8, 16, 32, 64];

const mount: Mount = (root, { storage, i18n, sheets }) => {
  const base = storage.get('base');
  const width = storage.get('width');
  const signed = storage.get('signed') !== false; // con signo salvo que se haya elegido lo contrario
  const settings: State = {
    ...initialState, ...restore<State>(storage, codecs), signed,
    ...(BASES.includes(base) && { base: base as Base }),
    ...(WIDTHS.includes(width) && { width: width as Width }),
  };
  const unfinished = session.decode(storage.get('session'));
  const store = createStore<State, Action>(unfinished?.width === settings.width ? tidy({ ...settings, ...unfinished }) : settings, reduce);

  const present = createPresenter(i18n);
  const patch = bindView(root);
  let tab = storage.get('tab') === 'bits' ? 'bits' : 'pad';
  const { fit, dispose: stopFit } = bindFit(root);
  const render = (): void => {
    patch({ ...present(store.state), tab });
    fit();
  };
  const send = store.dispatch;

  const stopActions = bindActions(root, {
    digit: (arg) => send({ type: 'digit', digit: Number(arg) }),
    op: (id) => send({ type: 'operation', id }),
    do: (type) => send({ type } as Action),
    bit: (arg) => send({ type: 'bit', index: Number(arg) }),
    memory: (op) => send({ type: 'memory', op } as Action),
    recall: (arg) => send({ type: 'recall', index: Number(arg) }),
    keep: (arg) => keepRow(sheets, present(store.state), arg),
    base(arg) {
      send({ type: 'base', base: Number(arg) as Base });
      storage.set('base', store.state.base);
    },
    width(arg) {
      send({ type: 'width', width: Number(arg) as Width });
      storage.set('width', store.state.width);
    },
    sign(arg) {
      send({ type: 'sign', signed: arg === 'signed' });
      storage.set('signed', store.state.signed);
    },
    tab(arg) {
      tab = arg;
      storage.set('tab', tab);
      render();
    },
  });

  const stopCaret = bindCaret(root, {
    thousands: () => i18n.t('thousands'),
    current: () => store.state.caret,
    place: (after) => send({ type: 'caret', after }),
  });

  const clipboard = new AbortController();
  document.addEventListener('copy', (event) => {
    if (isEditing() || getSelection()?.toString() || store.state.error) return; // copia normal de lo seleccionado
    event.clipboardData?.setData('text/plain', format(store.state.value, store.state.base, store.state.width, store.state.signed));
    event.preventDefault();
  }, clipboard);
  document.addEventListener('paste', (event) => {
    if (isEditing()) return;
    const value = parseNumber(event.clipboardData?.getData('text/plain') ?? '', store.state.base, i18n.t('thousands'));
    if (value !== null) send({ type: 'enter', value });
  }, clipboard);

  const subscriptions = [
    persist(store, storage, codecs),
    persistPart(store, storage, 'session', SESSION_KEYS, session.encode),
    store.subscribe(render),
    i18n.subscribe(render),
  ];
  render();
  return () => {
    for (const unsubscribe of subscriptions) unsubscribe();
    stopActions();
    stopCaret();
    stopFit();
    clipboard.abort();
  };
};

export default mount;
