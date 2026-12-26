import type { Mount } from '@/core/contracts';
import { mountDecimal } from '@/ui/decimal-client';
import { ANGLES, codecs } from './codecs';
import type { Angle, Context } from './contracts';
import { initialState, reduce, type Action, type State } from './engine';
import { createPresenter } from './view-model';

const mount: Mount = (root, services) => {
  const { storage, i18n } = services;
  const angle = storage.get('angle');
  return mountDecimal<Context, State, Action>(root, services, {
    initial: {
      ...initialState,
      ...(ANGLES.includes(angle) && { angle: angle as Angle }),
      exponential: storage.get('scientific') === true,
    },
    reduce,
    codecs,
    present: createPresenter(i18n),
    handlers: (store) => ({
      angle(arg) {
        store.dispatch({ type: 'angle', angle: arg as Angle });
        storage.set('angle', arg);
      },
      notation(arg) {
        store.dispatch({ type: 'notation', exponential: arg === 'scientific' });
        storage.set('scientific', store.state.exponential);
      },
    }),
  });
};

export default mount;
