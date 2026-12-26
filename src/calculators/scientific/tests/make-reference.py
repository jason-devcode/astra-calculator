"""Genera reference.json con `bc`, ajeno al código que se prueba.  Uso: python3 make-reference.py > reference.json"""
import json, subprocess
from decimal import Decimal, getcontext

getcontext().prec = 45
LIB = '''scale=120
pi=4*a(1)
define t(x){return s(x)/c(x)}
define z(x){return a(x/sqrt(1-x*x))}
define sh(x){return (e(x)-e(-x))/2}
define ch(x){return (e(x)+e(-x))/2}
define p(x,y){return e(y*l(x))}
'''.replace('sh(', 'g(').replace('ch(', 'h(')
D, G = '*pi/180', '*pi/200'
cases = []
def case(fn, args, expr, unit='rad'): cases.append((fn, args, unit, expr))

for x in ['0.5', '1', '2', '3', '-1.25', '10', '100.5', '1000000', '0.0000000001']:
    for fn, f in (('sin', 's'), ('cos', 'c'), ('tan', 't')): case(fn, [x], f'{f}({x})')
for x in ['1', '33.3', '89.999', '200', '-725.5']:
    for fn, f in (('sin', 's'), ('cos', 'c'), ('tan', 't')):
        case(fn, [x], f'{f}({x}{D})', 'deg'); case(fn, [x], f'{f}({x}{G})', 'grad')
for x in ['0.1', '0.5', '-0.75', '0.999999', '0.0000000001']:
    case('asin', [x], f'z({x})'); case('acos', [x], f'pi/2-z({x})'); case('asin', [x], f'z({x})*180/pi', 'deg')
    case('atanh', [x], f'l((1+{x})/(1-({x})))/2')
for x in ['0.1', '1', '-3', '1000', '0.0000000001']:
    case('atan', [x], f'a({x})'); case('atan', [x], f'a({x})*200/pi', 'grad'); case('asinh', [x], f'l({x}+sqrt({x}*{x}+1))')
for x in ['1.0000001', '1.5', '20', '123456']: case('acosh', [x], f'l({x}+sqrt({x}*{x}-1))')
for x in ['0.1', '1', '-2.5', '30', '0.0000000001']:
    case('sinh', [x], f'g({x})'); case('cosh', [x], f'h({x})'); case('tanh', [x], f'g({x})/h({x})')
for x in ['0.1', '1', '-1', '10', '-20.5', '100', '0.0000000001']: case('exp', [x], f'e({x})')
for x in ['2', '10', '0.5', '1.0000000001', '123456789', '0.00000001', '9.99']: case('ln', [x], f'l({x})'); case('log', [x], f'l({x})/l(10)')
for x in ['2', '3', '0.5', '123456.789']: case('sqrt', [x], f'sqrt({x})'); case('cbrt', [x], f'p({x},1/3)')
for x, y in [('2', '0.5'), ('1.5', '10.25'), ('10', '-3.3'), ('1.0000001', '1000000'), ('0.2', '7.7')]: case('pow', [x, y], f'p({x},{y})')
for x, y in [('10', '3'), ('2', '12'), ('5', '0.7'), ('100', '-4')]: case('root', [x, y], f'p({x},1/({y}))')

program = LIB + '\n'.join(expr for *_, expr in cases) + '\n'
lines = subprocess.run(['bc', '-l'], input=program, capture_output=True, text=True, check=True, env={'BC_LINE_LENGTH': '0', 'PATH': '/usr/bin:/bin'}).stdout.split()
assert len(lines) == len(cases)
def clean(v):
    v = Decimal(v)
    return str(+v) if abs(v) > Decimal("1e-100") else "0"  # residuo de un cero exacto

print('[\n' + ',\n'.join(json.dumps([fn, args, unit, clean(v)]) for (fn, args, unit, _), v in zip(cases, lines)) + '\n]')
