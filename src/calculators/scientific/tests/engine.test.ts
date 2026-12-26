import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatDecimal } from '@/core/decimal';
import { HISTORY_LIMIT } from '@/core/flow';
import { codecs } from '../codecs';
import { initialState, reduce, type Action, type State } from '../engine';
import { operations } from '../operations';
import { createPresenter } from '../view-model';
import { i18n, press, run, start } from './helpers';

describe('resultados exactos', () => {
  it.each([
    ['0.1 add 0.2 =', '0.3'],
    ['1 div 3 mul 3 =', '1'],
    ['1234 mul 3 sub 2468 =', '1234'], // la cuenta de la captura de Windows
    ['3076 add 93 sub 42 =', '3127'],
    ['2 sqrt square', '2'], ['10 cbrt cube', '10'], ['27 cbrt', '3'], ['27 root 3 =', '3'], ['8 neg cbrt', '-2'],
    ['1000 log', '3'], ['8 ln div 2 ln =', '3'], ['e ln', '1'], ['1 exp ln', '1'], ['3 exp10', '1000'],
    ['2 pow 10 =', '1024'], ['2 pow 0.5 neg square =', '1.1892071150027210667'], ['2 neg pow 3 =', '-8'], ['4 pow 0.5 =', '2'],
    ['2 pow 3 pow 2 =', '64'], // de izquierda a derecha, como el resto
    ['2 add 3 pow 2 =', '11'], ['5 factorial', '120'], ['0 factorial', '1'], ['25 factorial', '1.5511210043330985984e+25'],
    ['17 mod 5 =', '2'], ['4 inverse', '0.25'], ['5 neg abs', '5'], ['0 pow 0 =', '1'],
    ['pi', '3.1415926535897932385'], ['e', '2.718281828459045235'.concat('4')],
  ])('%s → %s', (keys, expected) => expect(run(keys)).toBe(expected));
});

describe('ángulos', () => {
  it.each([
    ['deg', '30 sin', '0.5'], ['deg', '60 cos', '0.5'], ['deg', '45 tan', '1'], ['deg', '180 sin', '0'], ['deg', '360000000000000 sin', '0'],
    ['deg', '1 asin', '90'], ['deg', '0.5 acos', '60'], ['deg', '1 neg acos', '180'], ['deg', '1 atan', '45'], ['deg', '30 neg sin', '-0.5'],
    ['grad', '100 sin', '1'], ['grad', '50 tan', '1'], ['grad', '1 atan', '50'],
    ['rad', 'pi sin', '0'], ['rad', 'pi cos', '-1'], ['rad', 'pi div 2 = cos', '0'], ['rad', 'pi div 6 = sin', '0.5'], ['rad', 'pi mul 100 = sin', '0'],
  ] as const)('%s: %s → %s', (angle, keys, expected) => expect(run(keys, angle)).toBe(expected));
  it('la tangente de 90° no existe, se escriba como se escriba', () => {
    expect(run('90 tan')).toBe('domain');
    expect(run('270 tan')).toBe('domain');
    expect(run('100 tan', 'grad')).toBe('domain');
    expect(run('pi div 2 = tan', 'rad')).toBe('domain');
  });
  it('las hiperbólicas no dependen de la unidad', () => expect(run('1 sinh', 'deg')).toBe(run('1 sinh', 'rad')));
});

