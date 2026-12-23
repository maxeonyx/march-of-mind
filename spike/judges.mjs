// Plays hand.html's own learner by machine, with judges who see what the page draws.
import { readFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
const html = readFileSync(new URL("hand.html", import.meta.url), "utf8");
// NAME=value in the environment's SET tries the page with one of its constants changed.
let source = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
for (const [name, value] of (process.env.SET ?? "").split(";").filter((x) => x !== "").map((x) => x.split("="))) {
  const now = source.replace(new RegExp(`\\b${name} = [^,;]+(?=[,;])`), `${name} = ${value}`);
  if (now === source) throw new Error(`nothing in the page to set: ${name}`);
  source = now;
}
export const Core = new Function(source + "return Core")();
const { BALL, LIGHT, camera, project, handParts, holds, lerp } = Core;

export function random(seed) {
  let a = seed * 2654435761 >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// What a picture shows of the hand against the ball, in the ball's own radii as drawn.
export function look(hand, turn) {
  const cam = camera(turn), ball = project(cam, BALL), R = ball.scale;
  const parts = handParts(hand);
  const flat = (list) => list.map((p) => {
    const a = project(cam, p.a), b = project(cam, p.b);
    return { a: [(a.x - ball.x) / R, (a.y - ball.y) / R], b: [(b.x - ball.x) / R, (b.y - ball.y) / R], ra: p.ra * a.scale / R, rb: p.rb * b.scale / R, da: a.depth, db: b.depth };
  });
  const [thumb, ...fingers] = parts.digits.map(flat), palm = flat(parts.palm), all = [...thumb, ...fingers.flat(), ...palm];
  const hit = (p, [x, y]) => {
    const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1];
    const t = Math.min(1, Math.max(0, ((x - p.a[0]) * dx + (y - p.a[1]) * dy) / (dx * dx + dy * dy + 1e-9)));
    return { edge: Math.hypot(x - p.a[0] - dx * t, y - p.a[1] - dy * t) - lerp(p.ra, p.rb, t), depth: lerp(p.da, p.db, t) - lerp(p.ra, p.rb, t) * 0.6 };
  };
  // The gap you'd see between the ball's outline and each side of the grip.
  const seen = (list) => Math.max(0, Math.min(...list.map((p) => hit(p, [0, 0]).edge)) - 1);
  // How well the hand goes round the ball's outline: how near it is on the side where it does worst.
  const K = 36, round = Array.from({ length: K }, (_, i) => 2 * Math.PI * i / K);
  const near = round.map((t) => { const q = [1.05 * Math.cos(t), 1.05 * Math.sin(t)]; return Math.exp(-Math.max(0, Math.min(...all.map((p) => hit(p, q).edge))) / 0.4); });
  const wrap = Math.min(...round.map((d) => Math.max(...round.map((t, i) => near[i] * Math.cos(t - d)))));
  // How much of the ball's face the hand hides.
  let hidden = 0, count = 0;
  for (let x = -0.8; x <= 0.81; x += 0.2) for (let y = -0.8; y <= 0.81; y += 0.2) {
    if (x * x + y * y > 0.7) continue;
    count++;
    if (all.some((p) => { const h = hit(p, [x, y]); return h.edge < 0 && h.depth < ball.depth - Math.sqrt(1 - x * x - y * y); })) hidden++;
  }
  // Where the ball's shadow lies from the middle of the grip's.
  const fall = (p) => project(cam, [p[0] - LIGHT[0] * p[1] / LIGHT[1], 0, p[2] - LIGHT[2] * p[1] / LIGHT[1]]);
  const [thumbTip, ...tips] = parts.digits.map((bones) => fall(bones[2].b)), own = fall(BALL);
  const off = (k) => (thumbTip[k] + tips.reduce((sum, p) => sum + p[k], 0) / tips.length) / 2 - own[k];
  return {
    thumb: seen(thumb), fingers: seen(fingers.flat()), wrap, hidden: hidden / count,
    shadow: Math.hypot(off("x"), off("y")) / R,
  };
}
export const picture = (l) => -(l.thumb + l.fingers) - 1.5 * l.hidden + 2 * l.wrap;
export const looksRight = (l) => l.thumb < 0.2 && l.fingers < 0.2 && l.wrap > 0.4 && l.hidden < 0.42;

const FRONT = 0, SIDE = Math.PI / 2 * 0.85;
export const JUDGES = {
  front: (rand) => (h) => picture(look(h, FRONT)),
  shadow: (rand) => (h) => { const l = look(h, FRONT); return picture(l) - 2 * l.shadow; },
  side: (rand) => { const turn = rand() < 0.4; return (h) => picture(look(h, FRONT)) + (turn ? picture(look(h, SIDE)) : 0); },
  random: (rand) => () => 0,
};
const NOISE = 0.15, LAPSE = 0.05;

export function play(kind, seed, taps) {
  const rand = random(seed), learner = Core.newLearner(rand), log = [];
  const judged = ({ move: { hand } }) => { const l = look(hand, FRONT); return { hand, right: looksRight(l), held: holds(hand) }; };
  for (let t = 0; ; t++) {
    log.push({ shown: learner.pair().map(judged), skill: [learner.hand(), learner.hand()].map(judged) });
    if (t === taps) return log;
    const [a, b] = learner.pair().map((r) => r.move.hand).map(JUDGES[kind](rand));
    const side = (rand() < LAPSE ? rand() < 0.5 : rand() < 1 / (1 + Math.exp((b - a) / NOISE))) ? 0 : 1;
    for (const _ of learner.choose(side));
  }
}

if (process.argv[1].endsWith("judges.mjs") && isMainThread) {
  const games = Number(process.argv[2] ?? 100), taps = Number(process.argv[3] ?? 25), kinds = process.argv[4]?.split(",") ?? Object.keys(JUDGES), WORKERS = Number(process.env.WORKERS ?? 2);
  const pc = (x) => `${Math.round(100 * x)}%`.padStart(4), start = Date.now(), logs = Object.fromEntries(kinds.map((k) => [k, []]));
  await Promise.all(Array.from({ length: WORKERS }, (_, w) => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { kinds, taps, seeds: Array.from({ length: games }, (_, i) => i + 1).filter((i) => i % WORKERS === w) } });
    worker.on("message", ({ kind, log }) => logs[kind].push(log)); worker.on("error", fail); worker.on("exit", done);
  })));
  // Each tap is one pair shown to the judge; "ends" is what the hand then does left to itself.
  const steps = [0, 5, 10, 15, 20, 25, 30, 40, 60].filter((t) => t <= taps);
  console.log("judge    looks right from the front, of the hands shown at tap " + steps.map((t) => String(t).padStart(4)).join(" ") + " | right from tap | ends: holds, looks right and holds, looks right and doesn't");
  for (const kind of kinds) {
    const share = (t, which, f) => logs[kind].reduce((sum, log) => sum + log[t][which].filter(f).length / 2, 0) / games;
    // From the first tap after which four in five of the hands shown look right.
    const from = logs[kind].map((log) => {
      let first = Infinity;
      for (let t = log.length - 1, seen = 0, right = 0; t >= 0; t--) { seen += 2; right += log[t].shown.filter((h) => h.right).length; if (right / seen >= 0.8) first = t; }
      return first;
    }).sort((a, b) => a - b);
    console.log(kind.padEnd(66), steps.map((t) => pc(share(t, "shown", (h) => h.right))).join(" "), "|", [0.25, 0.5, 0.75].map((q) => String(from[Math.floor(games * q)]).replace("Infinity", "never")).join(" "),
      "|", [(h) => h.held, (h) => h.right && h.held, (h) => h.right && !h.held].map((f) => pc(share(taps, "skill", f))).join(" "));
  }
  console.log(`${games} games of ${taps} taps, ${Math.round((Date.now() - start) / 1000)} s`);
} else if (!isMainThread && workerData?.kinds !== undefined) {
  for (const kind of workerData.kinds) for (const seed of workerData.seeds) parentPort.postMessage({ kind, log: play(kind, seed, workerData.taps) });
}
