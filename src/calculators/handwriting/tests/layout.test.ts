import { describe, expect, it } from 'vitest';
import { layout, type Glyph } from '../layout';
import { latexOf } from '../latex';
import { relate } from '../relation';
import { model } from './model';

/** Un símbolo en su caja: etiqueta, izquierda, arriba, derecha, abajo. La línea base de estos ejemplos está en y = 100. */
const at = (label: string, left: number, top: number, right: number, bottom: number): Glyph =>
  ({ options: [{ label, score: 0 }], frame: { left, top, right, bottom } });
const read = (...glyphs: Glyph[]): string => latexOf(layout(glyphs, relate(model.relation)));

const digit = (label: string, x: number, base = 100, size = 40): Glyph => at(label, x, base - size, x + size / 2, base);
const small = (label: string, x: number, base = 100, size = 40): Glyph => at(label, x, base - size * 0.6, x + size / 2, base);
const plus = (x: number, middle = 85, size = 20): Glyph => at('+', x, middle - size / 2, x + size, middle + size / 2);
const bar = (left: number, right: number, y: number): Glyph => at('-', left, y - 1, right, y + 1);

describe('en una línea', () => {
  it('nada escrito es nada', () => expect(read()).toBe(''));
  it('se lee de izquierda a derecha, sin importar el orden en que se escribió', () => expect(read(digit('3', 80), plus(40), digit('2', 0))).toBe('2+3'));
  it('una raya entre dos números es un menos', () => expect(read(digit('5', 0), bar(35, 60, 82), digit('2', 75))).toBe('5-2'));
  it('las funciones llevan su nombre', () => expect(read(small('s', 0), small('i', 25), small('n', 50), small('x', 90))).toBe('\\sin x'));
  it('un comando no se pega a la letra que sigue', () => expect(read(digit('2', 0), small('\\pi', 30), small('r', 60))).toBe('2\\pi r'));
});

describe('exponentes y subíndices', () => {
  it('arriba a la derecha es un exponente', () => expect(read(small('x', 0), digit('2', 24, 78, 22))).toBe('x^{2}'));
  it('abajo a la derecha es un subíndice', () => expect(read(small('a', 0), small('n', 24, 112, 22))).toBe('a_{n}'));
  it('los dos a la vez', () => expect(read(small('x', 0), small('i', 24, 112, 22), digit('2', 24, 78, 22))).toBe('x_{i}^{2}'));
  it('después se vuelve a la línea', () => expect(read(small('x', 0), digit('2', 24, 78, 22), plus(50), digit('1', 85))).toBe('x^{2}+1'));
  it('un exponente con varias cosas', () => expect(read(small('e', 0), small('x', 24, 78, 22), plus(40, 70, 10), digit('1', 55, 78, 22))).toBe('e^{x+1}'));
  it('un paréntesis cerrado admite exponente', () =>
    expect(read(at('(', 0, 55, 10, 108), small('x', 15), at(')', 45, 55, 55, 108), digit('2', 60, 68, 22))).toBe('(x)^{2}'));
  it('la cola de una p no la convierte en subíndice', () => expect(read(digit('2', 0), at('p', 30, 76, 50, 112), small('n', 60))).toBe('2pn'));
});

describe('fracciones', () => {
  it('una raya con algo encima y debajo es una fracción', () => expect(read(digit('1', 10, 70), bar(0, 40, 80), digit('2', 10, 130))).toBe('\\frac{1}{2}'));
  it('sigue la línea por los lados', () =>
    expect(read(small('x', 0, 92), plus(30, 80), digit('1', 70, 70), bar(60, 100, 80), digit('2', 70, 130))).toBe('x+\\frac{1}{2}'));
  it('una dentro de otra', () =>
    expect(read(digit('1', 30, 40), bar(20, 60, 50), digit('2', 30, 100), bar(0, 80, 115), digit('3', 30, 165))).toBe('\\frac{\\frac{1}{2}}{3}'));
  it('con un menos en el numerador', () =>
    expect(read(small('a', 0, 70), bar(25, 40, 58), small('b', 45, 70), bar(-5, 75, 85), digit('2', 25, 135))).toBe('\\frac{a-b}{2}'));
  it('con solo una parte escrita, deja el hueco', () => expect(read(digit('1', 10, 70), bar(-5, 45, 82))).toBe('\\frac{1}{}'));
});

describe('raíces', () => {
  it('lo que cubre va dentro, y lo demás fuera', () =>
    expect(read(at('\\sqrt', 0, 50, 70, 105), small('x', 25), plus(80), digit('1', 110))).toBe('\\sqrt{x}+1'));
  it('la raya de una fracción pegada por debajo no va dentro', () =>
    expect(read(at('\\sqrt', 10, 40, 80, 100), small('x', 35, 95), digit('2', 35, 160), bar(0, 90, 108))).toBe('\\frac{\\sqrt{x}}{2}'));
});

describe('el tamaño distingue lo que se dibuja igual', () => {
  const either = (label: string, other: string, x: number, size: number): Glyph =>
    ({ options: [{ label, score: -0.6 }, { label: other, score: -0.8 }], frame: { left: x, top: 100 - size, right: x + size * 0.8, bottom: 100 } });
  it('una x tan alta como el número de al lado es mayúscula', () => expect(read(digit('2', 0), either('x', 'X', 30, 40))).toBe('2X'));
  it('y una de media altura es minúscula', () => expect(read(digit('2', 0), either('X', 'x', 30, 22))).toBe('2x'));
  it('sola, manda la red', () => expect(read(either('X', 'x', 30, 22))).toBe('X'));
});
