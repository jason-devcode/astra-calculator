import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Base, Width } from '../contracts';
import { HISTORY_LIMIT } from '@/core/flow';
import { codecs, session } from '../codecs';
import { initialState, reduce, type Action, type State } from '../engine';
import { format } from '../word';
import { operations } from '../operations';
import { createPresenter } from '../view-model';
import { i18n, press, run, start } from './helpers';

describe('expresiones', () => {
  it.each([
    ['2 add 3 mul 4 =', '14'],
    ['( 2 add 3 ) mul 4 =', '20'],
    ['100 sub 10 sub 5 =', '85'],
    ['1 lsh 4 add 1 =', '17'], // el desplazamiento liga más que la suma
    ['6 or 1 and 3 =', '7'], // and antes que or
    ['7 sub 10 =', '-3'],
    ['7 neg div 2 =', '-3'], // trunca hacia cero
    ['( ( 1 add 2 ) mul ( 3 add 4 =', '21'], // cierra lo que falte
    ['5 add =', '10'], // reutiliza lo visible
    ['5 add 3 = = =', '14'], // = repite la última operación
    ['2 add mul 5 =', '10'], // corrige el operador
    ['( 2 add 3 ) neg add 1 =', '-4'],
    ['9 add 1 = 7', '7'], // un dígito tras = empieza de nuevo
    ['9 add 1 = add 7 =', '17'], // un operador tras = continúa
    [') 5 =', '5'],
  ])('%s → %s', (keys, expected) => expect(run(keys)).toBe(expected));

  it('muestra el resultado parcial al encadenar', () => {
    expect(run('2 add 3 add')).toBe('5');
    expect(run('2 add 3 mul')).toBe('3');
    expect(run('5 mul ( 2 add 3 )')).toBe('5');
  });
});

describe('entrada', () => {
  it('ignora dígitos fuera de la base y los que no caben', () => {
    expect(run('189', 8)).toBe('1');
    expect(run('128', 10, 8)).toBe('12');
    expect(run('FFF', 16, 8)).toBe('FF');
    expect(run('9223372036854775807')).toBe('9223372036854775807');
    expect(run('9223372036854775808')).toBe('922337203685477580');
  });
  it('sigue escribiendo sobre un número negativo', () => {
    expect(run('12 neg 8', 10, 8)).toBe('-128');
    expect(run('12 neg 9', 10, 8)).toBe('-12');
    expect(run('12 neg <')).toBe('-1');
  });
  it('retroceso solo borra lo que se está escribiendo', () => {
    expect(run('123 <')).toBe('12');
    expect(run('100 add 23 = <')).toBe('123');
  });
  it('CE conserva la expresión y AC la descarta', () => {
    expect(run('5 add 9 CE 2 =')).toBe('7');
    expect(run('5 add 9 AC 2 =')).toBe('2');
  });
});

describe('con y sin signo', () => {
  it('sin signo BYTE llega a 255 y con signo a 127', () => {
    expect(run('255', 10, 8, false)).toBe('255');
    expect(run('256', 10, 8, false)).toBe('25');
    expect(run('255', 10, 8, true)).toBe('25');
  });
  it('cambiar la lectura no toca los bits', () => {
    const state = reduce(press('255', start(10, 8, false)), { type: 'sign', signed: true });
    expect(state.value).toBe(0xffn);
    expect(reduce(state, { type: 'width', width: 16 }).value).toBe(0xffffn); // -1 sigue siendo -1
  });
  it('sin signo, ensanchar y usar la memoria conservan 255', () => {
    let state = reduce(press('255', start(10, 8, false)), { type: 'memory', op: 'store' });
    state = reduce(press('AC', state), { type: 'width', width: 32 });
    expect(reduce(state, { type: 'memory', op: 'recall' }).value).toBe(255n);
  });
  it('sin signo se divide como positivo', () => expect(run('200 div 3 =', 10, 8, false)).toBe('66'));
});

describe('signo antes del número', () => {
  const shown = (keys: string, base: Base = 10, width: Width = 64, signed = true) => createPresenter(i18n('es'))(press(keys, start(base, width, signed)))['value'];
  it('se ve el signo y lo que se escribe después es negativo', () => {
    expect(shown('neg')).toBe('-0');
    expect(shown('neg 12')).toBe('-12');
    expect(shown('neg 0 5')).toBe('-5');
    expect(shown('neg neg 5')).toBe('5');
    expect(run('5 mul neg 3 =')).toBe('-15');
    expect(run('( neg 3 add 1 ) mul 2 =')).toBe('-4');
  });
  it.each([[8, '128'], [16, '32768'], [32, '2147483648'], [64, '9223372036854775808']] as const)('con %i bits se puede escribir el mínimo entero', (width, minimum) => {
    expect(run(`neg ${minimum}`, 10, width)).toBe(`-${minimum}`);
  });
  it('se olvida al borrar o al empezar otra cosa', () => {
    expect(shown('neg <')).toBe('0');
    expect(shown('neg CE 5')).toBe('5');
    expect(shown('neg AC 5')).toBe('5');
    expect(shown('neg add 5')).toBe('5');
    expect(shown('5 neg < 7')).toBe('7');
    expect(shown('neg div 0 = 5')).toBe('5');
  });
  it('sobre un resultado sigue cambiando su signo', () => expect(run('2 add 3 = neg')).toBe('-5'));
  it('sin signo o en otras bases no hay negativos que empezar', () => {
    expect(shown('neg 5', 10, 8, false)).toBe('5');
    expect(shown('neg 5', 16)).toBe('5');
  });
});

