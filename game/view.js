// Draws a scene: round-ended cones, a board, and a block of water, on a table, with the light where the shadows say it is.
import { DISTANCE, LIGHT, camera, span } from "./camera.js";

const FLOATS = 12, SHADOW = 1280;
export const FINE = 41; // Points along each side of the board.
const ROOM = [0.91, 0.888, 0.853], TABLE = [0.66, 0.63, 0.58, 0];
const light = (() => {
  const n = Math.hypot(...LIGHT), f = LIGHT.map((v) => -v / n), m = Math.hypot(f[1], f[0]), r = [-f[1] / m, f[0] / m, 0];
  return { f, r, u: [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]] };
})();

// ---- Things, as numbers: { solids, ball, floor, seat, sun, board, water, cold }. All but the solids can be left out.

export const add = (solids, a, ra, b, rb, ink) => solids.push(...a, ra, ...b, rb, ...ink);
export const dot = (solids, at, r, ink) => add(solids, at, r, at, r, ink);
const HAND_AND_BALL = { at: [0, 1, 2.5], reach: 10.5 };

// ---- Shaders.

const HEAD = `#version 300 es
  precision highp float; precision highp sampler2D;
  uniform vec3 sunR, sunU, sunF, sunAt; uniform float sunReach;
  vec3 sun(vec3 p) { p -= sunAt; return vec3(dot(p, sunR), dot(p, sunU), dot(p, sunF)) / sunReach; }`;
// Each of these puts one kind of thing in the scene.
const SOLID = `
  layout(location=0) in vec4 point; // xyz on a unit ball, w which end
  layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 ink;
  void place(out vec3 p, out vec3 n, out vec4 c) {
    vec3 d = b.xyz - a.xyz; float len = length(d);
    vec3 y = len > 1e-4 ? d / len : vec3(0, 1, 0);
    vec3 x = normalize(abs(y.x) < .8 ? cross(y, vec3(1, 0, 0)) : cross(y, vec3(0, 0, 1))), z = cross(x, y);
    n = x * point.x + y * point.y + z * point.z;
    p = mix(a.xyz, b.xyz, point.w) + n * mix(a.w, b.w, point.w);
    c = ink;
  }`;
const BOARD = `
  layout(location=0) in vec4 point; // Where on the board, 0 to 1, then top or bottom, then whether it is the rim.
  uniform sampler2D heights; uniform vec4 board; uniform float rise; uniform vec4 boardInk;
  float high(vec2 g) { g = clamp(g, vec2(0), vec2(${FINE - 1})); ivec2 i = ivec2(min(floor(g), vec2(${FINE - 2}))); vec2 f = g - vec2(i);
    return mix(mix(texelFetch(heights, i, 0).r, texelFetch(heights, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(heights, i + ivec2(0, 1), 0).r, texelFetch(heights, i + ivec2(1, 1), 0).r, f.x), f.y); }
  void place(out vec3 p, out vec3 n, out vec4 c) {
    vec2 g = point.xy * ${FINE - 1}.;
    float step = 2. * board.w / ${FINE - 1}.;
    vec3 up = normalize(vec3((high(g - vec2(1, 0)) - high(g + vec2(1, 0))) * rise, 2. * step, (high(g - vec2(0, 1)) - high(g + vec2(0, 1))) * rise));
    p = board.xyz + vec3((point.x * 2. - 1.) * board.w, high(g) * rise, (point.y * 2. - 1.) * board.w) + up * .035 * point.z;
    vec2 out_ = point.xy * 2. - 1.;
    n = point.w > .5 ? normalize(abs(out_.x) > abs(out_.y) ? vec3(sign(out_.x), 0, 0) : vec3(0, 0, sign(out_.y))) : up * point.z;
    c = boardInk;
  }`;
const FLOOR = `
  layout(location=0) in vec4 point;
  uniform float floorAt;
  void place(out vec3 p, out vec3 n, out vec4 c) { p = vec3(point.x * 300., floorAt, point.z * 300.); n = vec3(0, 1, 0); c = vec4(${TABLE.join(",")}); }`;
