/** Lo que hace cada tecla del teclado de la app sobre el texto y el cursor. */
export interface Edit {
  readonly text: string;
  /** Selección; iguales si solo hay cursor. */
  readonly start: number;
  readonly end: number;
}

const at = (text: string, caret: number): Edit => ({ text, start: caret, end: caret });

/** Escribe `insert`. Una `_` marca dónde queda el cursor, o lo seleccionado: `sin(_)`. */
export function type({ text, start, end }: Edit, insert: string): Edit {
  const [before = '', after] = insert.split('_');
  if (after === undefined) {
    if (insert === ')' && start === end && text[start] === ')') return at(text, start + 1); // salir del paréntesis, no repetirlo
    return at(text.slice(0, start) + insert + text.slice(end), start + insert.length);
  }
  const inside = text.slice(start, end);
  const caret = start + before.length;
  // Con algo seleccionado lo envuelve, y se sigue escribiendo detrás.
  return at(text.slice(0, start) + before + inside + after + text.slice(end), inside ? caret + inside.length + after.length : caret);
}

export function erase({ text, start, end }: Edit): Edit {
  if (start !== end) return at(text.slice(0, start) + text.slice(end), start);
  if (start === 0) return at(text, 0);
  const pair = text.slice(start - 1, start + 1);
  if (pair === '()' || pair === '||') {
    // Un paréntesis vacío se va entero, con la función o el signo que lo abrió.
    const opener = /(?:[a-z]+|√|\^|\/)?[(|]$/i.exec(text.slice(0, start))![0];
    return at(text.slice(0, start - opener.length) + text.slice(start + 1), start - opener.length);
  }
  return at(text.slice(0, start - 1) + text.slice(start), start - 1);
}

export function step({ text, start, end }: Edit, by: -1 | 1): Edit {
  if (start !== end) return at(text, by < 0 ? start : end);
  return at(text, Math.min(text.length, Math.max(0, start + by)));
}
