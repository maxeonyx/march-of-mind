// Draws round-ended cones on a table, with the light where the shadows say it is.
import { handParts } from "./hand.js";
import { DISTANCE, LIGHT, camera } from "./camera.js";

const FLOATS = 12, MOST = 48, SHADOW = 1280, REACH = 10.5;
const light = (() => {
  const n = Math.hypot(...LIGHT), f = LIGHT.map((v) => -v / n), r = [1, 0, -f[0] / f[2] * 0];
  const d = r[0] * f[0] + r[1] * f[1] + r[2] * f[2], x = r.map((v, i) => v - f[i] * d), m = Math.hypot(...x), rr = x.map((v) => v / m);
  return { f, r: rr, u: [rr[1] * f[2] - rr[2] * f[1], rr[2] * f[0] - rr[0] * f[2], rr[0] * f[1] - rr[1] * f[0]] };
})();

const ROOM = [0.91, 0.888, 0.853];
const PLACE = `#version 300 es
  precision highp float;
  layout(location=0) in vec4 point; // xyz on a unit ball, w which end
  layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 ink;
  void place(out vec3 p, out vec3 n) {
    vec3 d = b.xyz - a.xyz; float len = length(d);
    vec3 y = len > 1e-4 ? d / len : vec3(0, 1, 0);
    vec3 x = normalize(abs(y.x) < .8 ? cross(y, vec3(1, 0, 0)) : cross(y, vec3(0, 0, 1))), z = cross(x, y);
    n = x * point.x + y * point.y + z * point.z;
    p = mix(a.xyz, b.xyz, point.w) + n * mix(a.w, b.w, point.w);
  }
  uniform vec3 sunR, sunU, sunF;
  vec3 sun(vec3 p) { p -= vec3(0, 1, 2.5); return vec3(dot(p, sunR), dot(p, sunU), dot(p, sunF)) / ${REACH.toFixed(1)}; }`;
const SHADE = `#version 300 es
  precision highp float; precision highp sampler2DShadow; precision highp sampler2D;
  uniform sampler2DShadow dark; uniform sampler2D far; uniform vec3 sunF, eye; uniform float floorOnly; uniform vec3 ball;
  in vec3 p, n, s; in vec4 colour; out vec4 paint;
  // The higher the thing that blocks the light, the softer its shadow.
  float lit(vec3 q, float turn) {
    vec2 at = q.xy * .5 + .5; float here = q.z * .5 + .5 - .0016, gap = 0., hits = 0.;
    for (int i = 0; i < 12; i++) {
      float r = sqrt((float(i) + .5) / 12.), t = float(i) * 2.39996 + turn;
      float z = texture(far, at + vec2(cos(t), sin(t)) * r * .022).r;
      if (z < here) { gap += here - z; hits += 1.; }
    }
    if (hits < .5) return 1.;
    float wide = clamp(gap / hits * .13, .0022, .02), sum = 0.;
    for (int i = 0; i < 24; i++) {
      float r = sqrt((float(i) + .5) / 24.), t = float(i) * 2.39996 + turn;
      sum += texture(dark, vec3(at + vec2(cos(t), sin(t)) * r * wide, here));
    }
    return sum / 24.;
  }
  void main() {
    vec3 N = normalize(n), L = -sunF, V = normalize(eye - p);
    float turn = 6.283 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
    // Right where the ball stands, the shadow map is too coarse to see that no light gets under it.
    float under = floorOnly > .5 ? smoothstep(.1, .4, length(p.xz - ball.xz) + max(ball.y - 1., 0.) * 4.) : 1.;
    float sunlit = under * lit(s, turn) * smoothstep(0., .25, dot(N, L)) * max(dot(N, L), 0.);
    vec3 sky = mix(vec3(.30, .28, .29), vec3(.62, .65, .70), N.y * .5 + .5);
    vec3 toBall = ball - p; float d = length(toBall);
    float shut = floorOnly > .5 || d > 1.02 ? clamp(dot(N, toBall / d), 0., 1.) / (d * d) : 0.;
    if (floorOnly < .5) sky *= mix(.75, 1., smoothstep(0., 1.6, p.y));
    vec3 light = sky * (1. - .85 * shut) + vec3(.62, .58, .52) * sunlit;
    float shine = pow(max(dot(N, normalize(L + V)), 0.), 40.) * colour.a * sunlit;
    float rim = pow(1. - max(dot(N, V), 0.), 3.) * .12 * colour.a;
    paint = vec4(pow(colour.rgb * light + shine * .35 + rim, vec3(1. / 2.2)), 1);
  }`;

// Two half balls, pulled apart along the part's length.
function capsule() {
  const AROUND = 28, UP = 9, points = [], index = [];
  for (const end of [0, 1]) for (let i = 0; i <= UP; i++) for (let j = 0; j <= AROUND; j++) {
    const lat = (end === 0 ? i / UP - 1 : i / UP) * Math.PI / 2, lon = 2 * Math.PI * j / AROUND;
    points.push(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon), end);
  }
  const row = AROUND + 1;
  for (let i = 0; i < 2 * UP + 1; i++) for (let j = 0; j < AROUND; j++) { const k = i * row + j; index.push(k, k + row, k + 1, k + 1, k + row, k + row + 1); }
  return { points: new Float32Array(points), index: new Uint16Array(index) };
}

