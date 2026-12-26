import type { Mount } from '@/core/contracts';
import { formatDecimal, localize } from '@/core/decimal';
import { parsePasted } from '@/core/entry';
import { persist, restore } from '@/core/persist';
import { createStore } from '@/core/store';
import { bindCaret } from '@/ui/caret';
import { bindActions, bindView } from '@/ui/hyper';
import { codecs } from './codecs';
import type { Angle } from './contracts';
import { initialState, reduce, type Action, type State } from './engine';
import { createPresenter } from './view-model';

const ANGLES: readonly unknown[] = ['deg', 'rad', 'grad'];

const mount: Mount = (root, { storage, i18n }) => {
  const angle = storage.get('angle');
  const store = createStore<State, Action>({
    ...initialState, ...restore<State>(storage, codecs),
    ...(ANGLES.includes(angle) && { angle: angle as Angle }),
    exponential: storage.get('scientific') === true,
  }, reduce);

  const present = createPresenter(i18n);
  const patch = bindView(root);
  const render = (): void => patch(present(store.state));
  const send = store.dispatch;

  const stopActions = bindActions(root, {
    digit: (arg) => send({ type: 'digit', digit: Number(arg) }),
    op: (id) => send({ type: 'operation', id }),
    do: (type) => send({ type } as Action),
    memory: (op) => send({ type: 'memory', op } as Action),
    recall: (arg) => send({ type: 'recall', index: Number(arg) }),
    angle(arg) {
      send({ type: 'angle', angle: arg as Angle });
      storage.set('angle', arg);
    },
    notation(arg) {
      send({ type: 'notation', exponential: arg === 'scientific' });
      storage.set('scientific', store.state.exponential);
    },
  });

  const stopCaret = bindCaret(root, {
    thousands: () => i18n.t('thousands'),
    current: () => store.state.caret,
    place: (after) => send({ type: 'caret', after }),
  });

  const clipboard = new AbortController();
  document.addEventListener('copy', (event) => {
    if (getSelection()?.toString() || store.state.error) return; // copia normal de lo seleccionado
    event.clipboardData?.setData('text/plain', localize(formatDecimal(store.state.value, store.state.exponential), '', i18n.t('point')));
    event.preventDefault();
  }, clipboard);
  document.addEventListener('paste', (event) => {
    const value = parsePasted(event.clipboardData?.getData('text/plain') ?? '', i18n.t('thousands'), i18n.t('point'));
    if (value) send({ type: 'enter', value });
  }, clipboard);

  const subscriptions = [persist(store, storage, codecs), store.subscribe(render), i18n.subscribe(render)];
  render();
  return () => {
    for (const unsubscribe of subscriptions) unsubscribe();
    stopActions();
    stopCaret();
    clipboard.abort();
  };
};

export default mount;
