// The hand: how it is made, and how it reaches for a ball.
// x is right, y is up, z is towards your seat. The ball has radius 1 and rests on the table, y = 0.
export const BALL = [0, 1, 0];
export const lerp = (a, b, t) => a + (b - a) * t;

// ---- The hand. Every part is a round-ended cone, and what is drawn is what collides.

const D = Math.PI / 180;
// Each digit: where it leaves the palm, its bones, and its joints' angles open and shut.
// across = towards the fingers from the thumb, out = from the ball to the palm, along = towards your seat.
const finger = (along, size) => ({
  root: [0.95, 1.4, along], side: 1, splay: along * 0.1,
  bones: [0.95 * size, 0.7 * size, 0.55 * size], radii: [0.25, 0.23, 0.2, 0.17],
  open: [10 * D, 10 * D, 8 * D], shut: [110 * D, 55 * D, 50 * D],
});
const DIGITS = [
  { root: [-0.6, 1.62, 0.38], side: -1, splay: -0.12,
    bones: [1.1, 0.75, 0.55], radii: [0.34, 0.28, 0.25, 0.21],
    open: [10 * D, 12 * D, 8 * D], shut: [85 * D, 60 * D, 44 * D] },
  finger(0.69, 0.97), finger(0.23, 1.06), finger(-0.23, 1), finger(-0.69, 0.82),
];
const PALM = [0.69, 0.23, -0.23, -0.69].map((along) => ({ a: [-0.5, 2.12, along * 0.72], b: [0.95, 1.4, along], ra: 0.34, rb: 0.27 }));
const ARM = [
  { a: [-0.5, 2.15, 0], b: [-0.62, 3.1, 0], ra: 0.5, rb: 0.46 },
  { a: [-0.62, 3.1, 0], b: [-1.4, 14, 0], ra: 0.62, rb: 0.7 },
];
const FIRST_CURL = 0.2;

// Goes along a digit from the palm, a bone at a time. The two ends it hands over are its own, and change.
const A = [0, 0, 0], B = [0, 0, 0];
function walk({ root, bones, radii, open, shut, side, splay }, curls, visit) {
  B[0] = root[0]; B[1] = root[1]; B[2] = root[2];
  for (let i = 0, angle = 0; i < 3; i++) {
    angle += lerp(open[i], shut[i], curls[i]);
    A[0] = B[0]; A[1] = B[1]; A[2] = B[2];
    B[0] += side * Math.cos(angle) * bones[i]; B[1] -= Math.sin(angle) * bones[i]; B[2] += splay * bones[i];
    visit(i, A, B, radii[i], radii[i + 1]);
  }
}
function digitParts(digit, curls) {
  const parts = [];
  walk(digit, curls, (_, a, b, ra, rb) => parts.push({ a: [...a], b: [...b], ra, rb }));
  return parts;
}

// A hand is where the middle of its grasp is, how far the wrist leans, how far it has turned over to show you its palm, and how far each joint has curled.
const place = ({ at, lean, over }, [across, out, along]) => {
  const c = Math.cos(lean), s = Math.sin(lean), up = out * c - across * s, co = Math.cos(over), so = Math.sin(over);
  return [at[0] + across * c + out * s, at[1] + up * co + along * so, at[2] + along * co - up * so];
};
const placePart = (hand, p) => ({ a: place(hand, p.a), b: place(hand, p.b), ra: p.ra, rb: p.rb });
export const handParts = (hand) => ({
  digits: DIGITS.map((d, i) => digitParts(d, hand.curls[i]).map((p) => placePart(hand, p))),
  palm: PALM.map((p) => placePart(hand, p)), arm: ARM.map((p) => placePart(hand, p)),
});

// ---- Touching. Worked out from the hand's side, where the parts keep still and the ball and table move.

export function ballGap(ball, a, b, ra, rb) {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], p = ball[0] - a[0], q = ball[1] - a[1], r = ball[2] - a[2];
  const t = Math.min(1, Math.max(0, (p * x + q * y + r * z) / (x * x + y * y + z * z)));
  return Math.sqrt((p - x * t) ** 2 + (q - y * t) ** 2 + (r - z * t) ** 2) - ra - (rb - ra) * t - 1;
}
// What is round a hand: the gap from one part, or from a digit's bones past a joint, to the ball or the table.
function surroundings({ at, lean }) {
  const c = Math.cos(lean), s = Math.sin(lean), x = BALL[0] - at[0], y = BALL[1] - at[1];
  const ball = [x * c - y * s, x * s + y * c, BALL[2] - at[2]];
  const height = (across, out) => at[1] - across * s + out * c;
  const part = ({ a, b, ra, rb }) => Math.min(ballGap(ball, a, b, ra, rb), height(a[0], a[1]) - ra, height(b[0], b[1]) - rb);
  let joint = 0, least = 0;
  const nearer = (k, a, b, ra, rb) => { if (k >= joint) least = Math.min(least, ballGap(ball, a, b, ra, rb), height(b[0], b[1]) - rb); };
  const bones = (digit, curls, from) => { joint = from; least = Infinity; walk(digit, curls, nearer); return least; };
  return { part, bones };
}

// How far through a move something touches. Nothing moves faster than `speed`, so a step of gap / speed can't pass through anything, and the least step sinks in by a sixtieth of the ball at worst.
const TOUCH = 0.005;
function furthest(gapAt, speed) {
  for (let t = 0; ;) {
    const gap = gapAt(t);
    if (gap < TOUCH || t === 1) return t;
    t = Math.min(1, t + Math.max(gap, 0.02) / speed);
  }
}
// Reach: come in along the palm's own direction with the hand open, stop if it bumps, then curl as far as asked. A bone that touches stays there, and the joints past it go on curling.
const APPROACH = 3.2, OPEN = DIGITS.map(() => [FIRST_CURL, FIRST_CURL, FIRST_CURL]);
const OPEN_PARTS = [...PALM, ...DIGITS.flatMap((d, i) => digitParts(d, OPEN[i]))];
export function reach({ x, y, z, lean, curl }) {
  const back = (t) => ({ at: [x + Math.sin(lean) * APPROACH * (1 - t), y + Math.cos(lean) * APPROACH * (1 - t), z], lean, over: 0, curls: OPEN });
  const open = back(furthest((t) => { const { part } = surroundings(back(t)); return OPEN_PARTS.reduce((g, p) => Math.min(g, part(p)), Infinity); }, APPROACH));
  const { bones } = surroundings(open);
  const curls = DIGITS.map((d, i) => {
    const now = [...OPEN[i]], next = [0, 0, 0];
    for (let joint = 0; joint < 3;) {
      const swing = d.shut.reduce((sum, s, k) => sum + (s - d.open[k]) * (curl - now[k]), 0);
      const t = furthest((t) => {
        for (let k = 0; k < 3; k++) next[k] = k < joint ? now[k] : lerp(now[k], curl, t);
        return bones(d, next, joint);
      }, Math.abs(swing) * 2.3);
      for (let k = 0; k < 3; k++) now[k] = next[k];
      if (t === 1) break;
      while (joint < 3 && bones(d, now, joint) < TOUCH) joint++;
    }
    return now;
  });
  return { from: back(0), open, hand: { ...open, curls }, curl };
}
