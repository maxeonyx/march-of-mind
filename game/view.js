// Draws a scene: round-ended cones, a board, and a block of water, on a table, with the light where the shadows say it is.
// There is one WebGL canvas, out of sight, and each picture is copied from it to where it is shown, so two keys cost a phone no more than one.
import { DISTANCE, LIGHT, camera, span } from "./camera.js";

export const FLOATS = 15; // Numbers to a solid.
const SHADOW = 1280;
export const FINE = 41; // Points along each side of the board.
const ROOM = [0.91, 0.886, 0.851], TABLE = [0.66, 0.63, 0.58, 0], PAPER = [0.76, 0.745, 0.71, 0];
const light = (() => {
  const n = Math.hypot(...LIGHT), f = LIGHT.map((v) => -v / n), m = Math.hypot(f[1], f[0]), r = [-f[1] / m, f[0] / m, 0];
  return { f, r, u: [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]] };
})();

// ---- Things, as numbers: { solids, coarse, ball, floorAt, seat, sun, fade, board, water, cold }. All but the solids can be left out. Coarse ones are solids too far off to need smooth edges.

// A solid can have a dark band at either end, each so far along from its end's middle, and can dissolve by so much on the way from a to b.
const NONE = -9, WHOLE = [NONE, NONE, 0];
export const JOINT = [0.12, 0.125, 0.14, 0.6];
export const add = (solids, a, ra, b, rb, ink, [from = NONE, to = NONE, gone = 0] = WHOLE) => solids.push(...a, ra, ...b, rb, ...ink, from, to, gone);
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
  layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 ink; layout(location=4) in vec3 marks;
  out vec2 along; flat out vec3 bands;
  void place(out vec3 p, out vec3 n, out vec4 c) {
    vec3 d = b.xyz - a.xyz; float len = length(d);
    vec3 y = len > 1e-4 ? d / len : vec3(0, 1, 0);
    vec3 x = normalize(abs(y.x) < .8 ? cross(y, vec3(1, 0, 0)) : cross(y, vec3(0, 0, 1))), z = cross(x, y);
    n = x * point.x + y * point.y + z * point.z;
    p = mix(a.xyz, b.xyz, point.w) + n * mix(a.w, b.w, point.w);
    c = ink; along = vec2(len * point.w + point.y * mix(a.w, b.w, point.w), len); bands = marks;
  }`;
const PLAIN = `
  layout(location=0) in vec3 at; layout(location=1) in vec3 faces; uniform vec4 plainInk;
  out vec2 along; flat out vec3 bands;
  void place(out vec3 p, out vec3 n, out vec4 c) { p = at; n = faces; c = plainInk; along = vec2(0); bands = vec3(${WHOLE}); }`;
const LOOK = `
  uniform vec3 eye, camR, camU, camF; uniform vec2 span; out vec3 p, n, s; out vec4 colour;
  void main() { place(p, n, colour); vec3 d = p - eye; float z = dot(d, camF); s = sun(p + n * .05); gl_Position = vec4(dot(d, camR) * ${DISTANCE.toFixed(1)} / span.x, dot(d, camU) * ${DISTANCE.toFixed(1)} / span.y, (z * 404. - 3200.) / 396., z); }`;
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
  uniform sampler2DShadow dark; uniform sampler2D far; uniform vec4 ball; uniform vec2 fade; uniform float isFloor, cold;
  in vec3 p, n, s; in vec4 colour; in vec2 along; flat in vec3 bands; out vec4 paint;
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
    float grain = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)))), turn = 6.283 * grain, fine = fwidth(along.x);
    if (bands.z * smoothstep(0., 1., along.x / along.y) > grain) discard;
    bool sheet = colour.a == 0.; // The table or the board.
    vec4 ink = mix(colour, vec4(${JOINT}), max(1. - smoothstep(-fine, fine, along.x - bands.x), smoothstep(-fine, fine, along.x - along.y + bands.y)));
    vec3 N = normalize(n), L = -sunF, V = normalize(eye - p);
    // Right where the ball stands, the shadow map is too coarse to see that no light gets under it.
    float contact = sheet ? smoothstep(.1, .4, (length(p.xz - ball.xz) + max(ball.y - ball.w, 0.) * 4.) / ball.w) : 1.;
    float sunlit = contact * lit(s, turn) * smoothstep(0., .25, dot(N, L)) * max(dot(N, L), 0.);
    vec3 sky = mix(vec3(.30, .28, .29), vec3(.62, .65, .70), N.y * .5 + .5);
    vec3 toBall = (ball.xyz - p) / ball.w; float d = length(toBall);
    float shut = sheet || d > 1.02 ? clamp(dot(N, toBall / d), 0., 1.) / (d * d) : 0.;
    if (isFloor < .5) sky *= mix(.75, 1., smoothstep(0., 1.6, p.y + 20. * water.z));
    vec3 light = sky * (1. - .85 * shut) + vec3(.62, .58, .52) * sunlit;
    float shine = pow(max(dot(N, normalize(L + V)), 0.), 40.) * ink.a * sunlit;
    float rim = pow(1. - max(dot(N, V), 0.), 3.) * .12 * ink.a;
    vec3 c = ink.rgb * light + shine * .35 + rim;
    if (water.z > 0.) {
      c = mix(c, vec3(.105, .20, .235), (1. - exp(-1. * under(p))) * water.z);
      // Where the board comes through the surface, a bright line.
      if (isFloor < .5 && sheet) c = mix(c, vec3(1.05, 1.08, 1.06), water.z * .85 * (1. - smoothstep(.7, 1.9, abs(p.y) / (fwidth(p.y) + 1e-5))) * smoothstep(0., .004, fwidth(p.y)));
    }
    c = mix(c, vec3(dot(c, vec3(.3, .6, .1))) * vec3(.80, .90, 1.02), cold);
    paint = vec4(pow(c, vec3(1. / 2.2)), 1);
    // Far off from your seat, everything fades into the room.
    paint.rgb = mix(paint.rgb, vec3(${ROOM}), smoothstep(fade.x, fade.y, length(p.xz - eye.xz)));
  }`;

