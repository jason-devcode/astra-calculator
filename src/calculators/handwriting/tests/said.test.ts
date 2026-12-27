import { describe, expect, it } from 'vitest';
import { carry, say } from '../said';

const list = (text: string): string[] => text.split(' ');

describe('una corrección se conserva al seguir escribiendo', () => {
  // Se leyó «Z + 1» y se corrigió a «z».
  const said = say(carry(undefined, list('Z + 1')), 0, 'z');

  it('se ve al momento', () => expect(said.tokens).toEqual(list('z + 1')));
  it('y al añadir algo detrás', () => expect(carry(said, list('Z + 1 2')).tokens).toEqual(list('z + 1 2')));
  it('o delante', () => expect(carry(said, list('a = Z + 1')).tokens).toEqual(list('a = z + 1')));
  it('o al meterlo en una fracción', () => expect(carry(said, list('\\frac { Z + 1 } { 2 }')).tokens).toEqual(list('\\frac { z + 1 } { 2 }')));
  it('no toca otro símbolo igual', () => expect(carry(said, list('Z + 1 + Z')).tokens).toEqual(list('z + 1 + Z')));
  it('si se borra lo corregido, se olvida', () => expect(carry(said, list('+ 1'))).toEqual({ read: list('+ 1'), tokens: list('+ 1'), sure: [] }));
  it('si el lector ya acierta, no estorba', () => expect(carry(said, list('z + 1')).tokens).toEqual(list('z + 1')));
  it('sin correcciones se queda lo leído', () => expect(carry(undefined, list('x')).tokens).toEqual(['x']));

  it('varias a la vez', () => {
    const both = say(said, 2, 'l');
    expect(both.tokens).toEqual(list('z + l'));
    expect(carry(both, list('Z + 1 = 0')).tokens).toEqual(list('z + l = 0'));
  });
  it('la misma dos veces: vale la última', () => expect(say(said, 0, '2').tokens).toEqual(list('2 + 1')));
});
