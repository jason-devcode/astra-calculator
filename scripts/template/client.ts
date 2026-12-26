import type { Mount } from '@/core/contracts';
import { createStore } from '@/core/store';
import { bindActions, bindView } from '@/ui/hyper';

const mount: Mount = (root) => {
  const store = createStore({ value: 0 }, (state, step: number) => ({ value: state.value + step }));
  const unsubscribe = store.subscribe(bindView(root));
  const stopActions = bindActions(root, { increment: () => store.dispatch(1) });
  return () => {
    unsubscribe();
    stopActions();
  };
};

export default mount;