describe('límites', () => {
  it.each([
    ['1 div 0 =', 'divideByZero'], ['0 inverse', 'divideByZero'], ['0 pow 1 neg =', 'divideByZero'], ['5 root 0 =', 'divideByZero'],
    ['0 ln', 'domain'], ['5 neg ln', 'domain'], ['2 neg sqrt', 'domain'], ['4 neg root 2 =', 'domain'], ['8 neg root 2.5 =', 'domain'], ['2 asin', 'domain'], ['2 neg pow 0.5 =', 'domain'], ['0.5 acosh', 'domain'], ['1 atanh', 'domain'],
    ['2.5 factorial', 'factorial'], ['3 neg factorial', 'factorial'], ['3249 factorial', 'factorial'],
    ['100000 exp', 'overflow'], ['10 pow 10000 =', 'overflow'], ['1 EXP 50 sin', 'tooLarge'],
  ])('%s → %s', (keys, code) => expect(run(keys, 'rad')).toBe(code));
  it('lo diminuto se queda en cero', () => expect(run('100000 neg exp')).toBe('0'));
  it('un error se limpia al escribir', () => {
    expect(press('7', press('0 ln', start()))).toMatchObject({ error: null, entry: '7' });
  });
});

describe('escribir números', () => {
  const entry = (keys: string) => press(keys, start()).entry;
  it('conserva la coma y los ceros mientras se escribe', () => {
    expect(entry('1.50')).toBe('1.50');
    expect(entry('.5')).toBe('0.5');
    expect(entry('1.2.3')).toBe('1.23');
    expect(entry('007')).toBe('7');
  });
  it('admite exponente, con su propio signo', () => {
    expect(entry('1.5 EXP 3')).toBe('1.5e+3');
    expect(run('1.5 EXP 3 neg')).toBe('0.0015');
    expect(run('6 EXP 23 mul 2 =')).toBe('1.2e+24');
    expect(entry('1 EXP 12345')).toBe('1e+1234');
  });
  it('± cambia el número sin dejar de escribirlo', () => expect(entry('12 neg 5')).toBe('-125'));
  it('retroceso deshace en orden', () => {
    expect(entry('1.5 EXP 2 <')).toBe('1.5e+');
    expect(entry('1.5 EXP 2 < <')).toBe('1.5');
    expect(entry('1.5 < <')).toBe('1');
    expect(entry('5 neg <')).toBe('0');
  });
  it('no acepta más de 20 cifras: no se verían', () => {
    expect(entry('123456789012345678901234')).toBe('12345678901234567890');
    expect(entry('0.00000123456789012345678901')).toBe('0.0000012345678901234567890');
  });
});

describe('signo antes del número', () => {
  const entry = (keys: string) => press(keys, start()).entry;
  it('se ve el signo y lo que se escribe después es negativo', () => {
    expect(entry('neg')).toBe('-0');
    expect(entry('neg 12')).toBe('-12');
    expect(entry('neg .5')).toBe('-0.5');
    expect(entry('neg neg 5')).toBe('5');
    expect(run('5 mul neg 3 =')).toBe('-15');
    expect(run('2 pow neg 1 =')).toBe('0.5');
    expect(run('( neg 3 add 1 ) mul 2 =')).toBe('-4');
  });
  it('se olvida al borrar o al empezar otra cosa', () => {
    expect(entry('neg <')).toBe('0');
    expect(entry('neg CE 5')).toBe('5');
    expect(entry('neg add 5')).toBe('5');
  });
  it('sobre un resultado sigue cambiando su signo', () => {
    expect(run('2 add 3 = neg')).toBe('-5');
    expect(run('9 sqrt neg')).toBe('-3');
    expect(run('5 add 2 sqrt neg square =')).toBe('7');
  });
});

