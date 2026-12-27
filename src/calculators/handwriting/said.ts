/** Correcciones del usuario sobre una fórmula leída entera, que hay que conservar cuando la hoja cambia y se vuelve a leer. */

export interface Said {
  /** Lo que entendió el lector. */
  readonly read: readonly string[];
  /** Lo mismo, con las correcciones puestas: es lo que se ve. */
  readonly tokens: readonly string[];
  /** Qué partes dijo el usuario. */
  readonly sure: readonly number[];
}

/** El usuario dice que la parte `at` de lo que se ve es `label`. */
export const say = (said: Said, at: number, label: string): Said =>
  ({ ...said, tokens: said.tokens.map((token, i) => (i === at ? label : token)), sure: [...new Set([...said.sure, at])].sort((a, b) => a - b) });

/** Para cada parte de `before`, su sitio en `after`, o −1 si ya no está. Es el emparejamiento con menos cambios. */
export function match(before: readonly string[], after: readonly string[]): number[] {
  // cost[i][j]: cambios para pasar de before[i…] a after[j…]. Cambiar una parte cuesta algo menos que quitarla y poner otra.
  const cost = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
  const swap = (i: number, j: number): number => (before[i] === after[j] ? 0 : 1.5);
  for (let i = before.length; i >= 0; i--) {
    for (let j = after.length; j >= 0; j--) {
      if (i === before.length || j === after.length) cost[i]![j] = before.length - i + after.length - j;
      else cost[i]![j] = Math.min(cost[i + 1]![j + 1]! + swap(i, j), cost[i + 1]![j]! + 1, cost[i]![j + 1]! + 1);
    }
  }
  const places: number[] = [];
  let i = 0, j = 0;
  while (i < before.length) {
    if (j < after.length && cost[i]![j] === cost[i + 1]![j + 1]! + swap(i, j)) { places.push(j++); i++; }
    else if (j < after.length && cost[i]![j] === cost[i]![j + 1]! + 1) j++;
    else { places.push(-1); i++; }
  }
  return places;
}

/** Lo recién leído, con lo que el usuario ya había corregido puesto en su sitio. Se compara con lo que el lector entendió entonces. */
export function carry(said: Said | undefined, read: readonly string[]): Said {
  if (!said?.sure.length) return { read, tokens: read, sure: [] };
  const places = match(said.read, read);
  const tokens = [...read];
  const sure = said.sure.flatMap((at) => {
    const place = places[at]!;
    if (place < 0) return [];
    tokens[place] = said.tokens[at]!;
    return [place];
  });
  return { read, tokens, sure };
}