const SHELL = [0.74, 0.76, 0.78, 1], JOINT = [0.12, 0.125, 0.14, 0.6], SLEEVE = [0.12, 0.125, 0.14, 0.5], PAD = [0.2, 0.21, 0.23, 0.2];
const BALL_INK = [0.86, 0.23, 0.1, 0.8], TABLE = [0.66, 0.63, 0.58, 0];

function things({ hand, ball }) {
  const { digits, palm, arm } = handParts(hand), out = [];
  const add = (p, ink) => out.push(...p.a, p.ra, ...p.b, p.rb, ...ink);
  const dot = (at, r, ink) => add({ a: at, b: at, ra: r, rb: r }, ink);
  dot(ball, 1, BALL_INK);
  for (const digit of digits) digit.forEach((p, i) => { add(p, SHELL); dot(p.a, p.ra * 1.045, JOINT); });
  for (const p of palm) add(p, SHELL);
  add(arm[0], JOINT); add(arm[1], SLEEVE);
  return new Float32Array(out);
}

export default function newView(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
  if (gl === null) throw new Error("This page draws with WebGL 2, and this browser has none.");
  const build = (vertex, fragment) => {
    const program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return { program, at: (name) => gl.getUniformLocation(program, name) };
  };
  const caster = build(`${PLACE} void main() { vec3 p, n; place(p, n); gl_Position = vec4(sun(p), 1); }`, `#version 300 es
    precision highp float; void main() {}`);
  const seen = `uniform vec3 eye, camR, camU, camF; uniform vec2 half_; out vec3 p, n, s; out vec4 colour;
    void show() { vec3 d = p - eye; float z = dot(d, camF); s = sun(p + n * .03); gl_Position = vec4(dot(d, camR) * ${DISTANCE.toFixed(1)} / half_.x, dot(d, camU) * ${DISTANCE.toFixed(1)} / half_.y, (z * 404. - 3200.) / 396., z); }`;
  const solid = build(`${PLACE} ${seen} void main() { place(p, n); colour = ink; show(); }`, SHADE);
  const table = build(`${PLACE} ${seen} void main() { p = vec3(point.x, 0, point.z) * 300.; n = vec3(0, 1, 0); colour = vec4(${TABLE.join(",")}); show(); }`, SHADE);

  const { points, index } = capsule();
  const buffer = (target, data, use) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, use); return b; };
  const solids = gl.createVertexArray(); gl.bindVertexArray(solids);
  buffer(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  buffer(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  const parts = buffer(gl.ARRAY_BUFFER, MOST * FLOATS * 4, gl.DYNAMIC_DRAW);
  for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, FLOATS * 4, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
  const flat = gl.createVertexArray(); gl.bindVertexArray(flat);
  buffer(gl.ARRAY_BUFFER, new Float32Array([-1, 0, -1, 0, 1, 0, -1, 0, -1, 0, 1, 0, 1, 0, 1, 0]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

  const depth = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, depth);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
  const target = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  const [compared, plain] = [true, false].map((compare) => {
    const s = gl.createSampler(), filter = compare ? gl.LINEAR : gl.NEAREST;
    gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, filter); gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, filter);
    gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (compare) gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    return s;
  });
  for (const unit of [0, 1]) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, depth); gl.bindSampler(unit, unit === 0 ? compared : plain); }
  gl.enable(gl.DEPTH_TEST); gl.clearColor(...ROOM, 1);

  return function draw(scene, turn, tip) {
    const wide = canvas.width, tall = canvas.height, across = 3.75 * Math.max(1, wide / tall), cam = camera(turn, tip);
    const data = things(scene), count = data.length / FLOATS;
    gl.bindBuffer(gl.ARRAY_BUFFER, parts); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    const sun = ({ at }) => { gl.uniform3fv(at("sunR"), light.r); gl.uniform3fv(at("sunU"), light.u); gl.uniform3fv(at("sunF"), light.f); };
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(caster.program); sun(caster); gl.bindVertexArray(solids);
    gl.drawElementsInstanced(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0, count);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, wide, tall); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const p of [solid, table]) {
      gl.useProgram(p.program); sun(p);
      gl.uniform3fv(p.at("eye"), cam.eye); gl.uniform3fv(p.at("camR"), cam.r); gl.uniform3fv(p.at("camU"), cam.u); gl.uniform3fv(p.at("camF"), cam.f);
      gl.uniform2f(p.at("half_"), across, across * tall / wide);
      gl.uniform3fv(p.at("ball"), scene.ball); gl.uniform1i(p.at("dark"), 0); gl.uniform1i(p.at("far"), 1); gl.uniform1f(p.at("floorOnly"), p === table ? 1 : 0);
      gl.bindVertexArray(p === solid ? solids : flat);
      if (p === solid) gl.drawElementsInstanced(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0, count); else gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  };
}
