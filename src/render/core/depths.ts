/**
 * Some graphics chips answer "in shadow" whenever they are asked to compare depths. The simulated iPhone does, for every format and even when told to
 * always say yes, and Apple's oldest chips are known for the same gap; the whole ground goes dark there. So the chip is asked once, at the start,
 * about a point at half depth: a quarter is in front of it, three quarters are behind. Leaves everything as three.js expects to find it.
 */
export function comparesDepths(gl: WebGL2RenderingContext): boolean {
  const T = gl.TEXTURE_2D, F = gl.FRAMEBUFFER, p = gl.createProgram(), fb = gl.createFramebuffer(), view = gl.getParameter(gl.VIEWPORT) as Int32Array, px = new Uint8Array(4);
  const head = '#version 300 es\nprecision highp float; precision highp sampler2DShadow;\n', src: [number, string][] = [
    [gl.VERTEX_SHADER, 'void main() { gl_Position = vec4( 0.0, 0.0, 0.0, 1.0 ); gl_PointSize = 1.0; }'],
    [gl.FRAGMENT_SHADER, 'uniform sampler2DShadow depth; out vec4 o; void main() { o = vec4( textureLod( depth, vec3( 0.5, 0.5, 0.25 ), 0.0 ), textureLod( depth, vec3( 0.5, 0.5, 0.75 ), 0.0 ), 0.0, 1.0 ); }']];
  for (const [kind, text] of src) { const s = gl.createShader(kind)!; gl.shaderSource(s, head + text); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p);
  const dot = (format: number): WebGLTexture => { const t = gl.createTexture(); gl.bindTexture(T, t); gl.texStorage2D(T, 1, format, 1, 1); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t; };
  const colour = dot(gl.RGBA8), depth = dot(gl.DEPTH_COMPONENT24); gl.texParameteri(T, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(T, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  gl.bindFramebuffer(F, fb); gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, T, colour, 0); gl.framebufferTexture2D(F, gl.DEPTH_ATTACHMENT, T, depth, 0);
  gl.clearDepth(0.5); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.clearDepth(1); gl.framebufferTexture2D(F, gl.DEPTH_ATTACHMENT, T, null, 0);
  gl.viewport(0, 0, 1, 1); gl.useProgram(p); gl.drawArrays(gl.POINTS, 0, 1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.useProgram(null); gl.bindFramebuffer(F, null); gl.bindTexture(T, null); gl.viewport(view[0]!, view[1]!, view[2]!, view[3]!); gl.deleteProgram(p); gl.deleteFramebuffer(fb); gl.deleteTexture(colour); gl.deleteTexture(depth);
  return px[0]! > 200 && px[1]! < 55;
}
