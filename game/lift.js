// How a hand moves: reaching for the ball, lifting it on its own, and lifting it in a crowd. Every hand makes the same move, whatever is in it.
import { handParts, lerp } from "./hand.js";
import { advance, isHome, newBall } from "./ball.js";

export const ease = (t) => t * t * (3 - 2 * t);

// From above the ball (0) to arrived and open (1) to closed (2), only ever along the way it was tried.
export function along(move, s) {
  const { from, open, hand } = move;
  return { ...open, at: from.at.map((v, i) => lerp(v, open.at[i], Math.min(1, s))), curls: closing(move, Math.max(0, s - 1), hand) };
}
// Every joint curls at once, and each stops where something stopped it.
export const closing = ({ open, curl }, t, shut) => open.curls.map((digit, d) => digit.map((c, j) => Math.min(shut.curls[d][j], lerp(c, curl, t))));

// ---- Alone: up, right to the glass, over to show its palm, and open.

const GLASS = [0, 4.3, 7.2], OVER = 106 * Math.PI / 180;
const LIFT = { rise: 0.6, bring: 1.15, show: 0.35, open: 0.4, wait: 0.9 };
export const [UP, THERE, SHOWN, OPENED] = [LIFT.rise, LIFT.bring, LIFT.show, LIFT.open].map((sum => (v) => (sum += v))(0));
export const LIFT_LONG = OPENED + LIFT.wait;

// Told to close further than it could, a digit leans on what stopped it.
const LEAN_ON = 0.03;
export const squeeze = ({ hand, curl }) => ({ ...hand, curls: hand.curls.map((digit) => digit.map((c) => Math.min(curl, c + LEAN_ON))) });

export function lifting(move, t) {
  const { open } = move, held = squeeze(move), up = ease(Math.min(1, t / UP)), bring = ease(Math.min(1, Math.max(0, (t - UP * 0.75) / (THERE - UP * 0.75)))), let_go = ease(Math.min(1, Math.max(0, (t - SHOWN) / LIFT.open)));
  const high = held.at[1] + 2.2 * up;
  return {
    at: [lerp(held.at[0], GLASS[0], bring), lerp(high, GLASS[1], bring), lerp(held.at[2], GLASS[2], bring)],
    lean: lerp(held.lean, 0, bring), over: OVER * bring,
    curls: held.curls.map((digit, d) => digit.map((c, j) => lerp(c, open.curls[d][j], let_go))),
  };
}

// Then away, over the top of everything.
export const LEAVE = 0.8;
export function leaving(move, t) {
  const last = lifting(move, LIFT_LONG), go = ease(Math.min(1, t / LEAVE));
  return { ...last, at: [last.at[0], last.at[1] + 11 * go, last.at[2] - 5 * go], over: last.over * (1 - go) };
}

export const BEAT = 0.004;
export const solid = (hand) => { const { digits, palm, arm } = handParts(hand); return [...digits.flat(), ...palm, ...arm]; };
// Moves the ball along with a hand from pose(t), for so many beats, and says how hard the table was hit.
export function carry(ball, partsAt, t, beats, beat = BEAT) {
  let before = partsAt(t), hard = 0;
  for (let i = 1; i <= beats; i++) { const after = partsAt(t + i * beat); hard = Math.max(hard, advance(ball, before, after, beat)); before = after; }
  return hard;
}

// ---- In a crowd a hand only squeezes and goes straight up.
export const SQUEEZE = 0.16, RAISE_LONG = SQUEEZE + 1.3;
export function raising(move, t) {
  const held = squeeze(move), tight = Math.min(1, t / 0.1);
  return { ...held, at: [held.at[0], held.at[1] + 5 * ease(Math.min(1, Math.max(0, (t - SQUEEZE) / (RAISE_LONG - SQUEEZE)))), held.at[2]], curls: held.curls.map((d, i) => d.map((c, j) => lerp(move.hand.curls[i][j], c, tight))) };
}
// What will happen to its ball, found by trying it: { long, up, leaves, at(t) }. Yields often, so a page can draw in between.
export function* rehearse(move) {
  const LONG = 0.008, EVERY = 2, raised = ([x, y, z], by) => [x, y + by, z], shut = raising(move, SQUEEZE), parts = solid(shut);
  // Once it has squeezed, it only goes up, all in one piece.
  const partsAt = (t) => { const pose = raising(move, t), by = pose.at[1] - shut.at[1]; return t < SQUEEZE ? solid(pose) : parts.map(({ a, b, ra, rb }) => ({ a: raised(a, by), b: raised(b, by), ra, rb })); };
  const ball = newBall(), path = [...ball.at], up = () => ball.at[1] > 3;
  let t = 0, leaves = Infinity;
  for (; t < RAISE_LONG || (!up() && !isHome(ball) && t < 5); t += EVERY * LONG) {
    carry(ball, partsAt, t, EVERY, LONG);
    path.push(...ball.at);
    if (leaves === Infinity && ball.at[1] > 1.6) leaves = t;
    yield;
  }
  const last = path.length / 3 - 1;
  return { long: t, up: up(), leaves, at(when) { const k = 3 * Math.min(last, Math.floor(when / (EVERY * LONG))); return [path[k], path[k + 1], path[k + 2]]; } };
}
export function liftsBall(move) { const work = rehearse(move); for (;;) { const { done, value } = work.next(); if (done) return value.up; } }