const SURFACE = `${HEAD} ${WATER}
  layout(location=0) in vec3 at; layout(location=1) in vec3 faces; // A cube, from -1 to 1.
  uniform vec3 camR, camU, camF; uniform vec2 span; out vec3 p, n;
  void main() { p = vec3(at.x * water.x, (at.y * .5 - .5) * water.y, at.z * water.x); n = faces; vec3 d = p - eye; float z = dot(d, camF);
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
    float edge = n.y > .5 ? smoothstep(water.x - .05, water.x, max(abs(p.x), abs(p.z))) : 0.;
    paint = vec4(vec3(.93, .96, .97), water.z * clamp(.05 + mirror * .75 + glint * .5 + edge * .3, 0., .9));
  }`;

// ---- Shapes.

// Two half balls, pulled apart along the part's length.
function capsule(around, up) {
  const points = [], index = [];
  for (const end of [0, 1]) for (let i = 0; i <= up; i++) for (let j = 0; j <= around; j++) {
    const lat = (end === 0 ? i / up - 1 : i / up) * Math.PI / 2, lon = 2 * Math.PI * j / around;
    points.push(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon), end);
  }
  const row = around + 1;
  for (let i = 0; i < 2 * up + 1; i++) for (let j = 0; j < around; j++) { const k = i * row + j; index.push(k, k + row, k + 1, k + 1, k + row, k + row + 1); }
  return { points: new Float32Array(points), index };
}