describe('cursor', () => {
  const at = (after: number, keys: string) => reduce(press(keys, start()), { type: 'caret', after });
  const entry = (after: number, keys: string, then: string) => press(then, at(after, keys)).entry;
  it('inserta y borra en su sitio', () => {
    expect(entry(3, '123456', '9')).toBe('1239456');
    expect(entry(3, '123456', '<')).toBe('12456');
    expect(entry(2, '1234', '7 8')).toBe('127834');
    expect(entry(3, '123', '4')).toBe('4123');
  });
  it('la coma se puede poner y quitar en medio', () => {
    expect(entry(2, '1234', '.')).toBe('12.34');
    expect(entry(4, '1234', '.')).toBe('0.1234');
    expect(entry(2, '12.34', '<')).toBe('1234');
    expect(entry(1, '12.34', '.')).toBe('12.34'); // ya hay una
  });
  it('no deja ceros sobrantes ni números rotos', () => {
    expect(entry(2, '105', '<')).toBe('5');
    expect(entry(2, '1.5', '<')).toBe('0.5');
    expect(entry(1, '7', '<')).toBe('7');
    expect(entry(1, '5 neg', '1')).toBe('-15');
  });
  it('distingue el número de su exponente', () => {
    expect(entry(4, '1.5 EXP 23', '2')).toBe('1.52e+23');
    expect(entry(1, '1.5 EXP 23', '0')).toBe('1.5e+203');
    expect(entry(2, '1.5 EXP 23', '<')).toBe('1.5');
    expect(entry(4, '1.5 EXP 23', 'neg')).toBe('-1.5e+23');
    expect(entry(0, '1.5 EXP 23', 'neg')).toBe('1.5e-23');
  });
  it('colocarlo en un resultado no le quita precisión; editarlo sí lo cambia', () => {
    const third = at(5, '1 div 3 =');
    expect(formatDecimal(press('mul 3 =', third).value)).toBe('1');
    expect(formatDecimal(press('5', at(1, '6 mul 7 =')).value)).toBe('452');
  });
  it('vuelve al final con cada número nuevo', () => {
    expect(press('add 1', at(3, '1234')).caret).toBe(0);
    expect(press('CE', at(3, '1234')).caret).toBe(0);
    expect(at(99, '123').caret).toBe(3);
  });
});

describe('estado', () => {
  it('la memoria acumula sin perder cifras', () => {
    let state = reduce(press('0.1', start()), { type: 'memory', op: 'store' });
    state = reduce(press('AC 0.2', state), { type: 'memory', op: 'add' });
    expect(formatDecimal(reduce(press('AC', state), { type: 'memory', op: 'recall' }).value)).toBe('0.3');
  });
  it('el historial tiene tope y se recupera', () => {
    const state = press('1 add 1 = '.repeat(HISTORY_LIMIT + 5), start());
    expect(state.history).toHaveLength(HISTORY_LIMIT);
    expect(formatDecimal(reduce(press('AC', state), { type: 'recall', index: 0 }).value)).toBe('2');
  });
  it('2ª y HYP cambian qué función enseña cada tecla', () => {
    const present = createPresenter(i18n('es'));
    const key = (...toggles: ('second' | 'hyperbolic')[]) => present(toggles.reduce((s, type) => reduce(s, { type }), start()))['key-sin'];
    expect([key(), key('second'), key('hyperbolic'), key('second', 'hyperbolic')]).toEqual(['sin', 'asin', 'sinh', 'asinh']);
    expect(present(reduce(start(), { type: 'hyperbolic' }))['key-ln']).toBe('ln'); // no tiene hiperbólica
  });
});

describe('vista', () => {
  const view = (keys: string, lang: 'es' | 'en' = 'es') => createPresenter(i18n(lang))(press(keys, start()));
  it('escribe la expresión como en papel', () => {
    expect(view('5 add 30 sin')['expression']).toBe('5 + sin(30°)');
    expect(view('9 sqrt inverse')['expression']).toBe('1/(√(9))');
    expect(view('pi mul 2 square add')['expression']).toBe('π × (2)² +');
    expect(view('27 root 3 =')['history']).toMatchObject([{ text: '27 ʸ√ 3 =', result: '3' }]);
  });
  it('separa según el idioma, también a medio escribir', () => {
    expect(view('1234.50')['value']).toBe('1.234,50');
    expect(view('1234.50', 'en')['value']).toBe('1,234.50');
    expect(view('12.')['value']).toBe('12,');
  });
  it('en notación científica', () => {
    const state = reduce(press('1234.5 add', start()), { type: 'notation', exponential: true });
    expect(createPresenter(i18n('es'))(state)['value']).toBe('1,2345e+3');
  });
  it('explica cada error en los dos idiomas', () => {
    for (const keys of ['1 div 0 =', '0 ln', '2.5 factorial', '100000 exp']) {
      const [es, en] = [view(keys)['value'], view(keys, 'en')['value']] as string[];
      expect(es).not.toContain('error.');
      expect(en).not.toContain('error.');
      expect(es).not.toBe(en);
    }
  });
  it('toda operación tiene nombre en los dos idiomas', () => {
    for (const lang of ['es', 'en'] as const) {
      expect(operations.all().map(({ id }) => `op.${id}`).filter((key) => i18n(lang).t(key) === key)).toEqual([]);
    }
  });
});