const LOOK = `
  uniform vec3 eye, camR, camU, camF; uniform vec2 span; out vec3 p, n, s; out vec4 colour;
  void main() { place(p, n, colour); vec3 d = p - eye; float z = dot(d, camF); s = sun(p + n * .03); gl_Position = vec4(dot(d, camR) * ${DISTANCE.toFixed(1)} / span.x, dot(d, camU) * ${DISTANCE.toFixed(1)} / span.y, (z * 404. - 3200.) / 396., z); }`;
const CAST = `void main() { vec3 p, n; vec4 c; place(p, n, c); gl_Position = vec4(sun(p), 1); }`;

const WATER = `
  uniform vec3 eye; uniform vec4 water; // Half its width, its depth, how much of it there is, and how disturbed it is.
  // How far the light from p to your eye goes through the block of water.
  float under(vec3 p) {
    vec3 d = eye - p; float len = length(d); d /= len;
    vec3 lo = (vec3(-water.x, -water.y, -water.x) - p) / d, hi = (vec3(water.x, 0, water.x) - p) / d, a = min(lo, hi), b = max(lo, hi);
    return max(0., min(min(b.x, min(b.y, b.z)), len) - max(max(a.x, max(a.y, a.z)), 0.));
  }`;
const SHADE = `${HEAD.replace("uniform vec3 sunR", "precision highp sampler2DShadow; uniform vec3 sunR")}
  ${WATER}
  uniform sampler2DShadow dark; uniform sampler2D far; uniform vec3 ball; uniform float isFloor, cold;
  in vec3 p, n, s; in vec4 colour; out vec4 paint;
  // The higher the thing that blocks the light, the softer its shadow.
  float lit(vec3 q, float turn) {
    vec2 at = q.xy * .5 + .5; float here = q.z * .5 + .5 - .0016, gap = 0., hits = 0.;
    for (int i = 0; i < 12; i++) {
      float r = sqrt((float(i) + .5) / 12.), t = float(i) * 2.39996 + turn;
      float z = texture(far, at + vec2(cos(t), sin(t)) * r * .02).r;
      if (z < here) { gap += here - z; hits += 1.; }
    }
    if (hits < .5) return 1.;
    float wide = clamp(gap / hits * .13, .0018, .018), sum = 0.;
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
    float contact = isFloor > .5 ? smoothstep(.1, .4, length(p.xz - ball.xz) + max(ball.y - 1., 0.) * 4.) : 1.;
    float sunlit = contact * lit(s, turn) * smoothstep(0., .25, dot(N, L)) * max(dot(N, L), 0.);
    vec3 sky = mix(vec3(.30, .28, .29), vec3(.62, .65, .70), N.y * .5 + .5);
    vec3 toBall = ball - p; float d = length(toBall);
    float shut = isFloor > .5 || d > 1.02 ? clamp(dot(N, toBall / d), 0., 1.) / (d * d) : 0.;
    if (isFloor < .5) sky *= mix(.75, 1., smoothstep(0., 1.6, p.y + 20. * water.z));
    vec3 light = sky * (1. - .85 * shut) + vec3(.62, .58, .52) * sunlit;
    float shine = pow(max(dot(N, normalize(L + V)), 0.), 40.) * colour.a * sunlit;
    float rim = pow(1. - max(dot(N, V), 0.), 3.) * .12 * colour.a;
    vec3 c = colour.rgb * light + shine * .35 + rim;
    if (water.z > 0.) {
      c = mix(c, vec3(.105, .20, .235), (1. - exp(-.62 * under(p))) * water.z);
      // Where something comes through the surface, a bright line.
      if (isFloor < .5) c = mix(c, vec3(1.05, 1.08, 1.06), water.z * .85 * (1. - smoothstep(.7, 1.9, abs(p.y) / (fwidth(p.y) + 1e-5))) * smoothstep(0., .004, fwidth(p.y)));
    }
    c = mix(c, vec3(dot(c, vec3(.3, .6, .1))) * vec3(.80, .90, 1.02), cold);
    paint = vec4(pow(c, vec3(1. / 2.2)), 1);
    // Far off, the table fades into the room.
    if (isFloor > .5) paint.rgb = mix(paint.rgb, vec3(${ROOM}), smoothstep(12., 45., length(p.xz)));
  }`;

