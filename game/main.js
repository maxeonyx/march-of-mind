import { give } from "./stage.js";
import { hands } from "./hands.js";
import { mute, muted } from "./sound.js";

const says = document.querySelector("#says"), sound = document.querySelector("#mute");
function say(words) { says.style.opacity = words === "" ? 0 : 1; if (words !== "") says.textContent = words; }
sound.addEventListener("click", () => { mute(!muted); sound.setAttribute("aria-pressed", String(!muted)); });

give(hands(say));
