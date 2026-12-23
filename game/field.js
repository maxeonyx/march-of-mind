// All of them: every hand is one the learner might send you, each with its own ball. Your thumb closes them, and when you take it off they go up. Put it back and they come down.
import { lerp } from "./hand.js";
import { RAISE_LONG, ballOf, ease, lower, newLifter, poseOf, prepare, raise } from "./lift.js";
import { dot } from "./view.js";
import { ORANGE, addHand } from "./paint.js";
import { draw, hush, keys, looking, nudge, still, spring, turn, tip } from "./stage.js";
import { camera, project, span } from "./camera.js";
import { play } from "./sound.js";

const SPACE = 6.2, FAR = 37, WAVE = 4.6, PULL = 4.2, BACK = 1.8, DROP = 0.9, CUFF = 0.16, THINK = 5; // Milliseconds a frame for working out what will happen.
const FULL = 0.85; // When this many of them have their ball, there is nowhere else to go.
function places(rand) {
  const all = [];
  for (let j = -6; j <= 6; j++) for (let i = -7; i <= 7; i++) {
    const at = [(i + (j % 2 === 0 ? 0 : 0.5)) * SPACE, j * SPACE * 0.87], middle = i === 0 && j === 0;
    if (Math.hypot(...at) < FAR) all.push(middle ? at : at.map((v) => v + 1.1 * (rand() - 0.5)));
  }
  return all.sort((a, b) => b[1] - a[1]);
}

export function newField(learner, mine, rand) {
  const hands = places(rand).map(([x, z]) => {
    const far = Math.hypot(x, z);
    return { x, z, far, lifter: far === 0 ? mine : newLifter(learner.hand().move), size: { x: far === 0 ? 1 : 0, speed: 0 }, starts: (FAR - z) / (2 * FAR) * WAVE + 0.12 * rand(), clicked: false };
  });
  const paths = new Map(); // Many of them learned the very same way.
  const work = (function* () { for (const lifter of [mine, ...hands.map((h) => h.lifter)]) yield* prepare(lifter, paths); })();
  // Works out what each lift will do, yours first and then from the front, a little at a time, before anyone asks.
  function think(long = THINK) { for (const until = performance.now() + long; performance.now() < until && !work.next().done;); }
  const know = (lifter) => { while (lifter.path === undefined) work.next(); };

  function act(key, arrive, done) {
    let mode = "coming", clock = 0, grip = 0, held = false, idle = 0, full = false;
    key.button.ariaLabel = "All the hands";
    keys.forEach((k) => { k.wants = k === key ? 1 : 0; });
    hush(PULL + DROP + 0.4);
    mine.t = mine.ball = 0;

    function step(dt) {
      clock += dt;
      const pressed = Math.min(1, Math.max(0, key.press.x / 0.75));
      if (mode === "coming" && clock > PULL + DROP) { mode = "open"; idle = 0; }
      if (mode === "open") {
        grip = held ? Math.min(1, grip + dt / CUFF) : pressed;
        if (!held && !looking() && (idle += dt) > 2.6) { idle = 0; nudge(key); }
        return true;
      }
      if (mode === "closing" && (grip = Math.min(1, grip + dt / CUFF)) === 1) rise();
      if (mode === "up") for (const h of hands) {
        const { lifter } = h;
        if (clock < h.starts) continue;
        know(lifter); raise(lifter, dt);
        if (lifter.path.up && !h.clicked && lifter.t > lifter.path.leaves) { h.clicked = true; play("up", lerp(0.62, 0.2, (FAR - h.z) / (2 * FAR)), 0.9 + 0.2 * rand()); }
      }
      if (mode === "down") {
        for (const { lifter } of hands) if (lifter.path !== undefined) lower(lifter, dt);
        if (!held && hands.every(({ lifter }) => lifter.t === 0)) { if (full) rise(); else { mode = "going"; clock = 0; } }
      }
      if (mode === "going") { grip = Math.max(0, grip - dt / 0.3); if (clock > BACK) done(); }
      return mode !== "up" || hands.some(({ lifter: { t, path } }) => t < (path?.long ?? Infinity));
    }
    function rise() {
      mode = "up"; clock = 0;
      for (const h of hands) { h.clicked = false; know(h.lifter); if (!h.lifter.path.up) h.lifter.ball = 0; }
      full = hands.filter(({ lifter }) => lifter.path.up).length >= FULL * hands.length;
    }

    // How far off the hands are: from out of sight above, down round the ball, and away again.
    const appears = (h) => 0.3 + (PULL - 0.9) * (h.far / FAR) ** 0.8;
    const above = (h) => (mode === "going" ? 13 * ease(Math.min(1, Math.max(0, clock - 0.3) / 0.9)) : mode === "coming" && h.far > 0 ? 13 * (1 - ease(Math.min(1, Math.max(0, (clock - appears(h) - 0.25) / DROP)))) : 0);
    function picture(dt) {
      const shown = mode === "coming" ? ease(Math.min(1, clock / PULL)) : mode === "going" ? 1 - ease(Math.min(1, clock / BACK)) : 1;
      const solids = [], coarse = [], cam = camera(turn.x, tip.x, 1 + shown), [wide, tall] = span(key.canvas.width, key.canvas.height);
      for (const h of hands) {
        if (mode === "coming" && clock > appears(h)) spring(h.size, 1, 200, still.matches ? 30 : 16, dt);
        if (mode === "going" && h.far > 0) h.size.x = Math.max(0, h.size.x - dt * 1.2 * (h.far / FAR + 0.4));
        const { x, y, scale, depth } = project(cam, [h.x, 3, h.z]), room = 6 * scale;
        if (depth < 5 || Math.abs(x) > wide + room || Math.abs(y) > tall + room || h.size.x === 0) continue;
        const at = ballOf(h.lifter), high = above(h);
        dot(solids, [at[0] + h.x, at[1] * h.size.x, at[2] + h.z], h.size.x, ORANGE);
        if (high >= 13) continue;
        const pose = poseOf(h.lifter, grip);
        // Only the start of its arm, or the ones in front would hide everyone behind.
        addHand(scale > 0.75 ? solids : coarse, { ...pose, at: [pose.at[0] + h.x, pose.at[1] + high, pose.at[2] + h.z] }, h.far === 0 ? shown : 1);
      }
      return { solids, coarse, seat: 1 + shown, sun: { at: [0, lerp(1, 0, shown), lerp(2.5, 0, shown)], reach: lerp(10.5, 48, shown) }, fade: [lerp(12, 8, shown), lerp(45, 42, shown)] };
    }

    return {
      down() { held = true; idle = 0; if (mode === "up") mode = "down"; },
      // It was only a turn, so they go on up.
      slip() { held = false; if (mode === "down") mode = "up"; },
      up() { held = false; if (mode === "open") mode = "closing"; },
      frame(dt) {
        think();
        if (mode === "coming") arrive(Math.min(1, clock / PULL));
        const moving = step(dt);
        draw(key, picture(dt));
        return moving;
      },
    };
  }
  return { think, know, act };
}