const SURFACE = `${HEAD} ${WATER}
  layout(location=0) in vec4 point; // A cube, from -1 to 1, and which way its side faces: 1 is up.
  layout(location=1) in vec3 faces;
  uniform vec3 camR, camU, camF; uniform vec2 span; out vec3 p, n;
  void main() { p = vec3(point.x * water.x, (point.y * .5 - .5) * water.y, point.z * water.x); n = faces; vec3 d = p - eye; float z = dot(d, camF);
    gl_Position = vec4(dot(d, camR) * ${DISTANCE.toFixed(1)} / span.x, dot(d, camU) * ${DISTANCE.toFixed(1)} / span.y, (z * 404. - 3200.) / 396., z); }`;
const GLASS = `${HEAD} ${WATER}
  uniform float time; in vec3 p, n; out vec4 paint;
  void main() {
    vec3 V = normalize(eye - p), N = n;
    if (n.y > .5) {
      vec2 w = vec2(0); for (int i = 0; i < 4; i++) { float a = float(i) * 1.7 + .4, k = 1.6 + float(i) * .9; w += vec2(cos(a), sin(a)) * cos(dot(p.xz, vec2(cos(a), sin(a))) * k + time * (1.1 + float(i) * .5)) * (.012 + water.w * .10); }
      N = normalize(vec3(w.x, 1, w.y));
    }
    float facing = max(dot(N, V), 0.); if (facing <= 0.) discard;
    float mirror = .03 + .97 * pow(1. - facing, 5.), glint = pow(max(dot(N, normalize(V - sunF)), 0.), 120.);
    vec2 e = abs(n.y) > .5 ? abs(p.xz) : vec2(max(abs(p.x), abs(p.z)) * step(.5, abs(n.x) + abs(n.z)) - water.x + max(min(abs(p.x), abs(p.z)), 0.), 0.);
    float edge = n.y > .5 ? smoothstep(water.x - .05, water.x, max(e.x, e.y)) : 0.;
    paint = vec4(vec3(.93, .96, .97), water.z * clamp(.05 + mirror * .75 + glint * .5 + edge * .3, 0., .9));
  }`;

// ---- Shapes.

