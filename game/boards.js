// The first sixty years: a board half under water. Orange dots want to be up in the air and dark ones down in the water, and the machine's output is the height of the board.
import { FINE, dot } from "./view.js";
import { newNet, newPerceptron, settled } from "./machines.js";
import * as patterns from "./patterns.js";
import { DARK, GREY, ORANGE } from "./paint.js";
import { ease } from "./lift.js";
import { camera, project, span } from "./camera.js";
import { draw, hush, keys, looking, nudge, settle, spring, still, swing, tap, tip, turn } from "./stage.js";

const HALF = 3.2, DEEP = 2.5, DOT = 0.185;
const INK = { 1: ORANGE, "-1": DARK, 0: GREY };
const lerp = (a, b, t) => a + (b - a) * t;

export function boards(say, from, done) {
  const rand = Math.random, main = keys[0], other = keys[1];
  const high = new Float32Array(FINE * FINE), speed = new Float32Array(FINE * FINE), aim = new Float32Array(FINE * FINE);
  let machine, soft, rise = 1.5, dots = [], leaving = [], era, time = 0, wave = 0, cold = 0, year = 0, due = 0, turned = 0, words = "", rest = 0, presses = 0;
  main.wants = 1; other.wants = 0; main.button.ariaLabel = "Press";

  // ---- The board, which springs to wherever the machine puts it.

  const across = (i) => 2 * i / (FINE - 1) - 1;
  // Asking a net about the whole board takes a while, so it is asked a third at a time, and the board follows once every third frame.
  const THIRD = Math.ceil(FINE / 3), asked = new Float32Array(FINE * FINE);
  let stale = false, row = 0;
  function move() { stale = true; }
  function look() {
    if (!stale && row === 0) return false;
    if (row === 0) stale = false;
    for (const end = Math.min(FINE, row + THIRD); row < end; row++) for (let i = 0; i < FINE; i++) asked[row * FINE + i] = rise * machine.out([across(i), across(row)]);
    if (row === FINE) { row = 0; aim.set(asked); }
    return true;
  }
  function follow(dt) {
    const [stiff, damp] = still.matches ? [120, 22] : [190, 7.5];
    let most = 0;
    for (let left = dt; left > 0; left -= 0.008) {
      const h = Math.min(left, 0.008);
      for (let k = 0; k < high.length; k++) { speed[k] += (stiff * (aim[k] - high[k]) - damp * speed[k]) * h; high[k] += speed[k] * h; }
    }
    for (let k = 0; k < high.length; k += 7) most = Math.max(most, Math.abs(speed[k]), 4 * Math.abs(aim[k] - high[k]));
    wave += (Math.min(1, most * 0.25) - wave) * (1 - Math.exp(-dt * (most * 0.25 > wave ? 9 : 1.6)));
    return most > 0.004 || wave > 0.02;
  }
  function heightAt([x, y]) {
    const u = (x + 1) / 2 * (FINE - 1), v = (y + 1) / 2 * (FINE - 1), i = Math.min(FINE - 2, Math.floor(u)), j = Math.min(FINE - 2, Math.floor(v)), k = j * FINE + i;
    return lerp(lerp(high[k], high[k + 1], u - i), lerp(high[k + FINE], high[k + FINE + 1], u - i), v - j);
  }

  // ---- The dots, which drop in and shrink away.

  function bring(next) {
    leaving.push(...dots); dots = next;
    dots.forEach((d, i) => { d.size = { x: 0, speed: 0 }; d.wait = 0.25 + (still.matches ? 0 : i * 0.022); d.lit = 0; });
    presses = 0; hush(dots.at(-1).wait + 0.6);
  }
  function drift(dt) {
    let moving = false;
    for (const d of dots) {
      if (d.wait > 0) { d.wait -= dt; moving = true; continue; }
      moving = spring(d.size, 1 + 0.55 * (d.glow ? 1 : 0), 260, still.matches ? 34 : 15, dt) || moving;
      d.lit += ((d.glow ? 1 : 0) - d.lit) * (1 - Math.exp(-dt * 16));
      if (Math.abs(d.lit - (d.glow ? 1 : 0)) > 0.01) moving = true;
    }
    for (const d of leaving) { d.size.x -= dt * 5; moving = true; }
    leaving = leaving.filter((d) => d.size.x > 0);
    return moving;
  }

  // ---- The years. Each era is { year, words, begin, down, up, frame }, and moves on with next().

  // Asks for a press, if none has come for a while.
  let unasked = 0;
  function ask(dt) { unasked = main.held ? 0 : unasked + dt; if (unasked > 4) { unasked = 0; nudge(main); } }
  function tell(y, w = words) { if (y !== year || w !== words) say(year = y, words = w); }
  function next() { at++; era = eras.shift(); rest = 0; chosen = undefined; cursor = undefined; due = era.year ?? due; if (year === 0) say(year = due, words = era.words ?? ""); else tell(year, era.words ?? ""); era.begin(); }
  const glow = (which) => dots.forEach((d) => { d.glow = which(d); });

  let chosen, cursor;
  // The dots under your finger, nearest first, and how far off it each is.
  function pointed(lean) {
    const [wide, tall] = span(main.canvas.width, main.canvas.height), cam = camera(turn.x, tip.x, 0), x = lean[0] * 2 * wide, y = -lean[1] * 2 * tall;
    const from = ({ at }) => { const p = project(cam, [at[0] * HALF, heightAt(at), at[1] * HALF]); return Math.hypot(p.x - x, p.y - y); };
    return dots.map((d) => [from(d), d]).sort(([a], [b]) => a - b)[0];
  }
  // Rosenblatt's rule changes nothing for a dot that's already right, so it is only ever shown a wrong one: yours, if you touched one.
  const perceptron = (rate) => ({
    down(lean) {
      const wrong = dots.filter((d) => machine.out(d.at) * d.wants <= 0), [far, touched] = pointed(lean);
      chosen = far < 2 * DOT && wrong.includes(touched) ? touched : wrong[Math.floor(rand() * wrong.length)];
      glow((d) => d === chosen);
    },
    up() { presses++; glow(() => false); if (chosen !== undefined && machine.learn(chosen, rate)) move(); },
  });

  const flat = { year: 1958, words: "A five-ton computer learns to tell left from right.", ...perceptron(0.35),
    begin() { machine = newPerceptron([-0.3, 0.62, 0.05]); rise = 1.5; move(); while (look()); high.set(aim); bring(patterns.two(rand)); },
    frame(dt) {
      if (!settled(machine, dots)) rest = 0; else if ((rest += dt) > 1.2) next();
      return rest > 0;
    } };

  const MOTOR = 0.52, TIRED = 1973, FAILS = 4;
  let motor = 0, clock = 0;
  const winter = { year: 1960, words: "Now it has its own machine. Motors make the corrections.", ...perceptron(0.42),
    begin() { machine ??= newPerceptron([0.4, 0.1, 0]); move(); bring(patterns.four(rand)); motor = 1; clock = 0; },
    frame(dt) {
      if (presses < FAILS || (presses === FAILS && main.held)) { ask(dt); return true; } // The years wait until you've seen it fail.
      const slow = Math.max(0, year - 1966);
      motor -= dt; clock += dt;
      if (motor < 0 && year < TIRED && !main.held) { tap(main, 0.09 + 0.02 * slow); motor = MOTOR + 0.012 * slow ** 2; }
      if (clock > 0.62) { clock = 0; tell(due = year + 1, year >= 1964 ? "" : words); }
      cold = Math.min(0.75, cold + Math.max(0, year - 1968) * dt * 0.012);
      if (year >= 1986) next();
      return true;
    },
  };

  let owed = 0, pace = 1;
  function melt(decay) { machine = soft = newNet(rand, decay); rise = 1.2; move(); }
  const curled = (when, pattern, steps, rate, atOnce, words) => ({ year: when, words,
    begin() { bring(pattern(rand)); owed = 0; pace = Math.max(1, Math.ceil(steps / 14)); if (soft === undefined) melt(); if (steps === Infinity) { owed = 400; pace = 6; } },
    down() { glow(() => true); if (atOnce) owed += steps; },
    up() { glow(() => false); if (!atOnce && steps < Infinity) owed += Math.round(steps * (1 + presses / 3)); presses++; }, // Each press goes on for longer than the last.
    frame(dt) {
      if (dots.some((d) => d.wait > 0) && steps === Infinity) return true;
      if (owed > 0) { for (let i = 0; i < pace && owed > 0; i++, owed--) machine.learn(dots, rate); move(); }
      cold = Math.max(0, cold - dt * 0.6);
      if (!settled(machine, dots, 0.08)) rest = 0; else if (!looking()) {
        // The first time it goes soft, it leans over to show you its hills.
        if (rest < 0.6 && rest + dt >= 0.6 && words !== undefined) swing(1.2);
        if ((rest += dt) > 1.2) next();
      }
      return owed > 0 || rest > 0 || cold > 0;
    } });

  // ---- The labelling years. You say what a dot is, and the board agrees, whatever you say.

  const UNTOLD = { wants: -0.28, share: 0.3 }; // Where it leaves the dots you've said nothing about: just under.
  // It lasts for as long as you're making something. You've stopped once you've been still for a few times as long as you usually take over a dot, and longer if you've hardly begun.
  const FEW = 12, PATIENCE = 4;
  let told = [], idle = 0, gaps = [], shown = false, settling = 0;
  const stopped = () => Math.min(20, Math.max(told.length < FEW ? 14 : 4.5, PATIENCE * ([...gaps].sort((a, b) => a - b)[gaps.length >> 1] ?? 0)));
  const labels = { year: 2009, words: "People label millions of pictures by hand. Tap a dot to say what it is.",
    begin() { melt(0.3); told = []; gaps = []; idle = 0; shown = false; settling = 60; bring(patterns.unknown(rand)); },
    down(lean) { chosen = main.byKey ? cursor ?? dots[27] : pointed(lean)[1]; glow((d) => d === chosen); },
    up() {
      if (chosen === undefined) return;
      glow(() => false); if (told.length > 0) gaps.push(idle); idle = 0; shown = false;
      chosen.wants = chosen.wants === 1 ? -1 : 1;
      if (!told.includes(chosen)) told.push(chosen);
      due = Math.min(2016, 2009 + Math.floor(told.length / 2)); if (told.length > 2) tell(year, "");
    },
    arrow([x, y]) {
      const from = cursor ?? dots[27];
      const there = dots.filter((d) => d !== from && (d.at[0] - from.at[0]) * x + (d.at[1] - from.at[1]) * y > 0.7 * Math.hypot(d.at[0] - from.at[0], d.at[1] - from.at[1]));
      if (there.length > 0) cursor = there.reduce((a, b) => (Math.hypot(b.at[0] - from.at[0], b.at[1] - from.at[1]) < Math.hypot(a.at[0] - from.at[0], a.at[1] - from.at[1]) ? b : a));
      glow((d) => d === cursor);
      return true;
    },
    frame(dt) {
      const busy = settling > 0 || told.some(({ at, wants }) => machine.out(at) * wants < 0.35);
      if (busy) { for (let i = 0; i < 2; i++) machine.learn(dots.map((d) => (told.includes(d) ? d : { at: d.at, ...UNTOLD })), 0.012); settling -= 2; move(); }
      // Then it leans over to show you what you made, and moves on if you leave it at that.
      if (told.length > 0 && !main.held && !looking() && (idle += dt) > stopped()) { if (shown) next(); else { shown = true; idle -= 1.6; swing(1.1); } }
      return busy || told.length > 0;
    } };

  // ---- The board stiffens and becomes the table, and one dot is the ball.

  const LONG = 3.4;
  let tabled = 0, kept;
  const table = { year: 2016, words: "", begin() {
      const near = (d) => Math.hypot(...d.at) + (d.wants === 1 ? 0 : 9);
      kept = dots.reduce((a, b) => (near(b) < near(a) ? b : a)); kept.wants = 1; settle();
      leaving.push(...dots.filter((d) => d !== kept)); leaving.forEach((d) => { d.size.x += 3 * rand(); }); dots = [kept]; stale = false; row = 0; aim.fill(0);
    },
    down() {}, up() {},
    frame(dt) { tabled = Math.min(1, tabled + dt / (still.matches ? 0.6 : LONG)); if (tabled === 1) done(); return true; } };

  const eras = [flat, winter,
    curled(1986, patterns.four, 2, 0.0045, false, "Now each press corrects every part of it at once."),
    curled(1989, patterns.ring, 6, 0.006, false), curled(1993, patterns.spirals, 14, 0.007, false), curled(1998, patterns.four, 60, 0.007, true), curled(2004, patterns.ring, Infinity, 0.006, true),
    labels, table].slice(from);
  let at = from - 1;
  next();

  function picture() {
    const t = ease(tabled), big = lerp(1, 1 / DOT, ease(Math.min(1, tabled * 1.15))), gone = ease(Math.min(1, tabled * 1.6)), centre = kept === undefined ? [0, 0] : kept.at.map((v) => v * HALF * ease(Math.min(1, tabled * 1.6)));
    const solids = [], place = ([x, y]) => [(x * HALF - centre[0]) * big, heightAt([x, y]) * big, (y * HALF - centre[1]) * big];
    for (const d of [...dots, ...leaving]) {
      const size = Math.max(0, Math.min(1.7, d.size.x)) * DOT * (d === kept ? big : 1);
      if (d.wait > 0 || size === 0) continue;
      const at = place(d.at), ink = INK[d.wants];
      at[1] += lerp(0.25 * size, size, d === kept ? t : 0) + 0.12 * d.lit;
      dot(solids, at, size, d.lit > 0.01 ? ink.map((v, i) => (i < 3 ? v * (1 + 0.35 * d.lit) + 0.06 * d.lit : v)) : ink);
    }
    return {
      solids, seat: t, time, cold, floorAt: -DEEP * big, ball: kept === undefined || solids.length === 0 ? undefined : solids.slice(0, 4),
      sun: { at: [0, lerp(0, 1, t), lerp(0, 2.5, t)], reach: lerp(6.2, 10.5, t) },
      board: { at: [-centre[0] * big, 0, -centre[1] * big], half: HALF * big * lerp(1, 4, t), heights: high, rise: big },
      water: gone < 1 ? [HALF + 0.3 + 30 * gone, DEEP, 1 - gone, wave] : undefined,
    };
  }

  return {
    save: () => ({ board: Math.min(at, 7) }),
    down(key, lean) { if (key === main) era.down(lean); },
    slip() { glow(() => false); },
    up(key) { if (key === main) era.up(); },
    arrow: (by) => era.arrow?.(by) ?? false,
    frame(dt) {
      time += dt;
      if (year < due && (turned += dt) > 0.09) { turned = 0; tell(year + 1); }
      let moving = drift(dt);
      moving = era.frame(dt) || moving;
      moving = look() || moving;
      moving = follow(dt) || moving;
      if (era === flat && presses === 0) { ask(dt); moving = true; }
      draw(main, picture());
      return moving || year < due;
    },
  };
}