describe('cursor', () => {
  const at = (after: number, keys: string, base: Base = 10, width: Width = 64) => reduce(press(keys, start(base, width)), { type: 'caret', after });
  const text = (state: State) => format(state.value, state.base, state.width);
  it('inserta y borra en su sitio', () => {
    expect(text(press('9', at(3, '123456')))).toBe('1239456');
    expect(text(press('<', at(3, '123456')))).toBe('12456');
    expect(text(press('A <', at(2, 'FF12', 16)))).toBe('FF12');
    expect(text(press('1', at(4, '1010', 2)))).toBe('11010');
  });
  it('se queda donde está al seguir escribiendo', () => expect(text(press('7 8', at(2, '1234')))).toBe('127834'));
  it('respeta el signo y los límites', () => {
    expect(text(press('5', at(1, '12 neg')))).toBe('-152');
    const full = at(2, '100', 10, 8);
    expect(press('9', full)).toMatchObject({ value: 100n, outOfRange: true });
  });
  it('al principio no hay nada que borrar, y no pasa de ahí', () => {
    expect(at(99, '123').caret).toBe(3);
    expect(text(press('<', at(3, '123')))).toBe('123');
  });
  it('permite corregir un resultado sin perder la cuenta', () => {
    expect(text(press('5', at(1, '6 mul 7 =')))).toBe('452');
    expect(text(press('=', press('0', at(0, '5 add 3'))))).toBe('35');
  });
  it('vuelve al final con cada número nuevo', () => {
    expect(press('add 1', at(3, '1234')).caret).toBe(0);
    expect(press('CE', at(3, '1234')).caret).toBe(0);
    expect(reduce(at(3, '1234'), { type: 'base', base: 16 }).caret).toBe(0);
  });
});

describe('errores', () => {
  it('se muestran y cualquier dígito los limpia', () => {
    const failed = press('5 div 0 =', start());
    expect(failed.error).toBe('divideByZero');
    const after = press('7', failed);
    expect(after.error).toBeNull();
    expect(after.value).toBe(7n);
  });
  it('no dejan operar con un valor inválido', () => {
    const failed = press('5 div 0 =', start());
    expect(press('add', failed)).toBe(failed);
  });
});

describe('base, ancho, bits y memoria', () => {
  it('cambiar de base no altera el valor', () => {
    const state = reduce(press('255', start()), { type: 'base', base: 16 });
    expect(state.value).toBe(255n);
  });
  it('cambiar de ancho también ajusta los operandos pendientes', () => {
    const wide = press('256 add 1', start());
    const narrow = reduce(wide, { type: 'width', width: 8 });
    expect(press('=', narrow).value).toBe(1n);
  });
  it('alternar un bit equivale a sumar o restar su peso', () => {
    let state = reduce(start(), { type: 'bit', index: 63 });
    expect(state.value).toBe(0x8000000000000000n);
    state = reduce(state, { type: 'bit', index: 0 });
    state = reduce(state, { type: 'bit', index: 63 });
    expect(state.value).toBe(1n);
  });
  it('ignora bits fuera del ancho', () => {
    const state = start(10, 8);
    expect(reduce(state, { type: 'bit', index: 8 })).toBe(state);
  });
  it('un bit alternado tras un paréntesis sustituye al grupo', () => {
    const state = reduce(press('( 2 add 3 )', start()), { type: 'bit', index: 1 });
    const done = press('mul 2 =', state);
    expect(done.value).toBe(14n);
    expect(done.history[0]!.tokens).toEqual([
      { type: 'number', value: 7n }, { type: 'operator', id: 'mul' }, { type: 'number', value: 2n },
    ]);
  });
  it('la memoria acumula y conserva el signo entre anchos', () => {
    let state = press('5 neg', start(10, 8));
    state = reduce(state, { type: 'memory', op: 'store' });
    state = reduce(press('AC 2', state), { type: 'memory', op: 'add' });
    state = reduce(state, { type: 'width', width: 32 });
    state = reduce(state, { type: 'memory', op: 'recall' });
    expect(state.value).toBe(0xfffffffdn); // -3
    expect(reduce(state, { type: 'memory', op: 'clear' }).memory).toBeNull();
  });
});

