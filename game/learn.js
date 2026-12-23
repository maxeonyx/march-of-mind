// The learner: a jury fitted to your choices, and a crowd of reaches that practises against it.
import { BALL, handParts, lerp, reach } from "./hand.js";

// Where the arm can put the hand: it stands on your side of the table, so it reaches short of the ball further than past it.
const RANGE = { x: [-1.4, 1.4], y: [0.9, 2.7], z: [-1.2, 5.5], lean: [-0.35, 0.35], curl: [0.3, 0.9] };
const KEYS = Object.keys(RANGE);
const normal = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const pick = (list, rand) => list[Math.floor(rand() * list.length)];

// One go at the ball: five numbers in, each from -1 to 1 across its range, and what the reward model sees out: where the thumb's tip and the fingertips came to rest.
function attempt(numbers) {
  const clipped = numbers.map((v) => Math.max(-1, Math.min(1, v)));
  const move = reach(Object.fromEntries(KEYS.map((k, i) => [k, lerp(...RANGE[k], (clipped[i] + 1) / 2)])));
  const [thumb, ...fingers] = handParts(move.hand).digits.map((parts) => parts[2].b);
  const middle = [0, 1, 2].map((i) => fingers.reduce((sum, tip) => sum + tip[i], 0) / fingers.length);
  return { numbers: clipped, move, seen: [...thumb, ...middle].map((v, i) => (v - BALL[i % 3]) / 3) };
}

// The reward model is a jury. Each juror holds twelve numbers: where it thinks you want those tips, and how much it thinks you care about each direction.
// Nobody tells a juror anything but your choices. Each starts from its own guess, and gives your taps its own weights, so where you haven't said, they disagree. Your taste may change, so older taps count for less.
const JURY = 40, SEEN = 6, CARE = 8, SLIP = 0.1, HOLD_ON = 0.1, FIT_STEPS = 80, RATE = 0.03, FADE = 0.85;
const copy = (list) => Array.from(list, (v) => +v.toPrecision(6));
function newJuror(want, rand) {
  const first = Float64Array.from([...want, ...want.map(() => CARE * (1 + 0.5 * normal(rand)))]);
  return { now: first.slice(), first, m: new Float64Array(2 * SEEN), v: new Float64Array(2 * SEEN), steps: 0, weights: [] };
}
function likes({ now }, seen) {
  let sum = 0;
  for (let i = 0; i < SEEN; i++) sum -= Math.sqrt(1 + (now[SEEN + i] * (seen[i] - now[i])) ** 2);
  return sum;
}
// The chance it gives that you'd pick the first of two, from how much it likes each.
const prefers = (a, b) => (1 - SLIP) / (1 + Math.exp(b - a)) + SLIP / 2;

// Gradient descent (Adam) on how surprising your choices are, with a light pull back to the juror's first guess.
function fit(juror, choices) {
  const { now, first, m, v, weights } = juror, slope = new Float64Array(2 * SEEN);
  for (let step = 0; step < FIT_STEPS; step++) {
    for (let i = 0; i < 2 * SEEN; i++) slope[i] = HOLD_ON * (now[i] - first[i]);
    choices.forEach(({ won, lost }, c) => {
      const said = prefers(likes(juror, won), likes(juror, lost)), p = (said - SLIP / 2) / (1 - SLIP), push = weights[c] * FADE ** (choices.length - 1 - c) * (1 - SLIP) * p * (1 - p) / said;
      for (const [seen, sign] of [[won, push], [lost, -push]]) for (let i = 0; i < SEEN; i++) {
        const off = seen[i] - now[i], care = now[SEEN + i], back = sign * care * off / Math.sqrt(1 + (care * off) ** 2);
        slope[i] -= back * care; slope[SEEN + i] += back * off;
      }
    });
    juror.steps++;
    for (let i = 0; i < 2 * SEEN; i++) {
      m[i] = 0.9 * m[i] + 0.1 * slope[i]; v[i] = 0.99 * v[i] + 0.01 * slope[i] ** 2;
      now[i] -= RATE * (m[i] / (1 - 0.9 ** juror.steps)) / (Math.sqrt(v[i] / (1 - 0.99 ** juror.steps)) + 1e-8);
    }
  }
}

