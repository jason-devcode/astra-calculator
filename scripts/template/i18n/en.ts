import type es from './es';

export default {
  increment: 'Add one',
} satisfies Record<keyof typeof es, string>;
