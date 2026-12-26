import type { Rgba, Surface } from '@/core/contracts';
import { strokeTriangles } from './stroke';

const VERTEX = `attribute vec2 p; uniform vec2 size;
void main() { gl_Position = vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., 0., 1.); }`;
const FRAGMENT = `precision mediump float; uniform vec4 color;
void main() { gl_FragColor = vec4(color.rgb * color.a, color.a); }`;

function link(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader); // se libera junto al programa
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** Devuelve null si WebGL no está disponible; quien llama elige la alternativa. */
export function createWebgl(canvas: HTMLCanvasElement): Surface | null {
  const context = canvas.getContext('webgl', { antialias: true });
  const program = context && link(context);
  if (!context || !program) return null;
  const gl = context;
  const buffer = gl.createBuffer();
  const position = gl.getAttribLocation(program, 'p');
  const size = gl.getUniformLocation(program, 'size');
  const fill = gl.getUniformLocation(program, 'color');

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function draw(triangles: Float32Array, color: Rgba): void {
    if (triangles.length === 0) return;
    gl.bufferData(gl.ARRAY_BUFFER, triangles, gl.DYNAMIC_DRAW);
    gl.uniform4f(fill, ...color);
    gl.drawArrays(gl.TRIANGLES, 0, triangles.length / 2);
  }

  return {
    backend: 'webgl',
    canvas,
    resize(width, height, dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(size, width, height);
    },
    clear([r, g, b, a]) {
      gl.clearColor(r * a, g * a, b * a, a);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    rect(x, y, w, h, color) {
      draw(new Float32Array([x, y, x + w, y, x, y + h, x, y + h, x + w, y, x + w, y + h]), color);
    },
    polyline: (points, thickness, color) => draw(strokeTriangles(points, thickness), color),
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext(); // el navegador limita los contextos vivos
    },
  };
}