// The hand's skill is a crowd of ways to reach. Practice: try them and some new ones, keep each as often as the jury likes it, change them a little, again.
const CROWD = 80, ROUNDS = 5, ASK = 800;
export function newLearner(rand, saved) {
  const anything = () => attempt(KEYS.map(() => 2 * rand() - 1));
  const guess = anything().numbers;
  const jury = saved?.jury.map(({ steps, weights, ...lists }) => ({ steps, weights, ...Object.fromEntries(Object.entries(lists).map(([k, list]) => [k, Float64Array.from(list)])) })) ?? Array.from({ length: JURY }, () => newJuror(attempt(guess.map((v) => v + 0.5 * normal(rand))).seen, rand));
  const choices = saved?.choices ?? [];
  let crowd = saved?.crowd.map(attempt) ?? Array.from({ length: CROWD }, anything), tried = crowd, doubt = 1, pair = [pick(crowd, rand), pick(crowd, rand)];

  const reward = ({ seen }) => jury.reduce((sum, juror) => sum + likes(juror, seen), 0) / JURY;
  function keep(tries) {
    const rewards = tries.map(reward), best = Math.max(...rewards);
    let total = 0;
    const upTo = rewards.map((r) => (total += Math.exp(r - best)));
    return Array.from({ length: CROWD }, () => { const at = rand() * total; return tries[upTo.findIndex((t) => t > at)]; });
  }
  // What to show you: one of the hands it thinks you'd like best, beside one from early in its practice, whichever two the jurors are most split over.
  const favourites = () => crowd.map((r) => [reward(r), r]).sort(([a], [b]) => b - a).slice(0, CROWD / 4).map(([, r]) => r);
  const unsure = (p) => -p * Math.log(p) - (1 - p) * Math.log(1 - p);
  function ask(liked) {
    let most = -Infinity, chosen;
    const known = new Map(), opinions = (r) => known.get(r) ?? known.set(r, jury.map((juror) => likes(juror, r.seen))).get(r);
    for (let i = 0; i < ASK; i++) {
      const a = pick(liked, rand), b = pick(tried, rand), of = opinions(b), says = opinions(a).map((v, j) => prefers(v, of[j]));
      const split = unsure(says.reduce((x, y) => x + y) / JURY) - says.reduce((sum, p) => sum + unsure(p), 0) / JURY;
      if (split > most) { most = split; chosen = [a, b]; }
    }
    doubt = most;
    return chosen;
  }

  if (saved !== undefined) pair = ask(favourites());

  return {
    save: () => ({
      jury: jury.map(({ now, first, m, v, steps, weights }) => ({ now: copy(now), first: copy(first), m: copy(m), v: copy(v), steps, weights: copy(weights) })),
      choices, crowd: crowd.map(({ numbers }) => copy(numbers)),
    }),
    pair: () => pair,
    // How much the jury is split over the most telling question it could think of.
    doubt: () => doubt,
    favourite: () => favourites()[0],
    // Its best, to come alone on that side, with another behind it in case you want a choice.
    alone(side) { pair = ask(favourites().slice(0, 1)); if (side === 1) pair.reverse(); },
    again() { pair = ask(favourites()); },
    hand: () => pick(crowd, rand),
    // Learns from one tap, a slice at a time so a page can draw in between. A slice of practice hands over the reaches it tried.
    *choose(side) {
      choices.push({ won: pair[side].seen, lost: pair[1 - side].seen });
      for (const [i, juror] of jury.entries()) {
        juror.weights.push(-Math.log(1 - rand()));
        fit(juror, choices);
        if (i % 4 === 3) yield [];
      }
      let tries = [...crowd, ...Array.from({ length: CROWD }, anything)];
      for (let round = 0; round < ROUNDS; round++) {
        if (round < 2) tried = tries;
        crowd = keep(tries);
        yield tries;
        const change = 0.18 * 0.6 ** round;
        tries = [...crowd, ...crowd.map(({ numbers }) => attempt(numbers.map((v) => v + change * normal(rand))))];
      }
      pair = ask(favourites());
      if (rand() < 0.5) pair.reverse();
    },
  };
}
