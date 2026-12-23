import { give, view } from "./stage.js";
import { boards } from "./boards.js";
import { hands } from "./hands.js";
import { newField } from "./field.js";
import { say, setDate, whatIsLeft } from "./calendar.js";
import { mute, muted } from "./sound.js";

const sound = document.querySelector("#mute");
sound.addEventListener("click", () => { mute(!muted); sound.setAttribute("aria-pressed", String(!muted)); });

// ---- The two halves, and the field, which you can go back from to teach some more.

let act;
const play = (next) => give(act = next);
const teach = (from) => play(hands(say, from, (key, learner, field) => {
  const left = whatIsLeft();
  play(field.act(key, (t) => setDate(left * (1 - t) ** 3), () => teach({ learner })));
}));

// ---- Leave, and you come back to where you were. Once you've seen the end, it starts again.

const KEPT = "march-of-mind";
const keep = () => { const saved = act?.save?.(); if (saved === undefined) localStorage.removeItem(KEPT); else localStorage.setItem(KEPT, JSON.stringify(saved)); };
document.addEventListener("visibilitychange", () => { if (document.hidden) keep(); });
addEventListener("pagehide", keep);

if (view === undefined) document.body.classList.add("lost");
else {
  const { board = 0, taught } = JSON.parse(localStorage.getItem(KEPT) ?? "{}");
  if (taught !== undefined) teach(taught); else play(boards(say, board, () => teach({})));
}
