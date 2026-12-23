// How a hand moves: reaching for the ball, closing, and lifting it straight up. Every hand makes the same move, whatever is in it.
import { BALL, handParts, lerp } from "./hand.js";
import { advance, isHome, newBall } from "./ball.js";

export const ease = (t) => t * t * (3 - 2 * t);

// From above the ball (0) to arrived and open (1) to closed (2), only ever along the way it was tried.
export function along(move, s) {
  const { from, open, hand } = move;
  return { ...open, at: from.at.map((v, i) => lerp(v, open.at[i], Math.min(1, s))), curls: closing(move, Math.max(0, s - 1), hand) };
}
// Every joint curls at once, and each stops where something stopped it.
const closing = ({ open, curl }, t, shut) => open.curls.map((digit, d) => digit.map((c, j) => Math.min(shut.curls[d][j], lerp(c, curl, t))));

// Told to close further than it could, a digit leans on what stopped it.
const LEAN_ON = 0.03, SQUEEZE = 0.16, HIGH = 4;
export const RAISE_LONG = SQUEEZE + 1.3;
function raising({ hand, curl }, t) {
  const tight = LEAN_ON * Math.min(1, t / 0.1), up = HIGH * ease(Math.min(1, Math.max(0, (t - SQUEEZE) / (RAISE_LONG - SQUEEZE))));
  return { ...hand, at: [hand.at[0], hand.at[1] + up, hand.at[2]], curls: hand.curls.map((digit) => digit.map((c) => Math.min(curl, c + tight))) };
}

// What will happen to its ball, found by trying it: { long, up, leaves, at(t) }. Yields often, so a page can draw in between.
const BEAT = 0.008, EVERY = 2;
function* rehearse(move) {
  const solid = (hand) => { const { digits, palm, arm } = handParts(hand); return [...digits.flat(), ...palm, ...arm]; }, raised = ([x, y, z], by) => [x, y + by, z];
  // Once it has squeezed, it only goes up, all in one piece.
  const shut = raising(move, SQUEEZE), parts = solid(shut);
  const partsAt = (t) => { const pose = raising(move, t), by = pose.at[1] - shut.at[1]; return t < SQUEEZE ? solid(pose) : parts.map(({ a, b, ra, rb }) => ({ a: raised(a, by), b: raised(b, by), ra, rb })); };
  const ball = newBall(), path = [...ball.at], up = () => ball.at[1] > 0.6 * HIGH;
  let beat = 0, before = partsAt(0), leaves = Infinity;
  for (const now = () => beat * BEAT; now() < RAISE_LONG || (!up() && !isHome(ball) && now() < 5);) {
    for (let i = 0; i < EVERY; i++) { const after = partsAt(++beat * BEAT); advance(ball, before, after, BEAT); before = after; }
    path.push(...ball.at);
    if (leaves === Infinity && ball.at[1] > 1.6) leaves = now();
    yield;
  }
  const last = path.length / 3 - 1;
  return { long: beat * BEAT, up: up(), leaves, at(when) { const k = 3 * Math.min(last, Math.floor(when / (EVERY * BEAT))); return [path[k], path[k + 1], path[k + 2]]; } };
}
export function liftsBall(move) { const work = rehearse(move); for (;;) { const { done, value } = work.next(); if (done) return value.up; } }

// A hand with a ball of its own, and how far through the lift each of them is. The ball goes up and down with a hand that has it, and otherwise goes its own way.
export const newLifter = (move) => ({ move, t: 0, ball: 0, path: undefined });
export function* prepare(lifter, paths) {
  if (!paths.has(lifter.move)) paths.set(lifter.move, yield* rehearse(lifter.move));
  lifter.path = paths.get(lifter.move);
}
const follow = (lifter, dt) => { if (lifter.path.up) lifter.ball = lifter.t; else lifter.ball += dt; };
export function raise(lifter, dt) { lifter.t = Math.min(lifter.path.long, lifter.t + dt); follow(lifter, dt); }
export function lower(lifter, dt) { lifter.t = Math.max(0, Math.min(lifter.t, RAISE_LONG) - dt); follow(lifter, dt); }
export const poseOf = ({ move, t }, grip) => (t > 0 ? raising(move, t) : along(move, 1 + ease(grip)));
export const ballOf = ({ path, ball }) => (path === undefined ? BALL : path.at(ball));
