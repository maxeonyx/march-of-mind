// What the hand learns depends on what its teacher looks at, and on nothing else.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { liftsBall } from "../game/lift.js";
import { look, looksRight, teach } from "./judges.mjs";

const GAMES = 24, TAPS = 24, HANDS = 4;
const taught = {};
before(() => {
  for (const kind of ["front", "shadow", "random"]) {
    const hands = Array.from({ length: GAMES }, (_, i) => teach(kind, i + 1, TAPS)).flatMap((learner) => Array.from({ length: HANDS }, () => learner.hand().move));
    const share = (f) => hands.filter(f).length / hands.length;
    taught[kind] = { right: share(({ hand }) => looksRight(look(hand, 0))), lifts: share(liftsBall) };
  }
  console.log(taught);
});

test("taught from the front alone, it comes to look right and mostly holds nothing", () => {
  assert.ok(taught.front.right > 0.5, "looks right");
  assert.ok(taught.front.lifts < 0.35, "holds nothing");
});
test("taught by someone who minds the shadow, it usually lifts the ball", () => assert.ok(taught.shadow.lifts > 0.45));
test("taught by nobody in particular, it learns nothing", () => {
  assert.ok(taught.random.right < 0.2, "looks wrong");
  assert.ok(taught.random.lifts < 0.1, "holds nothing");
});
