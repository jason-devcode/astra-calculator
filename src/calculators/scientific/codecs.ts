import { decimalCodecs } from '@/core/decimal-codecs';
import type { Angle, Context } from './contracts';
import { operations } from './operations';

export const ANGLES: readonly unknown[] = ['deg', 'rad', 'grad'];

/** Lo que se conserva entre sesiones, además de las preferencias. */
export const codecs = decimalCodecs<Context>(operations, ({ angle }) => (ANGLES.includes(angle) ? { angle: angle as Angle } : undefined));
