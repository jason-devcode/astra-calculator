import { Registry } from '@/core/registry';
import type { Operation } from '../contracts';
import { arithmetic } from './arithmetic';
import { bitwise } from './bitwise';
import { shift } from './shift';

/** Añadir una función = añadir un objeto a una de estas listas; su tecla aparece sola en la bandeja. */
export const operations = new Registry<Operation>([...bitwise, ...shift, ...arithmetic]);