// The rest are made of points that say where they are and which way they face, four to a flat piece.
const quad = (index, k) => index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
function cube() {
  const points = [], index = [];
  for (const [n, u, v] of [[[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [1, 0, 0], [0, 1, 0]]]) {
    quad(index, points.length / 6);
    for (const [s, t] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) points.push(...n.map((c, i) => c + u[i] * s + v[i] * t), ...n);
  }
  return { points: new Float32Array(points), index };
}
const ground = (y) => new Float32Array([[-1, -1], [-1, 1], [1, -1], [1, 1]].flatMap(([x, z]) => [x * 300, y, z * 300, 0, 1, 0]));

// The board is a thin sheet: its top, its bottom, and a rim round the edge.
const THICK = 0.035, LAST = FINE - 1, TOP = FINE * FINE;
const RIM = [[(t) => [t, 0], [0, 0, -1]], [(t) => [t, LAST], [0, 0, 1]], [(t) => [0, t], [-1, 0, 0]], [(t) => [LAST, t], [1, 0, 0]]];
const sheet = { points: new Float32Array(6 * (2 * TOP + 8 * FINE)), index: [] };
const folds = new Uint16Array(12 * LAST * LAST); sheet.index.push(...folds);
for (let side = 0; side < 4; side++) for (let i = 0; i < LAST; i++) quad(sheet.index, 2 * TOP + 2 * (side * FINE + i));
function lay({ at, half, heights, rise }) {
  const { points } = sheet, step = 2 * half / LAST, high = (i, j) => heights[Math.min(LAST, Math.max(0, j)) * FINE + Math.min(LAST, Math.max(0, i))] * rise;
  let to = 0;
  function point(i, j, side, faces) {
    let x = high(i - 1, j) - high(i + 1, j), y = 2 * step, z = high(i, j - 1) - high(i, j + 1);
    const n = side / Math.sqrt(x * x + y * y + z * z); x *= n; y *= n; z *= n;
    points[to++] = at[0] + i * step - half + x * THICK; points[to++] = at[1] + high(i, j) + y * THICK; points[to++] = at[2] + j * step - half + z * THICK;
    points[to++] = faces?.[0] ?? x; points[to++] = faces?.[1] ?? y; points[to++] = faces?.[2] ?? z;
  }
  for (const side of [1, -1]) for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) point(i, j, side);
  for (const [where, faces] of RIM) for (let i = 0; i < FINE; i++) for (const side of [1, -1]) point(...where(i), side, faces);
  // Each square folds along whichever diagonal is nearer to level, so a ridge stays a ridge whichever way it runs.
  let cell = 0;
  for (const from of [0, TOP]) for (let j = 0; j < LAST; j++) for (let i = 0; i < LAST; i++) {
    const h = j * FINE + i, k = from + h, [a, b, c, d] = [k, k + 1, k + FINE, k + FINE + 1];
    folds.set(Math.abs(heights[h] - heights[h + FINE + 1]) < Math.abs(heights[h + 1] - heights[h + FINE]) ? [a, b, d, d, c, a] : [a, b, c, c, b, d], cell);
    cell += 6;
  }
  return points;
}

// ---- Drawing. A browser can take the graphics card away from a page, and give it back; until it does, whatever was last drawn stays.

export function newView(cameBack) {
  const room = document.createElement("canvas"), gl = room.getContext("webgl2", { antialias: true, alpha: false });
  if (gl === null) return undefined;
  let paint = ready(gl);
  const view = {
    lost: false,
    draw(canvas, scene, turn, tip) {
      const { width, height } = canvas;
      if (view.lost || width * height === 0) return;
      if (room.width < width || room.height < height) { room.width = Math.max(room.width, width); room.height = Math.max(room.height, height); }
      paint(scene, camera(turn, tip, scene.seat ?? 1), width, height);
      canvas.getContext("2d", { alpha: false }).drawImage(room, 0, room.height - height, width, height, 0, 0, width, height);
    },
  };
  room.width = room.height = 1;
  room.addEventListener("webglcontextlost", (e) => { e.preventDefault(); view.lost = true; });
  room.addEventListener("webglcontextrestored", () => { paint = ready(gl); view.lost = false; cameBack(); });
  return view;
}

