// Teaching: two hands reach for a ball, you press the better one, and the hand practises on what you've said. Now and then one comes alone, and lifts when you let go.
import { handParts, lerp } from "./hand.js";
import { BEAT, LEAVE, LIFT_LONG, carry, ease, leaving, lifting, squeeze } from "./lift.js";
import { knock, newBall, isHome } from "./ball.js";
import { newLearner } from "./learn.js";
import { keys, looking, settle, still, tip, turn } from "./stage.js";
import { camera, project, span } from "./camera.js";
import { add, dot } from "./view.js";
import { play } from "./sound.js";

// ---- What a hand and its ball look like.

const SHELL = [0.74, 0.76, 0.78, 1], JOINT = [0.12, 0.125, 0.14, 0.6], SLEEVE = [0.12, 0.125, 0.14, 0.5];
export const ORANGE = [0.86, 0.23, 0.1, 0.8];
function picture(hand, ball) {
  const { digits, palm, arm } = handParts(hand), solids = [], part = (p, ink) => add(solids, p.a, p.ra, p.b, p.rb, ink);
  dot(solids, ball, 1, ORANGE);
  for (const digit of digits) for (const p of digit) { part(p, SHELL); dot(solids, p.a, p.ra * 1.045, JOINT); }
  for (const p of palm) part(p, SHELL);
  part(arm[0], JOINT); part(arm[1], SLEEVE);
  return { solids, ball };
}

// ---- A hand's ways of moving. Each script is a list of { long, pose }, played one after another.

// From above the ball (0) to arrived and open (1) to closed (2), only ever along the way it was tried.
function along({ from, open, hand }, s) {
  const reach = Math.min(1, s), shut = Math.max(0, s - 1);
  return { ...open, at: from.at.map((v, i) => lerp(v, open.at[i], reach)), curls: open.curls.map((c, d) => c.map((v, j) => lerp(v, hand.curls[d][j], shut))) };
}
const HIGH = 0.5; // High enough to clear the ball between two reaches.
const across = (last, move, t) => { const a = along(last, HIGH), b = along(move, HIGH); return { ...a, at: a.at.map((v, i) => lerp(v, b.at[i], t)), lean: lerp(a.lean, b.lean, t) }; };
const comeDown = (move, long, start = HIGH) => ({ long, pose: (t) => along(move, lerp(start, 1, ease(t))) });
const close = (move, long) => ({ long, pose: (t) => along(move, 1 + ease(t)) });
const goOver = (last, move, long) => ({ long, pose: (t) => across(last, move, ease(t)) });
const goBack = (move, open, up, shut) => [{ long: open, pose: (t) => along(move, 1 + shut * (1 - t)) }, { long: up, pose: (t) => along(move, lerp(1, HIGH, ease(t))) }];
const stay = (move, long) => ({ long, pose: () => along(move, 2) });
const PRACTICE = [0.2, 0.17, 0.15, 0.13, 0.12];

// ---- What happens when.

const FIRST_ALONE = 10, ALONE_AGAIN = 6, WAIT = 7, GRIP = 0.15;

