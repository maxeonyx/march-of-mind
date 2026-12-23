// The dots, and how each pattern of them is laid out. Everything is across from -1 to 1.
const bell = (rand) => (rand() + rand() + rand() - 1.5) * 0.8;
const clump = (n, x, y, wide, wants, rand) => Array.from({ length: n }, () => ({ at: [x + wide * bell(rand), y + wide * bell(rand)], wants }));
// Moves dots off each other, so each can be seen.
function spread(dots, gap) {
  for (let round = 0; round < 60; round++) for (const p of dots) for (const q of dots) {
    const x = p.at[0] - q.at[0], y = p.at[1] - q.at[1], far = Math.hypot(x, y);
    if (p === q || far >= gap) continue;
    const push = 0.5 * (gap - far) / (far + 1e-6); p.at[0] += x * push; p.at[1] += y * push; q.at[0] -= x * push; q.at[1] -= y * push;
  }
  for (const p of dots) p.at = p.at.map((v) => Math.max(-0.9, Math.min(0.9, v)));
  return dots;
}
export const two = (rand) => spread([...clump(8, 0.48, -0.1, 0.42, 1, rand), ...clump(8, -0.48, 0.1, 0.42, -1, rand)], 0.17);
export const four = (rand) => spread([...clump(5, 0.52, -0.52, 0.32, 1, rand), ...clump(5, -0.52, 0.52, 0.32, 1, rand), ...clump(5, 0.52, 0.52, 0.32, -1, rand), ...clump(5, -0.52, -0.52, 0.32, -1, rand)], 0.17);
export const ring = (rand) => spread([...clump(9, 0, 0, 0.32, 1, rand), ...Array.from({ length: 18 }, (_, i) => ({ at: [0.74 * Math.cos(i * Math.PI / 9), 0.74 * Math.sin(i * Math.PI / 9)], wants: -1 }))], 0.17);
export const spirals = () => [1, -1].flatMap((wants) => Array.from({ length: 20 }, (_, i) => { const r = 0.14 + 0.74 * i / 19, t = 0.4 + 4.4 * i / 19; return { at: [wants * r * Math.cos(t), wants * r * Math.sin(t)], wants }; }));
export const unknown = (rand) => spread(Array.from({ length: 64 }, (_, i) => ({ at: [((i % 8) - 3.5) / 4.1 + 0.05 * (rand() - 0.5), (Math.floor(i / 8) - 3.5) / 4.1 + 0.05 * (rand() - 0.5)], wants: 0 })), 0.17);
