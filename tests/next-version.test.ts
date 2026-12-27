import { expect, it } from 'vitest';
import { nextVersion } from '../scripts/next-version.mjs';

it.each([
  ['la primera, tal cual', '0.2.0', [], '0.2.0'],
  ['si la de package.json ya es mayor, es esa', '0.2.0', ['v0.1.0', 'nightly'], '0.2.0'],
  ['si ya se publicó, la siguiente', '0.2.0', ['v0.1.0', 'v0.2.0'], '0.2.1'],
  ['cuenta con números, no con letras', '0.2.0', ['v0.2.9', 'v0.2.10', 'v0.2.2'], '0.2.11'],
  ['nunca baja, aunque package.json se quede atrás', '0.2.0', ['v1.4.2'], '1.4.3'],
  ['las etiquetas que no son versiones no cuentan', '0.2.0', ['v0.2.0-beta', 'v9', ''], '0.2.0'],
])('%s', (_, base, tags, expected) => expect(nextVersion(base, tags)).toBe(expected));
