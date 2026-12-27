/** De la página escrita a la fórmula leída. */
import { fixOf, type Fix } from './engine';
import type { Stroke } from './ink';
import { layout, type Relation, type Row } from './layout';
import { run, type Model } from './network';
import { rasterize } from './raster';
import { relate } from './relation';
import { segment, type Found, type Recognize, type Seen } from './segment';
import { isBar } from './symbols';

export interface Written { readonly strokes: readonly Stroke[]; readonly fixes: readonly Fix[] }
export interface StrokeReading { readonly row: Row; readonly glyphs: readonly Found[] }

/** Lo que la red devuelve cuando esos trazos juntos no forman un símbolo. */
const JUNK = '<junk>';
const KEPT = 8;

/**
 * Reconoce grupos de trazos y los recuerda mientras existan: al añadir uno, los anteriores no se vuelven a mirar.
 * Una raya sale siempre como «-»: si es una fracción lo dirá su sitio.
 */
export function createRecognizer({ symbols, labels }: Pick<Model, 'symbols' | 'labels'>): Recognize {
  const seen = new WeakMap<Stroke, (Seen & { strokes: readonly Stroke[] })[]>();
  return (strokes) => {
    const last = strokes.at(-1)!;
    const known = seen.get(last) ?? [];
    seen.set(last, known);
    const found = known.find((entry) => entry.strokes.length === strokes.length && entry.strokes.every((stroke, i) => stroke === strokes[i]));
    if (found) return found;
    const scores = run(symbols, rasterize(strokes));
    const bar = labels.reduce((sum, label, i) => sum + (isBar(label) ? Math.exp(scores[i]!) : 0), 0);
    const options = labels.flatMap((label, i) => (label === JUNK || (isBar(label) && label !== '-') ? [] : [{ label, score: label === '-' ? Math.log(bar) : scores[i]! }])).sort((a, b) => b.score - a.score).slice(0, KEPT);
    const seenNow = { strokes, options, apart: scores[labels.indexOf(JUNK)]! };
    known.push(seenNow);
    return seenNow;
  };
}

/** Prepara un lector de páginas con ese modelo. */
export function createReader(model: Model): (page: Written) => StrokeReading {
  const recognize = createRecognizer(model);
  const relation = relate(model.relation);
  return (page) => read(page, recognize, model, relation);
}

function read({ strokes, fixes }: Written, recognize: Recognize, { pair }: Model, relation: Relation): StrokeReading {
  const place = new Map(strokes.map((stroke, i) => [stroke, i]));
  const glyphs = segment(strokes, (group) => {
    const { options, apart } = recognize(group);
    const said = fixes.length ? fixOf(fixes, group.map((stroke) => place.get(stroke)!)) : undefined;
    // Lo dicho por el usuario es seguro; lo demás queda solo como alternativa.
    if (said === undefined) return { options, apart };
    return { apart, options: [{ label: said, score: 0 }, ...options.filter(({ label }) => label !== said).map(({ label, score }) => ({ label, score: score - 100 }))] };
  }, pair);
  return { glyphs, row: layout(glyphs, relation) };
}
