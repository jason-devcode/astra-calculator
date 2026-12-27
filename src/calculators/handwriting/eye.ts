/** Cuándo merece la pena leer lo que ve la cámara: con la imagen quieta y si ha cambiado algo. Así no parpadea ni gasta batería. */
export const SKETCH = { width: 32, height: 24 };
/** Diferencia media de luz entre dos vistazos, sobre 255: por encima, algo se mueve. */
const MOVING = 6;
/** Por debajo, es lo mismo que ya se leyó. Poco: la letra fina en un papel gris apenas cambia la luz al pasar a otra fórmula. */
const SAME = 1;
/** Lo que cuenta que cambie la luz de toda la imagen: la cámara la ajusta sola a menudo. */
const GLOW = 0.2;
/** Tras estos vistazos seguidos en movimiento se lee igual: un pulso inquieto no debe impedirlo. */
const PATIENCE = 12;

const change = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!);
  return sum / a.length;
};

/** Cuánto ha cambiado lo que se ve, sin que cuente apenas que haya más o menos luz. */
function unlike(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let shift = 0, sum = 0;
  for (let i = 0; i < a.length; i++) shift += (a[i]! - b[i]!) / a.length;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]! - shift);
  return sum / a.length + Math.abs(shift) * GLOW;
}

export interface Eye { /** Con un vistazo pequeño, dice si toca leer. */ glance(sketch: ArrayLike<number>): boolean; /** Lo próximo se lee aunque no cambie. */ forget(): void }

export function createEye(): Eye {
  let before: ArrayLike<number> | undefined, read: ArrayLike<number> | undefined, waited = 0;
  return {
    glance(sketch) {
      const still = before !== undefined && change(before, sketch) < MOVING;
      before = sketch;
      if (read && unlike(read, sketch) < SAME) { waited = 0; return false; }
      if (!still && ++waited < PATIENCE) return false;
      read = sketch;
      waited = 0;
      return true;
    },
    forget() { read = undefined; },
  };
}
