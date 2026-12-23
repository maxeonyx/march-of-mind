// Teaching: two hands reach for a ball, you press the better one, and the hand practises on what you've said. Now and then one comes alone, and lifts when you let go.
import { BALL, lerp } from "./hand.js";
import { ORANGE, addHand } from "./paint.js";
import { newField } from "./field.js";
import { RAISE_LONG, along, ballOf, ease, lower, newLifter, poseOf, raise } from "./lift.js";
import { newLearner } from "./learn.js";
import { draw, hush, keys, looking, nudge, settle, still, swing } from "./stage.js";
import { dot } from "./view.js";
import { setDate, whatIsLeft } from "./calendar.js";

function picture(hand, ball, up = 0) {
  const solids = [];
  dot(solids, ball, 1, ORANGE); if (hand !== undefined) addHand(solids, hand);
  return { solids, ball: solids.slice(0, 4), seat: 1 + DRAW_BACK * up };
}

// ---- A hand's ways of moving. Each script is a list of { long, pose }, played one after another.

const DRAW_BACK = 0.3; // How far you move away to see a hand go up, on the way to where you see them all from.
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

// It comes alone once the jury has little left to ask you, or you've been asked enough. All of them come after its second lift at the latest; once you've seen them, not until it has the ball.
const SURE = 0.1, SOONEST = [7, 3], LATEST = [9, 5], LIFTS = 2, TOLD = 4;
const FIRST = 0.7, WAIT = 11, ASK = 1.8, GRIP = 0.15, LOOK = 1.1; // Seconds.
const ROUND = 1.25, TURNED = 3.4; // How far the view goes round to show you a lift, and for how long.

export function hands(say, { learner: known, learned, taps = 0, lifts = 0, left = 1 }, toField) {
  const learner = known ?? newLearner(Math.random, learned), again = known !== undefined;
  globalThis.march = { learner }; // To watch it think, from the console.
  const seats = keys.map(() => ({ script: [], since: 0, last: undefined }));
  let mode = "coming", study, since = 0, asked = 0, only, waited = 0, grip = 0, gripping = false, lifter, field;
  keys.forEach((key, i) => { key.wants = 1; key.button.ariaLabel = ["The first hand", "The second hand"][i]; });
  if (!again) { say("2017", taps < TOLD ? "Tap the better one." : ""); setDate(left); }

  const then = (seat, ...steps) => { if (seat.script.length === 0) seat.since = 0; seat.script.push(...steps); };
  function showPair() {
    learner.pair().forEach(({ move }, i) => {
      const { last } = seats[i];
      then(seats[i], ...(last === undefined ? [comeDown(move, FIRST, 0)] : [goOver(last, move, 0.12), comeDown(move, 0.34)]), close(move, 0.26));
      seats[i].last = move;
    });
    mode = "coming";
  }
  showPair(); hush(FIRST + LOOK);

  function choose(side) {
    taps++; since++;
    if (taps === TOLD && !again) say("2017", "");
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
    mode = "alone"; since = 0; waited = 0; asked = 0; grip = 0; gripping = false;
    lifter = newLifter(move);
    field = newField(learner, lifter, Math.random);
    hush(LOOK);
  }
  function company() {
    const other = seats[1 - only];
    keys[1 - only].wants = 1;
    then(seats[only], close(seats[only].last, 0.26));
    other.last = undefined; other.script = [];
    const { move } = learner.pair()[1 - only];
    then(other, comeDown(move, 0.9, 0), close(move, 0.26)); other.last = move;
    mode = "coming"; hush(0.9 + LOOK);
  }
  function after() {
    if (lifter.path.up || (++lifts >= LIFTS && !again)) { toField(keys[only], learner, field); return; }
    learner.again();
    keys[1 - only].wants = 1; seats[1 - only].last = undefined;
    showPair(); hush(FIRST + LOOK);
  }

  // Alone: up, while the view goes round to see what it has; back down as the view comes back; and open.
  function hold(dt) {
    if (mode === "alone") {
      const thumb = Math.min(1, Math.max(0, keys[only].press.x) / 0.75);
      grip = Math.max(0, grip + Math.sign(thumb - grip) * Math.min(Math.abs(thumb - grip), dt / GRIP));
    } else if (mode === "closing") {
      if ((grip = Math.min(1, grip + dt / GRIP)) === 1) { field.know(lifter); mode = "up"; swing(ROUND, TURNED); }
    } else if (mode === "up") {
      raise(lifter, dt);
      if (lifter.t >= RAISE_LONG && !looking()) mode = "down";
    } else if (lifter.t > 0) lower(lifter, dt);
    else if ((grip = Math.max(0, grip - dt / 0.3)) === 0) after();
    return poseOf(lifter, grip);
  }

  return {
    save: () => (whatIsLeft() === 0 ? undefined : { taught: { learned: learner.save(), taps, lifts, left: whatIsLeft() } }),
    down(key) { if (mode === "alone" && key === keys[only] && seats[only].script.length === 1) gripping = true; },
    slip() { gripping = false; },
    up(key) {
      if (mode === "ready" || (mode === "coming" && seats.every((s) => s.script.length === 1))) choose(keys.indexOf(key));
      else if (gripping) { gripping = false; mode = "closing"; settle(); }
    },
    frame(dt) {
      if (mode === "study") learn();
      seats.forEach((seat, i) => {
        const { script } = seat;
        seat.since += dt;
        while (script.length > 1 && seat.since >= script[0].long) { seat.since -= script[0].long; script.shift(); }
        seat.there = script.length === 1 && seat.since >= script[0].long;
        const alone = i === only && ((mode === "alone" && seat.there) || mode === "closing" || mode === "up" || mode === "down");
        const hand = alone ? hold(dt) : script[0]?.pose(Math.min(1, seat.since / script[0].long));
        if (keys[i].room.x > 0.01) draw(keys[i], picture(hand, ...(alone ? [ballOf(lifter), ease(Math.min(1, lifter.t / RAISE_LONG))] : [BALL])));
      });
      if (mode === "coming" && seats.every((s) => s.there)) mode = "ready";
      if (mode === "alone" && seats[only].there) {
        if (!gripping && !looking()) {
          if ((asked += dt) > ASK) { asked = 0; nudge(keys[only]); }
          if (lifts > 0 && (waited += dt) > WAIT) company();
        }
      }
      if (field !== undefined) field.think(4);
      return mode !== "ready";
    },
  };
}
