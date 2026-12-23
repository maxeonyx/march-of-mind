// The date at the top. It runs through the years, slows, reaches today, and from then on it is a clock.
const when = document.querySelector("#when"), says = document.querySelector("#says"), top = when.parentElement;
export function say(year, words) {
  when.textContent = year;
  top.classList.toggle("quiet", words === "");
  if (words !== "") says.textContent = words;
}

const DAY = 86400000, FROM = new Date(2017, 0, 1);
let left = 1; // How much of the way from 2017 to today is still to go.
export const whatIsLeft = () => left;
const words = (options) => { const { format } = new Intl.DateTimeFormat(undefined, options); return (date) => format(date); };
const year = words({ year: "numeric" }), month = words({ month: "short", year: "numeric" }), day = words({ day: "numeric", month: "short", year: "numeric" });
function tick() {
  const now = new Date();
  when.textContent = day(now); says.textContent = now.toLocaleTimeString().replaceAll(" ", "\u00a0");
  setTimeout(tick, 1000 - now.getMilliseconds());
}
export function setDate(to) {
  if (left === 0) return;
  left = to;
  const days = left * (Date.now() - FROM) / DAY, date = new Date(Date.now() - days * DAY);
  if (left === 0) { says.ariaLive = "off"; top.classList.remove("quiet"); tick(); } else when.textContent = (days > 1100 ? year : days > 90 ? month : day)(date);
}
