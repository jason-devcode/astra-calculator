/** Los filtros en la gráfica, para verlos cambiar al momento. Hace las cuentas de filters.ts, que es quien lee; un test compara las dos. */
import { AROUND, FIRM, NARROW, needsColor, RIDGE, softness, STAIN, WIDE, type Tiles } from './filters';
import { isSwitch, type Tone } from './tone';

export interface View {
  readonly source: TexImageSource;
  /** Lo que mide lo dibujado. */
  readonly width: number;
  readonly height: number;
  /** Qué parte de la imagen, de 0 a 1. */
  readonly part: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** Si es la misma imagen que la vez anterior, no hace falta volver a subirla. */
  readonly still: boolean;
}
export interface Glass {
  /** Dibuja la imagen con esos filtros, sin la cuadrícula ni los trazos, que no sabe hacer. El lienzo vale hasta la próxima vez. */
  draw(view: View, steps: Tone, unit: number, papers: ReadonlyMap<number, Tiles>): HTMLCanvasElement;
  /** Si el sistema se ha llevado la gráfica, como hace un móvil con una app en segundo plano: hay que abrir otra. */
  readonly lost: boolean;
  dispose(): void;
}

const VERTEX = `#version 300 es
in vec2 spot; uniform bool last; out vec2 uv;
void main() { uv = spot; gl_Position = vec4(spot * 2. - 1., 0., 1.); if (last) uv.y = 1. - uv.y; }`;
/** Cada `op` es un paso; `a`, su valor. */
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv; out vec4 color;
uniform sampler2D image, soft, far, paper;
uniform int op, low; uniform float a, rest; uniform vec2 way; uniform vec4 part; uniform bool gray;
vec3 read(vec2 at) { return texture(image, at).rgb; }
void main() {
  vec3 c = op == 0 ? read(part.xy + uv * part.zw) : read(uv);
  if (gray) c = vec3(dot(c, vec3(.3, .59, .11)));
  if (op == 1) c = c * a;
  else if (op == 2) c = (c - .5) * a + .5;
  else if (op == 3) c = pow(c, vec3(1. / a));
  else if (op == 4) {
    vec3 behind = texture(paper, uv).rgb, off = abs(c - behind) / max(behind, 1. - behind);
    c = vec3(1. - clamp((max(off.r, max(off.g, off.b)) - a) / (1. - a), 0., 1.));
  } else if (op == 5) {
    for (int i = 1; i <= low; i++) c += read(uv + way * float(i)) + read(uv - way * float(i));
    c += rest * (read(uv + way * float(low + 1)) + read(uv - way * float(low + 1)));
    c /= 2. * (float(low) + rest) + 1.;
  } else if (op == 6) c = c + a * (c - texture(soft, uv).rgb);
  else if (op == 7) c = 1. - ((1. - c) * (1. - a) + clamp((texture(far, uv).rgb - texture(soft, uv).rgb) * ${RIDGE.toFixed(1)}, 0., 1.) * a);
  else if (op == 8) { for (int i = 1; i <= low; i++) c = min(c, min(read(uv + way * float(i)), read(uv - way * float(i)))); }
  else if (op == 9) { for (int i = 1; i <= low; i++) c = max(c, max(read(uv + way * float(i)), read(uv - way * float(i)))); }
  else if (op == 10) { vec3 least = c, most = texture(far, uv).rgb; c = least + (most - least) * smoothstep(${FIRM[0]}, ${FIRM[1]}, (texture(soft, uv).rgb - least) / max(most - least, vec3(1e-4))); }
  color = vec4(clamp(c, 0., 1.), 1.);
}`;
const OPS = { copy: 0, bright: 1, contrast: 2, gamma: 3, paper: 4, box: 5, sharp: 6, edges: 7, least: 8, most: 9, smooth: 10 } as const;
const NAMES = ['image', 'soft', 'far', 'paper'] as const;

interface Target { readonly texture: WebGLTexture; readonly frame: WebGLFramebuffer }

/** Null si no hay gráfica que valga: entonces se hace todo sin ella. */
export function createGlass(): Glass | null {
  const canvas = document.createElement('canvas'), found = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!found) return null;
  const gl = found, fine = gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'); // sin él, 8 bits: se nota apenas
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'spot');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const places = new Map<string, WebGLUniformLocation | null>(), place = (name: string): WebGLUniformLocation | null => { if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name)); return places.get(name)!; };
  NAMES.forEach((name, unit) => gl.uniform1i(place(name), unit));

  function texture(smooth: boolean): WebGLTexture {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
    return made;
  }
  const source = texture(true), paper = texture(true);
  let targets: Target[] = [], width = 0, height = 0, shown: TexImageSource | undefined;

  function resize(across: number, down: number): void {
    if (across === width && down === height) return;
    [width, height] = [across, down];
    Object.assign(canvas, { width, height });
    for (const { texture, frame } of targets) { gl.deleteTexture(texture); gl.deleteFramebuffer(frame); }
    targets = Array.from({ length: 6 }, () => {
      const target = { texture: texture(false), frame: gl.createFramebuffer() };
      gl.texImage2D(gl.TEXTURE_2D, 0, fine ? gl.RGBA16F : gl.RGBA8, width, height, 0, gl.RGBA, fine ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
      return target;
    });
    gl.viewport(0, 0, width, height);
  }
  /** Un paso, de unas imágenes a otra; sin `to`, a la pantalla. */
  function pass(op: number, to: Target | null, images: Partial<Record<(typeof NAMES)[number], WebGLTexture>>, a = 0, gray = false): void {
    // Lo que no se usa se suelta: una imagen no puede ser a la vez entrada y salida, y la gráfica se saltaría el paso sin avisar.
    NAMES.forEach((name, unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, images[name] ?? source); });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(place('op'), op);
    gl.uniform1f(place('a'), a);
    gl.uniform1i(place('gray'), Number(gray));
    gl.uniform1i(place('last'), Number(!to));
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.frame ?? null);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** Desenfoca con dos medias seguidas, a lo ancho y a lo alto. Deja el resultado en `to`. */
  function blur(from: Target, to: Target, spare: Target, reach: number): void {
    gl.uniform1i(place('low'), Math.floor(reach));
    gl.uniform1f(place('rest'), reach - Math.floor(reach));
    let image = from.texture;
    for (let round = 0; round < 2; round++) {
      gl.uniform2f(place('way'), 1 / width, 0);
      pass(OPS.box, spare, { image });
      gl.uniform2f(place('way'), 0, 1 / height);
      pass(OPS.box, to, { image: spare.texture });
      image = to.texture;
    }
  }
  /** Extiende lo más oscuro, o lo más claro, a lo ancho y a lo alto. */
  function spread(op: number, from: Target, to: Target, spare: Target, reach: number): void {
    gl.uniform1i(place('low'), reach);
    gl.uniform2f(place('way'), 1 / width, 0);
    pass(op, spare, { image: from.texture });
    gl.uniform2f(place('way'), 0, 1 / height);
    pass(op, to, { image: spare.texture });
  }
  function lay({ across, down, colors }: Tiles): void {
    const data = new Uint8Array(across * down * 4);
    for (let at = 0; at < across * down; at++) for (let c = 0; c < 4; c++) data[at * 4 + c] = Math.round((colors[c] ?? colors[0]!)[at]! * 255);
    gl.bindTexture(gl.TEXTURE_2D, paper);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, across, down, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  return {
    draw(view, steps, unit, papers) {
      resize(view.width, view.height);
      gl.activeTexture(gl.TEXTURE0);
      if (!view.still || shown !== view.source) {
        gl.bindTexture(gl.TEXTURE_2D, source);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, view.source);
        // Una foto grande reducida de golpe perdería las rayas finas.
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, view.still ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        if (view.still) gl.generateMipmap(gl.TEXTURE_2D);
        shown = view.source;
      }
      gl.uniform4f(place('part'), view.part.x, view.part.y, view.part.width, view.part.height);
      const [, , spare, near, far, low] = targets as [Target, Target, Target, Target, Target, Target];
      let [now, next] = targets as [Target, Target];
      const turn = (): void => { [now, next] = [next, now]; };
      pass(OPS.copy, now, { image: source });
      steps.forEach(({ kind, value }, at) => {
        const gray = !needsColor(steps, at), tiles = papers.get(at);
        if (isSwitch(kind)) return;
        if (kind === 'paper' || kind === 'edges') {
          if (!tiles) return;
          lay(tiles);
          pass(OPS.paper, next, { image: now.texture, paper }, kind === 'paper' ? value * STAIN : 0);
          turn();
          if (kind === 'paper') return;
          blur(now, near, spare, NARROW * unit);
          blur(now, far, spare, WIDE * unit);
          pass(OPS.edges, next, { image: now.texture, soft: near.texture, far: far.texture }, value);
          return turn();
        }
        if (gray) { pass(OPS.copy + 1, next, { image: now.texture }, 1, true); turn(); }
        if (kind === 'blur') { blur(now, next, spare, value * unit); return turn(); }
        if (kind === 'smooth') {
          const reach = value * unit;
          blur(now, near, spare, reach);
          for (const [op, to] of [[OPS.least, low], [OPS.most, far]] as const) { spread(op, now, next, spare, Math.ceil(reach * AROUND)); blur(next, to, spare, reach); }
          pass(OPS.smooth, next, { image: low.texture, soft: near.texture, far: far.texture });
          return turn();
        }
        if (kind === 'sharp') { blur(now, near, spare, softness(unit)); pass(OPS.sharp, next, { image: now.texture, soft: near.texture }, value); return turn(); }
        pass(OPS[kind as 'bright' | 'contrast' | 'gamma'], next, { image: now.texture }, value);
        turn();
      });
      pass(OPS.bright, null, { image: now.texture }, 1);
      return canvas;
    },
    get lost() { return gl.isContextLost(); },
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