export function hands(say) {
  const learner = newLearner(Math.random);
  globalThis.march = { learner }; // To watch it think, from the console.
  const seats = keys.map(() => ({ script: [], since: 0, ball: newBall(), last: undefined }));
  let mode = "coming", study, taps = 0, aloneAt = FIRST_ALONE, only, waited = 0, clock = 0, grip = 0, gripping = false, owed = 0;
  for (const key of keys) key.wants = 1;
  say(2017, "Tap the better one.");

  const then = (seat, ...steps) => { if (seat.script.length === 0) seat.since = 0; seat.script.push(...steps); };
  function showPair(first) {
    learner.pair().forEach(({ move }, i) => {
      const { last } = seats[i];
      then(seats[i], ...(last === undefined ? [comeDown(move, first, 0)] : [goOver(last, move, 0.12), comeDown(move, 0.34)]), close(move, 0.26));
      seats[i].last = move;
    });
    mode = "coming";
  }
  showPair(0.7);

  function choose(side) {
    taps++;
    if (taps === 2) say(2017, "");
    settle();
    const alone = taps === aloneAt;
    if (alone) { only = side; keys[1 - side].wants = 0; }
    seats.forEach((seat, i) => { seat.script = [...(i === side ? [stay(seat.last, 0.22)] : []), ...goBack(seat.last, 0.1, i === side ? 0.12 : 0.2, 1)]; seat.since = 0; });
    mode = "study"; study = { slices: learner.choose(side), round: 0, alone };
  }
  // One slice of learning a frame. Every reach you see between taps is one it tried.
  function learn() {
    const { value: tries, done } = study.slices.next();
    if (done) { if (study.alone) comeAlone(); else showPair(); return; }
    if (tries.length === 0 || still.matches) return;
    const beat = PRACTICE[study.round++];
    for (const seat of seats) {
      const { move } = tries[Math.floor(Math.random() * tries.length)];
      then(seat, goOver(seat.last, move, beat * 0.2), comeDown(move, beat * 0.35), close(move, beat * 0.2), ...goBack(move, beat * 0.1, beat * 0.25, 1));
      seat.last = move;
    }
  }

  // It comes alone, open round the ball, and waits. Your thumb is its grip: down closes it, up sends it off. Leave it, and another comes to choose from.
  function comeAlone() {
    learner.alone(only);
    const seat = seats[only], { move } = learner.pair()[only];
    then(seat, goOver(seat.last, move, 0.16), comeDown(move, 0.6));
    seat.last = move; seats[1 - only].script = [];
    mode = "alone"; waited = 0; grip = 0; gripping = false; aloneAt = taps + ALONE_AGAIN;
  }
  function company() {
    const { move } = learner.pair()[1 - only], other = seats[1 - only];
    keys[1 - only].wants = 1;
    then(seats[only], close(seats[only].last, 0.26));
    other.since = 0; then(other, comeDown(move, 0.9, 0), close(move, 0.26)); other.last = move;
    mode = "coming";
  }
  function after() {
    learner.again();
    keys[1 - only].wants = 1;
    for (const seat of seats) { seat.script = []; seat.last = undefined; }
    showPair(0.7);
  }

  // The hand and the ball together, a beat at a time, however long the frames are.
  function hold(seat, dt) {
    const { move } = learner.pair()[only], tight = squeeze(move);
    const gripped = (g) => ({ ...tight, curls: tight.curls.map((d, i) => d.map((c, j) => lerp(move.open.curls[i][j], c, ease(g)))) });
    const beats = Math.floor((owed + dt) / BEAT);
    owed += dt - beats * BEAT;
    if (mode === "alone") {
      const from = grip, to = Math.min(1, Math.max(0, grip + (gripping || clock > 0 ? 1 : -1) * beats * BEAT / GRIP));
      carry(seat.ball, (t) => gripped(lerp(from, to, beats === 0 ? 0 : t / (beats * BEAT))), 0, beats);
      grip = to;
      if (grip === 1 && clock > 0) { mode = "lift"; clock = 0; }
      return gripped(grip);
    }
    const pose = (t) => (t < LIFT_LONG ? lifting(move, t) : leaving(move, t - LIFT_LONG)), hard = carry(seat.ball, pose, clock, beats);
    if (hard > 4) play("bounce", Math.min(1, hard / 40), 1);
    clock += beats * BEAT;
    if (clock > LIFT_LONG + LEAVE && isHome(seat.ball)) { seat.ball = newBall(); after(); }
    return pose(clock);
  }

  return {
    down(key) {
      const i = keys.indexOf(key);
      if (mode === "alone" && i === only && seats[i].script.length === 1) { gripping = true; clock = 0; }
      if (mode === "lift" && clock > LIFT_LONG - 0.6) {
        const { ball } = seats[i], cam = camera(turn.x, tip.x), at = project(cam, ball.at), [wide, high] = span(key.canvas.width, key.canvas.height);
        knock(ball, [at.x - key.lean[0] * 2 * wide, at.y + key.lean[1] * 2 * high], cam);
      }
    },
    slip() { gripping = false; },
    up(key) {
      const i = keys.indexOf(key);
      if (mode === "ready" || (mode === "coming" && seats.every((s) => s.script.length === 1))) choose(i);
      else if (gripping) { gripping = false; clock = 1e-9; settle(); }
    },
    frame(dt) {
      if (study !== undefined && mode === "study") learn();
      let moving = mode !== "ready";
      seats.forEach((seat, i) => {
        const { script } = seat;
        seat.since += dt;
        while (script.length > 1 && seat.since >= script[0].long) { seat.since -= script[0].long; script.shift(); }
        const there = script.length === 1 && seat.since >= script[0].long;
        let hand = script[0]?.pose(Math.min(1, seat.since / script[0].long));
        if (i === only && (mode === "lift" || (mode === "alone" && there))) hand = hold(seat, dt);
        seat.there = there;
        if (keys[i].room.x > 0.01 && hand !== undefined) keys[i].draw(picture(hand, seat.ball.at), turn.x, tip.x);
      });
      if (mode === "coming" && seats.every((s) => s.there)) mode = "ready";
      if (mode === "alone" && !gripping && clock === 0 && !looking() && (waited += dt) > WAIT) company();
      return moving;
    },
  };
}