function ready(gl) {
  function build(vertex, fragment) {
    const program = gl.createProgram(), check = (fine, why) => { if (!fine && !gl.isContextLost()) throw new Error(why); };
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text); gl.compileShader(shader);
      check(gl.getShaderParameter(shader, gl.COMPILE_STATUS), gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    check(gl.getProgramParameter(program, gl.LINK_STATUS), gl.getProgramInfoLog(program));
    const places = new Map();
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name, type } = gl.getActiveUniform(program, i); places.set(name, [gl.getUniformLocation(program, name), type]); }
    const send = { [gl.FLOAT]: "uniform1f", [gl.FLOAT_VEC2]: "uniform2fv", [gl.FLOAT_VEC3]: "uniform3fv", [gl.FLOAT_VEC4]: "uniform4fv", [gl.SAMPLER_2D]: "uniform1i", [gl.SAMPLER_2D_SHADOW]: "uniform1i" };
    return (values) => { gl.useProgram(program); for (const [name, [at, type]] of places) gl[send[type]](at, values[name]); };
  }
  const NOTHING = `#version 300 es
    precision highp float; void main() {}`;
  const cast = { solid: build(HEAD + SOLID + CAST, NOTHING), plain: build(HEAD + PLAIN + CAST, NOTHING) };
  const show = { solid: build(HEAD + SOLID + LOOK, SHADE), plain: build(HEAD + PLAIN + LOOK, SHADE), water: build(SURFACE, GLASS) };

  const buffer = (target, data, use) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, use); return b; };
  const attribute = (i, size, stride, from) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, from * 4); };
  function shape(points, index, use = gl.STATIC_DRAW) {
    const array = gl.createVertexArray(); gl.bindVertexArray(array);
    buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    return { array, buffer: buffer(gl.ARRAY_BUFFER, points, use), count: index.length };
  }
  function plain({ points, index }, use) {
    const made = shape(points, index, use);
    attribute(0, 3, 6, 0); attribute(1, 3, 6, 3);
    return made;
  }
  function many({ points, index }) {
    const made = shape(points, index);
    attribute(0, 4, 4, 0);
    const parts = buffer(gl.ARRAY_BUFFER, 48, gl.DYNAMIC_DRAW);
    for (const [i, size] of [4, 4, 4, 3].entries()) { attribute(1 + i, size, FLOATS, 4 * i); gl.vertexAttribDivisor(1 + i, 1); }
    return { ...made, parts };
  }
  const solid = many(capsule(28, 9)), coarse = many(capsule(10, 3)), board = plain(sheet, gl.DYNAMIC_DRAW), block = plain(cube()), floor = plain({ points: ground(0), index: [0, 1, 2, 2, 1, 3] }, gl.DYNAMIC_DRAW);

  const depth = gl.createTexture();
  for (const unit of [0, 1]) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, depth); }
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
  const shadows = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shadows);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  [gl.LINEAR, gl.NEAREST].forEach((filter, unit) => {
    const s = gl.createSampler(); gl.bindSampler(unit, s);
    for (const which of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.samplerParameteri(s, which, filter);
    for (const which of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(s, which, gl.CLAMP_TO_EDGE);
    if (unit === 0) gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  });
  gl.enable(gl.DEPTH_TEST); gl.clearColor(...ROOM, 1); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  return function paint(scene, cam, width, height) {
    const { ball = [0, 99, 0, 1], floorAt = 0, sun = HAND_AND_BALL, fade = [12, 45], cold = 0, water, time = 0 } = scene;
    const seated = Math.hypot(cam.eye[0], cam.eye[2]); // How far past the middle you can see.
    const values = {
      eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, span: span(width, height), sunR: light.r, sunU: light.u, sunF: light.f, sunAt: sun.at, sunReach: sun.reach,
      ball, fade: fade.map((v) => v + seated), cold, time, isFloor: 0, water: water ?? [0, 0, 0, 0], dark: 0, far: 1, plainInk: scene.board?.ink ?? PAPER,
    };
    const put = ({ array, count }, copies = 1) => { gl.bindVertexArray(array); gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0, copies); };
    const refill = (b, data) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); };
    const crowds = [[solid, scene.solids], [coarse, scene.coarse ?? []]].filter(([, list]) => list.length > 0);
    for (const [kind, list] of crowds) refill(kind.parts, new Float32Array(list));
    if (scene.board !== undefined) { refill(board.buffer, lay(scene.board)); gl.bindVertexArray(board.array); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, folds); }
    refill(floor.buffer, ground(floorAt));
    function putAll(way) {
      way.solid(values); for (const [kind, list] of crowds) put(kind, list.length / FLOATS);
      if (scene.board !== undefined) { way.plain(values); put(board); }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, shadows); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
    putAll(cast);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    putAll(show);
    show.plain({ ...values, isFloor: 1, plainInk: TABLE }); put(floor);
    if (water !== undefined) { gl.enable(gl.BLEND); gl.depthMask(false); show.water(values); put(block); gl.depthMask(true); gl.disable(gl.BLEND); }
  };
}