describe('historial', () => {
  it('guarda la expresión y permite recuperar el resultado', () => {
    const state = press('2 add 3 = 9', start());
    expect(state.history).toHaveLength(1);
    expect(reduce(state, { type: 'recall', index: 0 }).value).toBe(5n);
  });
  it('no crece sin límite', () => {
    const state = press('1 add 1 = '.repeat(HISTORY_LIMIT + 20), start());
    expect(state.history).toHaveLength(HISTORY_LIMIT);
  });
});

describe('guardar la cuenta a medias', () => {
  const through = (state: State) => session.decode(JSON.parse(JSON.stringify(session.encode(state))));
  it.each(['5 add 3', '( 2 add ( 7', '( 1 add 2 )', 'neg', '12 neg', '6 mul 7 =', '200 sub 1 add'])('%s sigue donde estaba', (keys) => {
    const state = reduce(press(keys, start(10, 16)), { type: 'caret', after: 0 });
    const back = { ...start(10, 16), ...through(state) };
    for (const next of ['=', '4 =', 'add 1 =']) expect(press(next, back).value).toBe(press(next, state).value);
  });
  it('descarta bits que no caben en su ancho', () => {
    const stored = session.encode(press('200 add 1', start(16, 16))) as object;
    expect(session.decode({ ...stored, width: 8 })).toBeUndefined();
    expect(session.decode({ ...stored, width: 12 })).toBeUndefined();
    expect(session.decode(stored)).toBeDefined();
  });
});

describe('guardar', () => {
  const through = (state: State) => ({
    history: codecs.history.decode(JSON.parse(JSON.stringify(codecs.history.encode(state.history)))),
    memory: codecs.memory.decode(JSON.parse(JSON.stringify(codecs.memory.encode(state.memory)))),
  });
  it('historial y memoria vuelven iguales, con su ancho y su signo', () => {
    let state = press('( 200 add 50 ) mul 1 =', start(10, 8, false));
    state = reduce(press('AC 7 neg div 2 =', { ...state, width: 64, signed: true }), { type: 'memory', op: 'store' });
    expect(through(state)).toEqual({ history: state.history, memory: -3n });
    expect(through(start())).toEqual({ history: [], memory: null });
  });
  it.each([[{ width: 12 }], [{ signed: 'sí' }], [{ value: '1.5' }], [{ value: '999' }], [{ tokens: ['sqrt'] }]])('descarta una cuenta con %j', (damage) => {
    const [good] = codecs.history.encode(press('1 add 1 =', start(10, 8)).history) as object[];
    expect(codecs.history.decode([{ ...good, ...damage }, good])).toHaveLength(1);
  });
});

it('ninguna secuencia de teclas rompe el estado', () => {
  const action: fc.Arbitrary<Action> = fc.oneof(
    { weight: 6, arbitrary: fc.record({ type: fc.constant('digit' as const), digit: fc.nat(15) }) },
    { weight: 6, arbitrary: fc.record({ type: fc.constant('operation' as const), id: fc.constantFrom(...operations.all().map((o) => o.id)) }) },
    { weight: 6, arbitrary: fc.constantFrom<Action[]>({ type: 'open' }, { type: 'close' }, { type: 'equals' }, { type: 'backspace' }, { type: 'clearEntry' }) },
    fc.record({ type: fc.constant('base' as const), base: fc.constantFrom<Base[]>(2, 8, 10, 16) }),
    fc.record({ type: fc.constant('width' as const), width: fc.constantFrom<Width[]>(8, 16, 32, 64) }),
    fc.record({ type: fc.constant('sign' as const), signed: fc.boolean() }),
    fc.record({ type: fc.constant('caret' as const), after: fc.integer({ min: -2, max: 70 }) }),
    fc.record({ type: fc.constant('bit' as const), index: fc.nat(63) }),
    fc.record({ type: fc.constant('memory' as const), op: fc.constantFrom('store' as const, 'recall' as const, 'add' as const, 'subtract' as const, 'clear' as const) }),
  );
  return fc.assert(fc.property(fc.array(action, { maxLength: 60 }), (actions) => {
    let state = initialState;
    for (const a of actions) {
      state = reduce(state, a);
      expect(state.value >= 0n && state.value < 2n ** BigInt(state.width)).toBe(true);
    }
    // Siempre se puede terminar la cuenta y empezar otra.
    expect(press('AC 2 add 3 =', { ...state, base: 10, width: 64, signed: true }).value).toBe(5n);
  }), { numRuns: 500 });
});
