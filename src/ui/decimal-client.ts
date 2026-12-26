import type { Dispose, Services } from '@/core/contracts';
import { formatDecimal, localize } from '@/core/decimal';
import type { decimalCodecs } from '@/core/decimal-codecs';
import type { DecimalAction, DecimalState } from '@/core/decimal-engine';
import { parsePasted } from '@/core/entry';
import { persist, persistPart, restore } from '@/core/persist';
import { createStore, type Store } from '@/core/store';
import { bindCaret } from './caret';
import { bindFit } from './fit';
import { keepRow } from './history';
import { bindActions, bindView, isEditing, type Handlers, type View } from './hyper';

interface Options<C extends object, S extends DecimalState<C>, A> {
  readonly initial: S;
  reduce(state: S, action: A | DecimalAction): S;
  readonly codecs: ReturnType<typeof decimalCodecs<C>>;
  present(state: S): View;
  /** Acciones propias de la calculadora, además de las comunes. */
  handlers?(store: Store<S, A | DecimalAction>): Handlers;
}

/** Conecta una calculadora de decimales: teclas, cursor, portapapeles, guardado e idioma. */
export function mountDecimal<C extends object, S extends DecimalState<C>, A = never>(
  root: HTMLElement,
  { storage, i18n, sheets }: Services,
  { initial, reduce, codecs, present, handlers }: Options<C, S, A>,
): Dispose {
  const { session, ...kept } = codecs;
  const store = createStore<S, A | DecimalAction>({
    ...initial, ...restore<Pick<DecimalState<C>, 'history' | 'memory'>>(storage, kept), ...session.decode(storage.get('session')),
  }, reduce);
  const patch = bindView(root);
  const { fit, dispose: stopFit } = bindFit(root);
  const render = (): void => {
    patch(present(store.state));
    fit();
  };
  const send = store.dispatch;

  const stopActions = bindActions(root, {
    digit: (arg) => send({ type: 'digit', digit: Number(arg) }),
    op: (id) => send({ type: 'operation', id }),
    do: (type) => send({ type } as DecimalAction),
    memory: (op) => send({ type: 'memory', op } as DecimalAction),
    recall: (arg) => send({ type: 'recall', index: Number(arg) }),
    keep: (arg) => keepRow(sheets, present(store.state), arg),
    ...handlers?.(store),
  });

  const stopCaret = bindCaret(root, {
    thousands: () => i18n.t('thousands'),
    current: () => store.state.caret,
    place: (after) => send({ type: 'caret', after }),
  });

  const clipboard = new AbortController();
  document.addEventListener('copy', (event) => {
    if (isEditing() || getSelection()?.toString() || store.state.error) return; // copia normal de lo seleccionado
    event.clipboardData?.setData('text/plain', localize(formatDecimal(store.state.value, store.state.exponential), '', i18n.t('point')));
    event.preventDefault();
  }, clipboard);
  document.addEventListener('paste', (event) => {
    if (isEditing()) return;
    const value = parsePasted(event.clipboardData?.getData('text/plain') ?? '', i18n.t('thousands'), i18n.t('point'));
    if (value) send({ type: 'enter', value });
  }, clipboard);

  const subscriptions = [
    persist<Pick<DecimalState<C>, 'history' | 'memory'>>(store, storage, kept),
    persistPart<S>(store, storage, 'session', ['value', 'note', 'tokens', 'mode', 'repeat', 'entry', 'caret'], session.encode),
    store.subscribe(render), i18n.subscribe(render),
  ];
  render();
  return () => {
    for (const unsubscribe of subscriptions) unsubscribe();
    stopActions();
    stopCaret();
    stopFit();
    clipboard.abort();
  };
}