describe('guardar', () => {
  const through = (state: State) => ({
    history: codecs.history.decode(JSON.parse(JSON.stringify(codecs.history.encode(state.history)))),
    memory: codecs.memory.decode(JSON.parse(JSON.stringify(codecs.memory.encode(state.memory)))),
  });
  it('historial y memoria vuelven iguales, con las 40 cifras y cómo se escribió', () => {
    const state = reduce(press('30 sin sqrt add pi = 1 div 3 =', start()), { type: 'memory', op: 'store' });
    const back = through(state);
    expect(back).toEqual({ history: state.history, memory: state.memory });
    const view = createPresenter(i18n('es'))({ ...start('rad'), history: back.history! });
    expect(view['history']).toMatchObject([{ text: '1 ÷ 3 =' }, { text: '√(sin(30°)) + π =' }]);
    expect(formatDecimal(press('mul 3 =', reduce({ ...start(), memory: back.memory! }, { type: 'memory', op: 'recall' })).value)).toBe('1');
  });
  it.each([[{ value: 'e' }], [{ value: '1e99999' }], [{ tokens: ['and'] }], [{ tokens: [['1e0', { from: '1e0', calls: [{ id: 'sin', angle: 'vueltas' }] }]] }], [{ tokens: [['1e0', { from: '1e0', calls: [{ id: 'nada', angle: 'deg' }] }]] }]])('descarta una cuenta con %j', (damage) => {
    const [good] = codecs.history.encode(press('1 add 1 =', start()).history) as object[];
    expect(codecs.history.decode([{ ...good, ...damage }, good])).toHaveLength(1);
  });
});

it('ninguna secuencia de teclas rompe el estado', () => {
  const action: fc.Arbitrary<Action> = fc.oneof(
    { weight: 6, arbitrary: fc.record({ type: fc.constant('digit' as const), digit: fc.nat(9) }) },
    { weight: 6, arbitrary: fc.record({ type: fc.constant('operation' as const), id: fc.constantFrom(...operations.all().map((o) => o.id)) }) },
    { weight: 6, arbitrary: fc.constantFrom<Action[]>({ type: 'open' }, { type: 'close' }, { type: 'equals' }, { type: 'backspace' }, { type: 'clearEntry' }, { type: 'point' }, { type: 'exponent' }) },
    fc.record({ type: fc.constant('caret' as const), after: fc.integer({ min: -2, max: 40 }) }),
    fc.record({ type: fc.constant('angle' as const), angle: fc.constantFrom('deg' as const, 'rad' as const, 'grad' as const) }),
    fc.record({ type: fc.constant('memory' as const), op: fc.constantFrom('store' as const, 'recall' as const, 'add' as const, 'subtract' as const, 'clear' as const) }),
  );
  const present = createPresenter(i18n('es'));
  return fc.assert(fc.property(fc.array(action, { maxLength: 40 }), (actions) => {
    const state = actions.reduce(reduce, initialState);
    expect(String(present(state)['value'])).not.toMatch(/NaN|undefined|Infinity/);
    expect(formatDecimal(press('AC 2 add 3 =', state).value)).toBe('5');
  }), { numRuns: 300 });
});
