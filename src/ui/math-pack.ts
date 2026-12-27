/** Una fórmula dibujable en poco sitio, para guardarla: «x» es un texto y `[1, a, b]`, una fracción de a y b. */
import type { Box } from './math';

type Whole = Extract<Box, { parts: unknown }>;
/** El orden es parte de lo guardado: lo nuevo, al final. */
const KINDS: readonly Whole['kind'][] = ['row', 'fraction', 'power', 'index', 'scripts', 'limits', 'name', 'named', 'root', 'cube-root', 'over', 'under', 'accent', 'table', 'cells', 'hole'];
/** Partes que cada forma necesita para dibujarse. */
const NEEDS: Partial<Record<Whole['kind'], number>> = { fraction: 2, power: 2, index: 2, scripts: 3, limits: 3, named: 2, root: 1, 'cube-root': 1, over: 1, under: 1, accent: 2 };
const UPRIGHT = -1, BIG = -2;
const LONGEST = 40, DEEPEST = 60;

export function packBox(box: Box): unknown {
  if ('parts' in box) return [KINDS.indexOf(box.kind), ...box.parts.map(packBox)];
  return box.kind === 'text' ? box.text : [box.kind === 'upright' ? UPRIGHT : BIG, box.text];
}

/** undefined si no es una fórmula bien formada. */
export function unpackBox(raw: unknown, depth = 0): Box | undefined {
  const place = { from: -1, to: -1 };
  if (typeof raw === 'string') return raw.length <= LONGEST ? { ...place, kind: 'text', text: raw } : undefined;
  if (!Array.isArray(raw) || depth > DEEPEST) return undefined;
  const [kind, ...rest] = raw as unknown[];
  if (kind === UPRIGHT || kind === BIG) return typeof rest[0] === 'string' && rest[0].length <= LONGEST ? { ...place, kind: kind === BIG ? 'big' : 'upright', text: rest[0] } : undefined;
  const name = KINDS[kind as number], parts = rest.map((part) => unpackBox(part, depth + 1));
  return name && parts.length >= (NEEDS[name] ?? 0) && !parts.includes(undefined) ? { ...place, kind: name, parts: parts as Box[] } : undefined;
}
