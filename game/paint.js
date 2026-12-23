// What things look like: the colours, and a hand made of solids. An ink is a colour and how shiny it is.
import { handParts, lerp } from "./hand.js";
import { JOINT, add } from "./view.js";

export const ORANGE = [0.86, 0.23, 0.1, 0.8];
export const DARK = [0.075, 0.08, 0.095, 0.7], GREY = [0.42, 0.41, 0.39, 0.3];
const SHELL = [0.74, 0.76, 0.78, 1], KNUCKLE = 0.37, BAND = 0.075, CUFF = 0.12;
// Its arm goes up out of sight, or melts away above the cuff.
export function addHand(solids, hand, melted = 0) {
  const { digits, palm, arm: [wrist, { a, b, ra, rb }] } = handParts(hand), part = (p, ink, bands) => add(solids, p.a, p.ra, p.b, p.rb, ink, bands), long = lerp(1, CUFF, melted);
  for (const digit of digits) digit.forEach((p, i) => part(p, SHELL, [i === 0 ? KNUCKLE : BAND, i === 2 ? undefined : BAND]));
  for (const p of palm) part(p, SHELL);
  part(wrist, JOINT);
  add(solids, a, ra, a.map((v, i) => lerp(v, b[i], long)), lerp(ra, rb, long), JOINT, [undefined, undefined, melted]);
}
