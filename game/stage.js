// The two big keys, the finger on them, and the view that finger turns. What the keys show and do is up to whoever has the stage.
import { newView } from "./view.js";
import { play, wakeSound } from "./sound.js";

export const still = matchMedia("(prefers-reduced-motion: reduce)");

// A spring pulls x to its rest. Steps are small enough to stay steady when a frame is late.
export function spring(s, rest, stiff, damp, dt) {
  for (let left = dt; left > 0; left -= 0.004) {
    const h = Math.min(left, 0.004);
    s.speed += (-stiff * (s.x - rest) - damp * s.speed) * h; s.x += s.speed * h;
  }
  if (Math.abs(s.x - rest) < 1e-3 && Math.abs(s.speed) < 1e-2) { s.x = rest; s.speed = 0; return false; }
  return true;
}
// None, if the browser has no WebGL 2.
export const view = newView(wake);
const sprung = (x) => ({ x, speed: 0 });

export const keys = [...document.querySelectorAll(".key")].map((button, i) => ({
  button, cap: button.querySelector(".cap"), canvas: button.querySelector("canvas"), press: sprung(0), asks: 0, room: sprung(1 - i), wants: 1 - i, lean: [0, 0], held: false, gone: false,
}));
export const turn = { x: 0, speed: 0 }, tip = { x: 0, speed: 0 };
export const draw = (key, scene) => view.draw(key.canvas, scene, turn.x, tip.x);

// Who has the stage: { down(key, lean), up(key), slip(key), frame(dt), and perhaps arrow([x, y]) }, where frame says whether anything still moves.
let act;
export function give(next) { act = next; wake(); }

// ---- Pressing. A finger that slips turns the view instead, from its first pixel.

const PER_PIXEL = 0.0075, SLIP = 8, TIP = [-0.2, 1.15];
let finger, seen = 0, quiet = 0, pause;
// After a change of scene, a press only moves the key, until there's been time to look and your thumb has paused.
export function hush(long, thumb = 0.6) { quiet = long; pause = thumb; for (const key of keys) key.heard = false; }
function press(key, lean, byKey = false) {
  play("down"); wake();
  key.held = true; key.lean = lean; key.byKey = byKey; key.heard = quiet <= 0;
  if (key.heard) act.down(key, lean); else quiet = Math.max(quiet, pause);
}
function release(key) {
  key.held = false;
  key.press.speed = Math.max(key.press.speed, still.matches ? 0 : 14);
  play("up"); navigator.vibrate?.(9); wake();
  if (key.heard) act.up(key);
}
function slip(key) { key.held = false; if (key.heard) act.slip(key); }
// A press that nobody makes: the key goes down on its own, and comes up so many seconds later.
export function tap(key, long) { press(key, [0, 0]); key.left = long; }
// Asks for your thumb: the key goes half way down by itself, slowly, and comes back.
export function nudge(key) { key.asks = 0.5; key.lean = [0, 0]; }

addEventListener("pointerdown", (e) => {
  if (finger !== undefined || e.button !== 0) return;
  const key = keys.find((k) => k.button.contains(e.target));
  if (key === undefined && e.target.closest("button, a") !== null) return;
  finger = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, turn: turn.x, tip: tip.x, key };
  document.body.setPointerCapture(e.pointerId);
  if (key === undefined) return;
  const box = key.button.getBoundingClientRect();
  wakeSound();
  press(key, [(e.clientX - box.left) / box.width - 0.5, (e.clientY - box.top) / box.height - 0.5]);
});
addEventListener("pointermove", (e) => {
  if (finger?.id !== e.pointerId) return;
  const x = e.clientX - finger.x, y = e.clientY - finger.y;
  finger.turn -= x * PER_PIXEL; finger.tip = Math.min(TIP[1], Math.max(TIP[0], finger.tip + y * PER_PIXEL * 0.7));
  finger.x = e.clientX; finger.y = e.clientY; finger.far += Math.hypot(x, y);
  if (finger.key?.held && finger.far > SLIP) slip(finger.key);
  document.body.classList.toggle("turning", finger.far > SLIP);
  wake();
});
function letGo(e) {
  if (finger?.id !== e.pointerId) return;
  const { key, far } = finger;
  finger = undefined;
  document.body.classList.remove("turning");
  turn.x -= 2 * Math.PI * Math.round(turn.x / (2 * Math.PI));
  if (far > SLIP) seen = LINGER;
  if (key?.held) { if (e.type === "pointerup") release(key); else slip(key); }
  wake();
}
addEventListener("pointerup", letGo);
addEventListener("pointercancel", letGo);
addEventListener("contextmenu", (e) => e.preventDefault());

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }, arrows = new Set();
addEventListener("keydown", (e) => {
  if (e.key in ARROWS) { e.preventDefault(); if (!act.arrow?.(ARROWS[e.key])) arrows.add(e.key); wake(); return; }
  const key = keys.find((k) => k.button === document.activeElement);
  if (key === undefined || (e.key !== "Enter" && e.key !== " ")) return;
  e.preventDefault();
  if (!e.repeat && !key.held) { wakeSound(); press(key, [0, 0], true); }
});
addEventListener("keyup", (e) => {
  arrows.delete(e.key);
  const key = keys.find((k) => k.button === document.activeElement);
  if (key?.held && finger === undefined && (e.key === "Enter" || e.key === " ")) release(key);
});
addEventListener("blur", () => { arrows.clear(); for (const key of keys) if (key.held) slip(key); });

