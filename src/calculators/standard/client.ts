import type { Mount } from '@/core/contracts';
import { mountDecimal } from '@/ui/decimal-client';
import { createDecimalPresenter } from '@/ui/decimal-presenter';
import { codecs } from './codecs';
import { initialState, reduce, type State } from './engine';
import { operations } from './operations';

const mount: Mount = (root, services) =>
  mountDecimal<object, State>(root, services, { initial: initialState, reduce, codecs, present: createDecimalPresenter(operations, services.i18n) });

export default mount;
