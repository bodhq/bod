import { fragment } from "./glass-shader";

const vertex = `#version 300 es
void main(){
    gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
}`;

export function mountGlass(host: HTMLElement) {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: true,
    powerPreference: "low-power",
  });
  const program = gl?.createProgram();
  if (!gl || !program) return;

  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  return animate(host, canvas, gl, program);
}

function animate(
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
) {
  // biome-ignore lint/correctness/useHookAtTopLevel: metoda WebGL pro aktivaci shaderu
  gl.useProgram(program);
  const resolution = gl.getUniformLocation(program, "resolution");
  const time = gl.getUniformLocation(program, "time");
  const dark = gl.getUniformLocation(program, "dark");
  const root = document.documentElement;
  let start: number | undefined;
  let frame = 0;
  let disposed = false;

  function schedule() {
    if (!frame && !disposed) frame = requestAnimationFrame(draw);
  }

  function draw(now: number) {
    frame = 0;
    start ??= now;
    const progress = Math.min(1, (now - start) / 4500);
    gl.uniform1f(time, progress);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!canvas.isConnected) host.append(canvas);
    if (progress < 1) schedule();
  }

  function paint() {
    const { clientWidth, clientHeight } = host;
    if (!clientWidth || !clientHeight) return;
    // omez pocet fragmentu i na velkych displejich s vysokou hustotou bodu
    const scale = Math.min(
      devicePixelRatio,
      2,
      Math.sqrt(1_600_000 / (clientWidth * clientHeight)),
    );
    const width = Math.round(clientWidth * scale);
    const height = Math.round(clientHeight * scale);
    if (canvas.width !== width || canvas.height !== height || !canvas.isConnected) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(resolution, width, height);
    }
    gl.uniform1i(dark, Number(root.matches(".dark, [data-theme=dark]")));
    schedule();
  }

  const size = new ResizeObserver(paint);
  const theme = new MutationObserver(paint);
  size.observe(host);
  theme.observe(root, { attributeFilter: ["class", "data-theme"] });
  canvas.addEventListener("webglcontextlost", dispose);
  paint();

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    size.disconnect();
    theme.disconnect();
    canvas.removeEventListener("webglcontextlost", dispose);
    canvas.remove();
    // biome-ignore lint/correctness/useHookAtTopLevel: metoda WebGL pro odpojeni shaderu
    gl.useProgram(null);
    gl.deleteProgram(program);
  }
  return dispose;
}
