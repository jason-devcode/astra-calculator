import type { I18n } from '@/core/contracts';
import { createDecimalPresenter } from '@/ui/decimal-presenter';
import type { View } from '@/ui/hyper';
import type { Context } from './contracts';
import type { State } from './engine';
import { operations, slots, visible } from './operations';

/** Traduce el estado a los datos planos que consumen los atributos `data-*` de View.astro. */
export function createPresenter(i18n: Pick<I18n, 'lang' | 't'>): (state: State) => View {
  const present = createDecimalPresenter<Context>(operations, i18n);
  return (state) => {
    const { angle, exponential, second, hyperbolic } = state;
    const keys = Object.fromEntries(slots.map((slot) => [`key-${slot.id}`, visible(slot, second, hyperbolic).id]));
    return { ...present(state), ...keys, angle, second, hyperbolic, notation: exponential ? 'scientific' : 'normal' };
  };
}