// ---- The view stays a moment where you left it, so you can press what you saw, then settles back into your seat.

const LINGER = 1.6;
let swung;
// Turns the view once on its own, slowly, and back. A finger can catch it on the way.
export function swing(to, left = 2.6) { swung = { to, left }; if (still.matches) turn.x = to; wake(); }
export const settle = () => { seen = 0; };
export const looking = () => finger !== undefined || arrows.size > 0 || seen > 0 || swung !== undefined;
function look(dt) {
  if (finger !== undefined && finger.far < SLIP / 2 && swung !== undefined) { finger.turn = turn.x; finger.tip = tip.x; } // Only pressing.
  else if (finger !== undefined || arrows.size > 0) {
    swung = undefined;
    let to = [turn.x, tip.x], follow = 1 - Math.exp(-dt * 28);
    if (finger !== undefined) to = [finger.turn, finger.tip];
    if (arrows.size > 0) { follow = 1; seen = LINGER; for (const a of arrows) { to[0] += ARROWS[a][0] * 1.8 * dt; to[1] = Math.min(TIP[1], Math.max(TIP[0], to[1] + ARROWS[a][1] * 1.2 * dt)); } }
    turn.speed = tip.speed = 0; turn.x += (to[0] - turn.x) * follow; tip.x += (to[1] - tip.x) * follow;
    return arrows.size > 0 || Math.abs(to[0] - turn.x) + Math.abs(to[1] - tip.x) > 1e-3;
  }
  if (swung !== undefined) {
    spring(turn, swung.to, 5, 4.2, dt); swung.left -= dt;
    if (swung.left < 0) swung = undefined;
    return true;
  }
  if (seen > 0) { seen -= dt; return true; }
  const a = spring(turn, 0, 16, 7.6, dt), b = spring(tip, 0, 16, 7.6, dt);
  return a || b;
}

// ---- Every frame, for as long as anything moves.

let running = false, before = 0;
export function wake() {
  if (running || act === undefined) return;
  running = true; before = performance.now();
  requestAnimationFrame(frame);
}
function frame(now) {
  document.body.classList.toggle("lost", view.lost);
  if (view.lost) { running = false; return; }
  const dt = Math.min(0.05, Math.max(0, (now - before) / 1000));
  before = now;
  let moving = look(dt) || quiet > 0;
  quiet -= dt;
  for (const key of keys) {
    if (key.left > 0 && (key.left -= dt) <= 0 && key.held && finger?.key !== key) release(key);
    const { press, room, cap, button, lean: [lx, ly] } = key;
    const asks = !key.held && key.asks > 0 && (key.asks -= dt) > 0;
    moving = spring(press, key.held ? 0.85 : asks ? 0.42 : 0, key.held ? 1500 : asks ? 160 : 520, key.held ? 60 : asks ? 25 : still.matches ? 46 : 13, dt) || asks || moving;
    moving = spring(room, key.wants, 90, 19, dt) || moving;
    if (key.wants === 0 && document.activeElement === button) keys.find((k) => k !== key).button.focus();
    const { x } = press;
    button.style.flexGrow = Math.max(0, room.x).toFixed(4);
    button.style.visibility = room.x > 0.01 ? "visible" : "hidden";
    cap.style.transform = `translateY(${(x * 13).toFixed(2)}px) scale(${(1 - x * 0.012).toFixed(4)}) rotateX(${(-ly * x * 5).toFixed(2)}deg) rotateY(${(lx * x * 5).toFixed(2)}deg)`;
    cap.style.boxShadow = `0 ${Math.max(0, 14 - x * 13).toFixed(1)}px 0 var(--edge)`;
  }
  document.body.style.setProperty("--two", Math.min(keys[0].room.x, keys[1].room.x).toFixed(4));
  moving = act.frame(dt) || moving;
  if (moving) requestAnimationFrame(frame); else running = false;
}
const sizes = new ResizeObserver((all) => {
  const sharp = Math.min(2, devicePixelRatio);
  for (const { target, contentRect: { width, height } } of all) { target.width = Math.round(width * sharp); target.height = Math.round(height * sharp); }
  if (act !== undefined && !view.lost) act.frame(0); // A canvas that changes size goes blank.
  wake();
});
for (const { canvas } of keys) sizes.observe(canvas);
