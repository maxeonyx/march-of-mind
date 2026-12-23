// Seeing. The view has three seats: over the board, looking down on it from above (0), at the table, looking a little down on a ball (1), and drawn back from a table full of them (2).
const D = Math.PI / 180, lerp = (a, b, t) => a + (b - a) * t;
export const DISTANCE = 22, HALF = 3.75; // How far away your seat is, and how much of the scene the narrower side of a card shows each way.
export const LIGHT = [0.12, 1, -0.1];

// At the table it turns about a point on the line from your seat to the ball, in the middle of the arm's reach, and draws back as it goes, so a hand anywhere in reach stays in the picture.
const PITCH = 16 * D, NEARER = 2, DRAW_BACK = 7, PIVOT = [0, 1.5 + NEARER * Math.sin(PITCH), NEARER * Math.cos(PITCH)];
// Over the board, any turn also brings you down towards its edge, as you'd lean over to look at it from the side.
const ABOVE = 81 * D, EDGE = 13 * D, LEAN = 1.1;

const FIELD = { pitch: 33 * D, away: 60, pivot: [0, 2, 2] };

export function camera(turn, tip = 0, seat = 1) {
  const near = Math.min(1, seat), back = Math.max(0, seat - 1);
  const leant = Math.min(1, Math.hypot(turn, 1.2 * tip) / LEAN);
  const pitch = lerp(lerp(lerp(ABOVE, EDGE, leant * (2 - leant)), PITCH + tip, near), FIELD.pitch + 0.7 * tip, back);
  const f = [-Math.sin(turn) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(turn) * Math.cos(pitch)], r = [Math.cos(turn), 0, -Math.sin(turn)];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const away = lerp(DISTANCE + near * (DRAW_BACK * Math.sin(turn) ** 2 - NEARER), FIELD.away, back);
  return { eye: PIVOT.map((v, i) => lerp(near * v, FIELD.pivot[i], back) - f[i] * away), f, r, u };
}
export function project({ eye, f, r, u }, p) {
  const d = p.map((v, i) => v - eye[i]), dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2], depth = dot(f);
  return { x: dot(r) * DISTANCE / depth, y: dot(u) * DISTANCE / depth, depth, scale: DISTANCE / depth };
}
// Half of what a card this wide and tall shows, across and up.
export const span = (wide, tall) => { const across = HALF * Math.max(1, wide / tall); return [across, across * tall / wide]; };
