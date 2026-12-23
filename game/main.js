import { give } from "./stage.js";
import { boards } from "./boards.js";
import { hands } from "./hands.js";
import { mute, muted } from "./sound.js";

const when = document.querySelector("#when"), says = document.querySelector("#says"), sound = document.querySelector("#mute");
function say(year, words) {
  when.textContent = year;
  says.parentElement.classList.toggle("quiet", words === "");
  if (words !== "") says.textContent = words;
}
sound.addEventListener("click", () => { mute(!muted); sound.setAttribute("aria-pressed", String(!muted)); });

if (location.hash === "#hands") give(hands(say)); else give(boards(say, () => give(hands(say))));