// Two half balls, pulled apart along the part's length.
function capsule() {
  const AROUND = 28, UP = 9, points = [], index = [];
  for (const end of [0, 1]) for (let i = 0; i <= UP; i++) for (let j = 0; j <= AROUND; j++) {
    const lat = (end === 0 ? i / UP - 1 : i / UP) * Math.PI / 2, lon = 2 * Math.PI * j / AROUND;
    points.push(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon), end);
  }
  const row = AROUND + 1;
  for (let i = 0; i < 2 * UP + 1; i++) for (let j = 0; j < AROUND; j++) { const k = i * row + j; index.push(k, k + row, k + 1, k + 1, k + row, k + row + 1); }
  return { points, index };
}
// A thin sheet: its top, its bottom, and a rim round the edge.
function sheet() {
  const points = [], index = [], last = FINE - 1;
  const quad = (a, b, c, d) => index.push(a, b, c, c, b, d);
  for (const side of [1, -1]) {
    const from = points.length / 4;
    for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) points.push(i / last, j / last, side, 0);
    for (let j = 0; j < last; j++) for (let i = 0; i < last; i++) { const k = from + j * FINE + i; quad(k, k + 1, k + FINE, k + FINE + 1); }
  }
  for (const at of [(t) => [t, 0], (t) => [t, 1], (t) => [0, t], (t) => [1, t]]) {
    const from = points.length / 4;
    for (let i = 0; i < FINE; i++) for (const side of [1, -1]) points.push(...at(i / last), side, 1);
    for (let i = 0; i < last; i++) quad(from + 2 * i, from + 2 * i + 1, from + 2 * i + 2, from + 2 * i + 3);
  }
  return { points, index };
}
function cube() {
  const points = [], faces = [], index = [];
  for (const [n, u, v] of [[[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [1, 0, 0], [0, 1, 0]]]) {
    const k = points.length / 4;
    for (const [s, t] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { points.push(...n.map((c, i) => c + u[i] * s + v[i] * t), 0); faces.push(...n); }
    index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  return { points, faces, index };
}

// ---- A canvas that can draw a scene.

export default function newView(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
  if (gl === null) throw new Error("This page draws with WebGL 2, and this browser has none.");
  function build(vertex, fragment) {
    const program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const places = new Map();
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name, type } = gl.getActiveUniform(program, i); places.set(name, [gl.getUniformLocation(program, name), type]); }
    const send = { [gl.FLOAT]: "uniform1f", [gl.FLOAT_VEC2]: "uniform2fv", [gl.FLOAT_VEC3]: "uniform3fv", [gl.FLOAT_VEC4]: "uniform4fv", [gl.SAMPLER_2D]: "uniform1i", [gl.SAMPLER_2D_SHADOW]: "uniform1i" };
    return (values) => { gl.useProgram(program); for (const [name, [at, type]] of places) gl[send[type]](at, values[name]); };
  }
  const NOTHING = `#version 300 es
    precision highp float; void main() {}`;
  const cast = { solid: build(HEAD + SOLID + CAST, NOTHING), board: build(HEAD + BOARD + CAST, NOTHING) };
  const show = { solid: build(HEAD + SOLID + LOOK, SHADE), board: build(HEAD + BOARD + LOOK, SHADE), floor: build(HEAD + FLOOR + LOOK, SHADE), water: build(SURFACE, GLASS) };

  const buffer = (target, data, use) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, use); return b; };
  function shape({ points, index }) {
    const array = gl.createVertexArray(); gl.bindVertexArray(array);
    buffer(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    return { array, count: index.length };
  }
  const solid = shape(capsule()), parts = buffer(gl.ARRAY_BUFFER, 0, gl.DYNAMIC_DRAW);
  for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, FLOATS * 4, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
  const board = shape(sheet()), floor = shape({ points: [-1, 0, -1, 0, 1, 0, -1, 0, -1, 0, 1, 0, 1, 0, 1, 0], index: [0, 1, 2, 2, 1, 3] });
  const box = cube(), block = shape(box);
  buffer(gl.ARRAY_BUFFER, new Float32Array(box.faces), gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  const texture = (unit, format, size) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, size, size); return t; };
  const depth = texture(0, gl.DEPTH_COMPONENT24, SHADOW); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, depth); texture(2, gl.R32F, FINE);
  const shadows = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shadows);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  [gl.LINEAR, gl.NEAREST, gl.NEAREST].forEach((filter, unit) => {
    const s = gl.createSampler(); gl.bindSampler(unit, s);
    for (const which of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.samplerParameteri(s, which, filter);
    for (const which of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(s, which, gl.CLAMP_TO_EDGE);
    if (unit === 0) gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  });
  gl.enable(gl.DEPTH_TEST); gl.clearColor(...ROOM, 1); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  return function draw(scene, turn, tip) {
    const { solids, seat = 1, ball = [0, -99, 0], floorAt = 0, sun = HAND_AND_BALL, cold = 0, water, time = 0 } = scene, { width, height } = canvas;
    const cam = camera(turn, tip, seat), count = solids.length / FLOATS;
    const values = {
      eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, span: span(width, height), sunR: light.r, sunU: light.u, sunF: light.f, sunAt: sun.at, sunReach: sun.reach,
      ball, floorAt, cold, time, isFloor: 0, water: water ?? [0, 0, 0, 0], dark: 0, far: 1, heights: 2, board: [0, 0, 0, 1], rise: 0, boardInk: TABLE,
    };
    if (scene.board !== undefined) {
      const { at, half, heights, rise, ink = TABLE } = scene.board;
      Object.assign(values, { board: [...at, half], rise, boardInk: ink });
      gl.activeTexture(gl.TEXTURE2); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FINE, FINE, gl.RED, gl.FLOAT, heights);
    }
    const put = ({ array, count: n }, copies = 1) => { gl.bindVertexArray(array); gl.drawElementsInstanced(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0, copies); };
    gl.bindBuffer(gl.ARRAY_BUFFER, parts); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(solids), gl.DYNAMIC_DRAW);

    gl.bindFramebuffer(gl.FRAMEBUFFER, shadows); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
    cast.solid(values); put(solid, count);
    if (scene.board !== undefined) { cast.board(values); put(board); }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    show.solid(values); put(solid, count);
    if (scene.board !== undefined) { show.board(values); put(board); }
    show.floor({ ...values, isFloor: 1 }); put(floor);
    if (water !== undefined) { gl.enable(gl.BLEND); gl.depthMask(false); show.water(values); put(block); gl.depthMask(true); gl.disable(gl.BLEND); }
  };
}
