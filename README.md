<p align="center"><img src="public/icon.svg" width="96" alt=""></p>

# Astra Calculator

*Per aspera ad astra*: un pequeño observatorio de calculadoras. Cada una es un astro independiente que orbita el mismo núcleo; puedes añadir o apagar cualquiera sin alterar la órbita de las demás.

| Calculadora | Estado |
| --- | --- |
| Científica | Disponible |
| Programador | Disponible |
| Normal y gráfica | Previstas |

La científica calcula con 40 cifras decimales exactas (0,1 + 0,2 es 0,3): trigonometría en grados, radianes y gradianes, hiperbólicas, logaritmos, potencias, raíces y factorial.

La de programador trabaja con enteros de 8 a 64 bits en HEX, DEC, OCT y BIN, con operaciones de bits, desplazamientos, rotaciones, edición bit a bit, memoria e historial.

La app está en español e inglés y tiene tema claro y oscuro; por defecto sigue el idioma y el tema del sistema.

## Empezar

Necesitas Node 22.23.4 o posterior y pnpm.

```bash
pnpm install
pnpm dev          # en el navegador
pnpm tauri dev    # como app de escritorio (requiere Rust y WebKitGTK)
pnpm verify       # todas las comprobaciones (requiere Chrome)
```

Los requisitos de escritorio y Android están en [docs/dependencies.html](docs/dependencies.html).

## Documentación

La documentación son archivos HTML divididos en secciones con `id`, para abrirlos en el navegador o consultar solo la parte necesaria:

```bash
pnpm ctx                                       # índice
pnpm ctx '#rules'                              # reglas del proyecto
pnpm ctx '[data-kind=task][data-status=todo]'  # pendiente
```

Empieza por [docs/index.html](docs/index.html).

## Licencia

[MIT](LICENSE) © 2026 jason-devcode
