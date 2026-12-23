// People to teach the hand, by machine: each sees what the page draws, and minds different things about it.
import { BALL, handParts, lerp } from "../game/hand.js";
import { LIGHT, camera, project } from "../game/camera.js";
import { newLearner } from "../game/learn.js";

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

// Teaches a new hand with so many taps, as that kind of judge would, and gives back what it learned.
export function teach(kind, seed, taps) {
  const rand = random(seed), learner = newLearner(rand);
  for (let t = 0; t < taps; t++) {
    const [a, b] = learner.pair().map((r) => r.move.hand).map(JUDGES[kind](rand, t));
    const side = (rand() < LAPSE ? rand() < 0.5 : rand() < 1 / (1 + Math.exp((b - a) / NOISE))) ? 0 : 1;
    for (const _ of learner.choose(side));
  }
  return learner;
}
