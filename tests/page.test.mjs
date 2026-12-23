// Plays the real page, by touch, in the shared Edge.
import assert from "node:assert/strict";
import { test } from "node:test";
import { phone } from "./edge.mjs";

function play(name, kept, sitting) {
  test(name, async () => {
    const page = await phone(kept);
    try { await sitting(page); assert.deepEqual(page.errors, []); } finally { await page.close(); }
  });
}
const year = async (page) => Number((await page.see()).date.slice(-4));
const press = async (page, i = 0) => { const { keys } = await page.see(); await page.tap(keys[Math.min(i, keys.length - 1)]); };

play("pressing alone gets you from 1958 to the labelling years, and it keeps your place", undefined, async (page) => {
  assert.equal(await year(page), 1958);
  await page.until("1960", async () => { await press(page); await page.wait(700); return await year(page) === 1960; }, 40);
  // The board can't be done, and the years wait for you to see that.
  await page.wait(5000);
  assert.equal(await year(page), 1960);
  await page.reload();
  assert.equal(await year(page), 1960);
  await page.until("2009", async () => { await press(page); await page.wait(700); return await year(page) === 2009; }, 90);
});

play("a dot is what you say it is, one dot is not enough, and then the hands wait to be seen", { board: 7 }, async (page) => {
  const { keys: [key] } = await page.see(), apart = key.width * 0.1046, dot = (across, down) => page.tap({ x: key.x + (across - 3.5) * apart, y: key.y + (down - 3.5) * apart });
  await page.wait(2800);
  const before = await page.picture();
  for (let i = 0; i < 8; i++) { await dot(3, 3); await page.wait(250); }
  assert.notEqual(await page.picture(), before);
  await page.wait(4000);
  assert.equal(await year(page), 2009);
  for (let i = 0; i < 14; i++) { await dot(1 + i % 6, 1 + 4 * Math.floor(i / 6) % 7); await page.wait(350); }
  await page.until("two hands", async () => (await page.see()).keys.length === 2, 40);
  assert.equal((await page.see()).words, "Tap the better one.");
  // Taps meant for the dots say nothing about the hands, for as long as they keep coming.
  for (let i = 0; i < 4; i++) { await press(page); await page.wait(900); }
  const first = await page.picture();
  for (let i = 0; i < 3; i++) { await press(page); await page.wait(900); }
  assert.equal(await page.picture(), first);
  await page.wait(700);
  await press(page); await page.wait(1500);
  assert.notEqual(await page.picture(), first);
});

play("a hand that comes alone waits until it is pressed, the second time too", { taught: { taps: 9, lifts: 1, left: 0.5 } }, async (page) => {
  const alone = async () => { await page.wait(1800); return (await page.see()).keys.length === 1; };
  await page.wait(4500);
  await page.until("alone", async () => { await press(page); return alone(); }, 30);
  await page.wait(40000);
  const { keys } = await page.see(), waiting = await page.picture(keys[0].name === "The first hand" ? 0 : 1);
  assert.equal(keys.length, 1);
  await press(page); await page.wait(2500);
  assert.notEqual(await page.picture(keys[0].name === "The first hand" ? 0 : 1), waiting);
});

play("a drag turns the hands without choosing, and teaching them ends with all of them, today", { taught: { taps: 0, lifts: 0, left: 1 } }, async (page) => {
  await page.wait(2500);
  const { keys: [key] } = await page.see(), front = await page.picture();
  await page.drag(key, 150);
  await page.wait(300);
  assert.notEqual(await page.picture(), front);
  await page.lift(); await page.wait(4500);
  assert.equal(await page.picture(), front);

  const all = async () => (await page.see()).keys.some(({ name }) => name === "All the hands");
  await page.until("all the hands", async () => { if (!await all()) await press(page, Math.round(Math.random())); await page.wait(1200); return all(); }, 75);
  const today = String(new Date().getFullYear());
  await page.until("today", async () => (await page.see()).words !== "", 15);
  const { date, words } = await page.see();
  assert.ok(date.includes(today), date);
  await page.wait(1100);
  assert.notEqual((await page.see()).words, words);
});
