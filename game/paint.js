// What things look like: the colours, and a hand made of solids. An ink is a colour and how shiny it is.
import { handParts, lerp } from "./hand.js";
import { add, dot } from "./view.js";

export const ORANGE = [0.86, 0.23, 0.1, 0.8];
export const DARK = [0.075, 0.08, 0.095, 0.7], GREY = [0.42, 0.41, 0.39, 0.3];
const SHELL = [0.74, 0.76, 0.78, 1], JOINT = [0.12, 0.125, 0.14, 0.6], SLEEVE = [0.12, 0.125, 0.14, 0.5];
// Far off, its joints don't show. Its sleeve can be cut short.
export function addHand(solids, hand, near = true, sleeve = 1) {
  const { digits, palm, arm: [wrist, { a, b, ra, rb }] } = handParts(hand), part = (p, ink) => add(solids, p.a, p.ra, p.b, p.rb, ink);
  for (const digit of digits) for (const p of digit) { part(p, SHELL); if (near) dot(solids, p.a, p.ra * 1.045, JOINT); }
  for (const p of palm) part(p, SHELL);
  part(wrist, JOINT);
  add(solids, a, ra, a.map((v, i) => lerp(v, b[i], sleeve)), lerp(ra, rb, sleeve), SLEEVE);
}
