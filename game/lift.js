// The lift: up, right to the glass, over to show its palm, and open. Every hand makes the same move, whatever is in it.
import { handParts, lerp } from "./hand.js";
import { advance, newBall } from "./ball.js";

export const ease = (t) => t * t * (3 - 2 * t);
const GLASS = [0, 5.1, 8.2], OVER = 106 * Math.PI / 180;
export const LIFT = { rise: 0.6, bring: 1.15, show: 0.35, open: 0.4, wait: 0.9 };
const [UP, THERE, SHOWN, OPENED] = [LIFT.rise, LIFT.bring, LIFT.show, LIFT.open].map((sum => (v) => (sum += v))(0));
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
const solid = (hand) => { const { digits, palm, arm } = handParts(hand); return [...digits.flat(), ...palm, ...arm]; };
// Moves the ball along with a hand from pose(t), for so many beats, and says how hard the table was hit.
export function carry(ball, pose, t, beats) {
  let before = solid(pose(t)), hard = 0;
  for (let i = 1; i <= beats; i++) { const after = solid(pose(t + i * BEAT)); hard = Math.max(hard, advance(ball, before, after, BEAT)); before = after; }
  return hard;
}

// Whether the ball comes up, found by trying it.
export function liftsBall(move) {
  const ball = newBall(), held = squeeze(move), closing = (t) => ({ ...held, curls: held.curls.map((d, i) => d.map((c, j) => lerp(move.hand.curls[i][j], c, Math.min(1, t * 10)))) });
  carry(ball, closing, 0, 0.16 / BEAT);
  carry(ball, (t) => lifting(move, t), 0, Math.round(SHOWN / BEAT));
  return ball.at[1] > 3;
}
