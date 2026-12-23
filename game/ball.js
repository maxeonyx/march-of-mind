// The ball as a thing with weight. It falls, bounces, rolls, and is pushed by whatever touches it. Nothing here knows what holding is.
import { BALL, ballGap } from "./hand.js";

const GRAVITY = 60, GRIP = 0.9; // GRIP is how much friction: a push sideways slips past this share of the push inwards.
const STEP = 0.001;
const SOFT = { stiff: 6000, damp: 90, cling: 3000 }, TABLE = { stiff: 9000, damp: 28, cling: 1500 };
const HOME = 9, SLOW = 5; // The table is felt and very slightly dished, so a loose ball slows and comes home.

export const isHome = ({ at, go }) => Math.hypot(...at.map((v, i) => v - BALL[i])) < 0.05 && Math.hypot(...go) < 0.15;
// A tap near it, or on it, sends it hopping away from your finger.
export function knock({ go }, [x, y], { r, u }) {
  const far = Math.hypot(x, y), hit = 11 * Math.max(0, 1 - far / 5);
  for (const i of [0, 2]) go[i] += hit * (r[i] * x + u[i] * y) / Math.max(far, 0.6);
  go[1] += hit;
}

export const newBall = () => ({ at: [...BALL], go: [0, 0, 0], spin: [0, 0, 0], clings: new Map() });

export function advance(ball, before, after, long) {
  const steps = Math.round(long / STEP), { at, go, spin, clings } = ball, push = [0, 0, 0], twist = [0, 0, 0];
  let hard = 0;

  // One touch: n points into the ball, `moves` is how fast the surface is going there.
  function touch(key, sink, n, moves, { stiff, damp, cling }) {
    if (sink <= 0) { clings.delete(key); return; }
    const c = clings.get(key) ?? clings.set(key, [0, 0, 0]).get(key);
    // How fast the ball's own surface goes past the other, in and along.
    const slip = [go[0] - spin[1] * n[2] + spin[2] * n[1] - moves[0], go[1] - spin[2] * n[0] + spin[0] * n[2] - moves[1], go[2] - spin[0] * n[1] + spin[1] * n[0] - moves[2]];
    const inward = slip[0] * n[0] + slip[1] * n[1] + slip[2] * n[2], press = Math.max(0, stiff * sink - damp * inward);
    const stray = c[0] * n[0] + c[1] * n[1] + c[2] * n[2], drag = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const along = slip[i] - inward * n[i];
      c[i] += along * STEP - stray * n[i];
      drag[i] = -cling * c[i] - damp * 0.2 * along;
    }
    const most = GRIP * press, size = Math.hypot(...drag), kept = size > most ? most / size : 1;
    if (kept < 1) for (let i = 0; i < 3; i++) c[i] *= kept;
    for (let i = 0; i < 3; i++) { drag[i] *= kept; push[i] += press * n[i] + drag[i]; }
    twist[0] -= n[1] * drag[2] - n[2] * drag[1]; twist[1] -= n[2] * drag[0] - n[0] * drag[2]; twist[2] -= n[0] * drag[1] - n[1] * drag[0];
  }

  // Only what could reach it in this time is worth asking about.
  const near = [], ahead = Math.hypot(...go) * long + 0.05;
  for (let k = 0; k < after.length; k++) {
    const p = before[k], q = after[k], moved = Math.max(Math.hypot(q.a[0] - p.a[0], q.a[1] - p.a[1], q.a[2] - p.a[2]), Math.hypot(q.b[0] - p.b[0], q.b[1] - p.b[1], q.b[2] - p.b[2]));
    if (ballGap(at, p.a, p.b, p.ra, p.rb) < ahead + moved) near.push(k); else clings.delete(k);
  }

  const a = [0, 0, 0], b = [0, 0, 0], n = [0, 0, 0], moves = [0, 0, 0];
  for (let step = 1; step <= steps; step++) {
    push[0] = 0; push[1] = -GRAVITY; push[2] = 0; twist.fill(0);
    for (const k of near) {
      const p = before[k], q = after[k], s = step / steps;
      for (let i = 0; i < 3; i++) { a[i] = p.a[i] + (q.a[i] - p.a[i]) * s; b[i] = p.b[i] + (q.b[i] - p.b[i]) * s; }
      const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
      const t = Math.min(1, Math.max(0, ((at[0] - a[0]) * x + (at[1] - a[1]) * y + (at[2] - a[2]) * z) / (x * x + y * y + z * z)));
      n[0] = at[0] - a[0] - x * t; n[1] = at[1] - a[1] - y * t; n[2] = at[2] - a[2] - z * t;
      const far = Math.hypot(...n);
      for (let i = 0; i < 3; i++) { n[i] /= far; moves[i] = ((q.a[i] - p.a[i]) * (1 - t) + (q.b[i] - p.b[i]) * t) / long; }
      touch(k, 1 + q.ra + (q.rb - q.ra) * t - far, n, moves, SOFT);
    }
    n[0] = 0; n[1] = 1; n[2] = 0; moves.fill(0);
    if (at[1] < 1) hard = Math.max(hard, -go[1]);
    touch("table", 1 - at[1], n, moves, TABLE);
    if (at[1] < 1.02) { push[0] -= HOME * at[0] + SLOW * go[0]; push[2] -= HOME * at[2] + SLOW * go[2]; }
    for (let i = 0; i < 3; i++) { go[i] += push[i] * STEP; at[i] += go[i] * STEP; spin[i] += twist[i] * 2.5 * STEP; }
  }
  return hard;
}
