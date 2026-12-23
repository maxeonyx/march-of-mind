// A phone in the shared Edge: serves the game, opens it in a context of its own, and touches it.
import { readFile } from "node:fs/promises";
import http from "node:http";

const EDGE = process.env.EDGE ?? "http://127.0.0.1:9226";
const GAME = new URL("../game/", import.meta.url), TYPES = { html: "text/html", js: "text/javascript", css: "text/css" };

const serve = () => new Promise((done) => {
  const server = http.createServer(async (request, response) => {
    const name = new URL(request.url, "http://game").pathname.slice(1) || "index.html";
    try {
      const body = await readFile(new URL(name, GAME));
      response.writeHead(200, { "Content-Type": TYPES[name.split(".").pop()] }).end(body);
    } catch { response.writeHead(404).end(); }
  });
  server.listen(0, "127.0.0.1", () => done(server));
});

export async function phone(kept) {
  const server = await serve(), home = `http://localhost:${server.address().port}/`;
  const { webSocketDebuggerUrl } = await (await fetch(`${EDGE}/json/version`)).json();
  const socket = new WebSocket(webSocketDebuggerUrl.replace(/\/\/[^/]+/, EDGE.slice(5)));
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  const waiting = new Map(), errors = [];
  let id = 0;
  socket.onmessage = ({ data }) => {
    const { id: of, result, error, method, params } = JSON.parse(data);
    if (of !== undefined) { const { done, fail } = waiting.get(of); waiting.delete(of); if (error) fail(new Error(error.message)); else done(result); }
    else if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  };
  const ask = (method, params = {}, sessionId) => new Promise((done, fail) => { waiting.set(++id, { done, fail }); socket.send(JSON.stringify({ id, method, params, sessionId })); });
  const { browserContextId } = await ask("Target.createBrowserContext");
  const { targetId } = await ask("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await ask("Target.attachToTarget", { targetId, flatten: true }), page = (method, params) => ask(method, params, sessionId);
  await page("Runtime.enable"); await page("Page.enable");
  await page("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page("Emulation.setTouchEmulationEnabled", { enabled: true });

  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  async function run(expression) {
    const { result, exceptionDetails } = await page("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
    return result.value;
  }
  async function until(what, isSo, seconds) {
    for (const end = Date.now() + 1000 * seconds; Date.now() < end; await wait(100)) if (await isSo()) return;
    throw new Error(`${seconds} s, and still not ${what}: ${JSON.stringify(await see())}`);
  }
  // What someone would see: the date, the words, and the keys.
  const see = async () => JSON.parse(await run(`JSON.stringify({
    date: document.querySelector("#when").textContent,
    words: document.querySelector("#top").classList.contains("quiet") ? "" : document.querySelector("#says").textContent,
    keys: [...document.querySelectorAll(".key")].map((key) => { const { x, y, width, height } = key.getBoundingClientRect(); return { name: key.ariaLabel, x: x + width / 2, y: y + height / 2, width, height, shown: getComputedStyle(key).visibility === "visible" && height > 60 }; }).filter((key) => key.shown),
  })`));
  const touch = (type, points) => page("Input.dispatchTouchEvent", { type, touchPoints: points });
  const go = async (to) => { await page("Page.navigate", { url: to }); await wait(300); };
  if (kept !== undefined) { await go(`${home}look.css`); await run(`localStorage.setItem("march-of-mind", ${JSON.stringify(JSON.stringify(kept))})`); }
  await go(home);
  await until("open", async () => (await see()).date !== "", 10);

  return {
    see, wait, until, errors,
    picture: (i = 0) => run(`document.querySelectorAll("canvas")[${i}].toDataURL()`),
    reload: async () => { await go(`${home}look.css`); await go(home); await until("open", async () => (await see()).date !== "", 10); },
    async tap({ x, y }, ms = 100) { await touch("touchStart", [{ x, y }]); await wait(ms); await touch("touchEnd", []); },
    async drag({ x, y }, far) { await touch("touchStart", [{ x, y }]); for (let i = 1; i <= 10; i++) { await touch("touchMove", [{ x: x + far * i / 10, y }]); await wait(16); } },
    lift: () => touch("touchEnd", []),
    async close() { await ask("Target.disposeBrowserContext", { browserContextId }); socket.close(); server.close(); server.closeAllConnections(); },
  };
}
