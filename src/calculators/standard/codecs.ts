import { decimalCodecs } from '@/core/decimal-codecs';
import { operations } from './operations';

export const codecs = decimalCodecs<object>(operations, () => ({}));
