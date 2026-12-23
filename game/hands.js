// Teaching: two hands reach for a ball, you press the better one, and the hand practises on what you've said. Now and then one comes alone, and lifts when you let go.
import { lerp } from "./hand.js";
import { ORANGE, addHand } from "./paint.js";
import { newField } from "./field.js";
import { BEAT, LEAVE, LIFT_LONG, SHOWN, along, carry, ease, leaving, lifting, solid, squeeze } from "./lift.js";
import { knock, newBall, isHome } from "./ball.js";
import { newLearner } from "./learn.js";
import { draw, keys, looking, nudge, settle, still, tip, turn } from "./stage.js";
import { camera, project, span } from "./camera.js";
import { dot } from "./view.js";
import { play } from "./sound.js";
import { setDate, whatIsLeft } from "./calendar.js";

function picture(hand, ball) {
  const solids = [];
  dot(solids, ball, 1, ORANGE); if (hand !== undefined) addHand(solids, hand);
  return { solids, ball: solids.slice(0, 4) };
}

// ---- A hand's ways of moving. Each script is a list of { long, pose }, played one after another.

const HIGH = 0.5; // High enough to clear the ball between two reaches.
const across = (last, move, t) => { const a = along(last, HIGH), b = along(move, HIGH); return { ...a, at: a.at.map((v, i) => lerp(v, b.at[i], t)), lean: lerp(a.lean, b.lean, t) }; };
const comeDown = (move, long, start = HIGH) => ({ long, pose: (t) => along(move, lerp(start, 1, ease(t))) });
const close = (move, long) => ({ long, pose: (t) => along(move, 1 + ease(t)) });
const goOver = (last, move, long) => ({ long, pose: (t) => across(last, move, ease(t)) });
const goBack = (move, open, up, shut) => [{ long: open, pose: (t) => along(move, 1 + shut * (1 - t)) }, { long: up, pose: (t) => along(move, lerp(1, HIGH, ease(t))) }];
const stay = (move, long) => ({ long, pose: () => along(move, 2) });
const SLOWS = 0.94; // Each tap takes the date this much nearer to today.
const PRACTICE = [0.2, 0.17, 0.15, 0.13, 0.12];

// ---- What happens when.

// It comes alone once the jury has little left to ask you, or you've been asked enough.
const SURE = 0.1, SOONEST = [8, 3], LATEST = [10, 6], WAIT = 11, ASK = 1.8, GRIP = 0.15, LIFTS = 3;

export function hands(say, { learner: known, learned, taps = 0, lifts = 0, left = 1 }, toField) {
  const learner = known ?? newLearner(Math.random, learned), again = known !== undefined;
  globalThis.march = { learner }; // To watch it think, from the console.
  const seats = keys.map(() => ({ script: [], since: 0, ball: newBall(), last: undefined }));
  let mode = "coming", study, since = 0, asked = 0, only, waited = 0, clock = 0, grip = 0, gripping = false, owed = 0, lifted = false, field;
  keys.forEach((key, i) => { key.wants = 1; key.button.ariaLabel = ["The first hand", "The second hand"][i]; });
  if (!again) { say("2017", taps < 2 ? "Tap the better one." : ""); setDate(left); }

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
    taps++; since++;
    if (taps === 2 && !again) say("2017", "");
    setDate(whatIsLeft() * SLOWS);
    settle();
    const which = lifts === 0 ? 0 : 1, alone = since >= LATEST[which] || (since >= SOONEST[which] && learner.doubt() < SURE);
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
    mode = "alone"; since = 0; waited = 0; asked = 0; grip = 0; gripping = false; lifted = false;
    field = newField(learner, move, Math.random);
  }
  function company() {
    const { move } = learner.pair()[1 - only], other = seats[1 - only];
    keys[1 - only].wants = 1;
    then(seats[only], close(seats[only].last, 0.26));
    other.since = 0; then(other, comeDown(move, 0.9, 0), close(move, 0.26)); other.last = move;
    mode = "coming";
  }
  function after() {
    lifts++;
    if (lifted || lifts >= LIFTS) { toField(keys[only], learner, field); return; }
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
      const thumb = Math.min(1, Math.max(0, keys[only].press.x / 0.75)), from = grip, to = Math.min(1, Math.max(0, grip + Math.sign((clock > 0 ? 1 : thumb) - grip) * Math.min(Math.abs((clock > 0 ? 1 : thumb) - grip), beats * BEAT / GRIP)));
      carry(seat.ball, (t) => solid(gripped(lerp(from, to, beats === 0 ? 0 : t / (beats * BEAT)))), 0, beats);
      grip = to;
      if (grip === 1 && clock > 0) { mode = "lift"; clock = 0; }
      return gripped(grip);
    }
    const pose = (t) => (t < LIFT_LONG ? lifting(move, t) : leaving(move, t - LIFT_LONG)), hard = carry(seat.ball, (t) => solid(pose(t)), clock, beats);
    if (hard > 4) play("bounce", Math.min(1, hard / 40), 1);
    clock += beats * BEAT;
    if (clock > SHOWN && clock < LIFT_LONG - 0.5) lifted ||= seat.ball.at[1] > 3;
    if (clock > LIFT_LONG + LEAVE && isHome(seat.ball)) { seat.ball = newBall(); after(); }
    return pose(clock);
  }

  return {
    save: () => (whatIsLeft() === 0 ? undefined : { taught: { learned: learner.save(), taps, lifts, left: whatIsLeft() } }),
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
        if (keys[i].room.x > 0.01) draw(keys[i], picture(hand, seat.ball.at));
      });
      if (mode === "coming" && seats.every((s) => s.there)) mode = "ready";
      if (mode === "alone" && !gripping && clock === 0 && !looking() && seats[only].script.length === 1) {
        if ((asked += dt) > ASK) { asked = 0; nudge(keys[only]); }
        if (lifts > 0 && (waited += dt) > WAIT) company();
      }
      if (mode === "alone" || mode === "lift") field.think(2);
      return moving;
    },
  };
}
