"use strict";
// What only the real screen showed on 2026-12-25: how the app presses a button, takes
// a picture, starts its helper and hears that somebody talks. Everything is made up
// here: no window, input, microphone or program.
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { EventEmitter } = require("node:events");
const app = path.join(__dirname, "../keyboard0914/app");
const { Guard } = require(app + "/controls/guard");
const { Unseen } = require(app + "/pointer");
const { createAdapter } = require(app + "/controls/windows");
const { Speech } = require(app + "/speech");
const rest = (ms) => new Promise((r) => setTimeout(r, ms));

// A button is pressed through Windows, so no pointer ever arrives at it. Nothing changes near it. The letters
// before "|" are the list beside it, the ones behind it the clock.
function pager({ letters = (a, b) => a.split("|")[0] !== b.split("|")[0] } = {}) {
  let frame = "page 1|08:00";
  const said = [];
  const guard = new Guard({
    access: { close() {}, async run() { return null; }, async focus() { return null; } },
    bounds: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
    read: async () => frame,
    patchMatches: () => true,
    letterChanged: (a, b, step, area) => step.action === "wait" && area?.h === 940 && letters(a, b),
    reviewMode: () => "never",
    delay: async () => {},
  });
  const step = { action: "click", x: 402, y: 374, effect: "none" };
  return {
    guard,
    show: (next) => (frame = next),
    async press(then, how = { pressed: true }) {
      guard.saw(frame);
      await guard.observe(frame);
      try { await guard.before(step, () => {}); } catch (e) { said.push(e.message); return e.message; }
      if (then) frame = then;
      const text = await guard.after(step, undefined, { settle: true, hand: { ...guard.hands(), own: {} }, ...how });
      said.push(text);
      return text;
    },
  };
}
test("a button pressed through Windows may turn the list again and again", async () => {
  const p = pager();
  for (const next of ["page 2|08:00", "page 3|08:00", "page 4|08:00"]) assert.match(await p.press(next), /Inspect the new image for effects elsewhere/);
  assert.equal(p.guard.stalled.length, 0);
  assert.equal(p.guard.unverified, false);
});
test("a button that does nothing is still held back, also when only the clock moved", async () => {
  for (const next of [undefined, "page 1|08:01"]) {
    const p = pager();
    assert.match(await p.press(next), /No visible change/);
    assert.match(await p.press(), /no visible effect/);
  }
});
test("a page that turns only after the last look counts as well", async () => {
  const p = pager();
  await p.press();
  p.show("page 2|08:00");
  assert.match(await p.press("page 3|08:00"), /Inspect the new image/);
});
test("without a press through Windows or an arrived pointer nothing is assumed", async () => {
  const p = pager();
  await p.press("page 2|08:00", {});
  assert.equal(p.guard.stalled.length, 1);
});

function overlay({ needed, clock }) {
  const seen = [];
  const win = { isDestroyed: () => false, setOpacity: (v) => seen.push("opacity " + v) };
  const u = new Unseen({ win, needed, showing: () => true, delay: async (ms) => { seen.push("wait " + Math.round(ms / 10) * 10); clock && (clock.t += ms); } });
  return { u, seen };
}
test("where Windows leaves the pointer out of the picture, no picture waits for it", async () => {
  let asked = 0;
  const { u, seen } = overlay({ needed: () => (asked++, false) });
  assert.equal(await u.read(async () => "picture"), "picture");
  assert.equal(await u.read(async () => "again"), "again");
  assert.deepEqual(seen, []);
  assert.equal(asked, 2);
  // It stood on the screen already when it was asked to leave.
  u.starts();
  await u.read(async () => 1);
  assert.deepEqual(seen, ["wait 120"]);
});
test("where Windows can't, it is hidden for the picture as before", async () => {
  for (const needed of [true, () => true]) {
    const { u, seen } = overlay({ needed });
    await u.read(async () => seen.push("picture"));
    assert.deepEqual(seen, ["opacity 0", "wait 120", "picture", "opacity 1"]);
  }
});
test("Windows is asked for every picture, not once before the window was ever shown", () => {
  const main = fs.readFileSync(app + "/main.js", "utf8");
  assert.match(main, /const needed = \(\) => !driver\.leftOut\(overlay\.getNativeWindowHandle\(\)\);/);
  assert.match(main, /if \(!pointing && overlay\.isVisible\(\)\) unseen\?\.starts\(\);\s+pointing = true;\s+overlay\.setContentProtection\(true\);/);
  assert.match(main, /pressed: !!before\.pressed,/);
});

// A helper program that answers a snapshot as soon as it is asked.
function programs() {
  const made = [];
  const start = (file, args) => {
    const child = Object.assign(new EventEmitter(), { args, exitCode: null, signalCode: null, asked: 0, killed: 0, kill() { child.killed++; child.signalCode = "SIGTERM"; } });
    child.stdout = Object.assign(new EventEmitter(), { setEncoding() { return child.stdout; } });
    child.stdin = Object.assign(new EventEmitter(), { write() {}, end() { child.asked++; setImmediate(() => { child.stdout.emit("data", '"ready"\n' + JSON.stringify({ window: "a".repeat(64), controls: [] }) + "\n"); child.exitCode = 0; child.emit("close", 0); }); } });
    made.push(child);
    return child;
  };
  return { made, start };
}
test("a helper is loaded ahead, answers one question and is replaced", async () => {
  const { made, start } = programs(), a = createAdapter(start, { ahead: true });
  assert.ok(await a.snapshot({}));
  assert.deepEqual(made.map((c) => c.args), [[]]);
  await rest(200);
  assert.deepEqual(made.map((c) => c.args), [[], ["ahead"]]);
  assert.equal(made[1].asked, 0);
  assert.ok(await a.snapshot({}));
  assert.equal(made.length, 2);
  assert.equal(made[1].asked, 1);
  await rest(200);
  assert.equal(made.length, 3);
  a.close({ keepWarm: true });
  assert.equal(made[2].killed, 0);
  a.close();
  assert.equal(made[2].killed, 1);
  assert.ok(await a.snapshot({}));
  assert.deepEqual(made[3].args, []);
  a.close();
});
test("a waiting helper that broke is not used, and never ends the app", async () => {
  const { made, start } = programs(), a = createAdapter(start, { ahead: true });
  await a.snapshot({});
  await rest(200);
  for (const from of [made[1], made[1].stdin, made[1].stdout]) from.emit("error", Error("gone"));
  assert.ok(await a.snapshot({}));
  assert.equal(made[1].asked, 0);
  assert.equal(made.length, 3);
  a.close();
});
test("other starters are used as they were, without a copy ahead", async () => {
  const { made, start } = programs(), a = createAdapter(start);
  await a.snapshot({});
  await rest(200);
  assert.equal(made.length, 1);
});

const block = (level) => { const b = Buffer.alloc(640); for (let i = 0; i < 640; i += 2) b.writeInt16LE((i / 2) % 2 ? level : -level, i); return b; };
function talker() {
  const at = [];
  let n = 0;
  const s = new Speech(() => {}, () => {}, () => {}, 16000);
  s.useLocalTranscription(() => new Promise(() => {}), () => {}, () => false, () => at.push(n));
  return { s, at, say: (level, times) => { for (let i = 0; i < times; i++) { n++; s.push(block(level)); } } };
}
test("somebody who talks is noticed after a third of a second, and again at the pause", () => {
  const t = talker();
  t.say(0, 20);
  // Every few blocks a gap of one block, as in ordinary words.
  for (let i = 0; i < 8; i++) { t.say(6000, 5); t.say(0, 1); }
  assert.equal(t.at.length, 1);
  assert(t.at[0] >= 35 && t.at[0] <= 46, String(t.at[0]));
  t.say(0, 6);
  assert.equal(t.at.length, 2);
});
test("a short noise is nobody talking", () => {
  const t = talker();
  t.say(0, 20);
  t.say(6000, 9);
  t.say(0, 70);
  assert.deepEqual(t.at, []);
});
test("the screen is read early only while somebody speaks, and no word of it is needed", () => {
  const main = fs.readFileSync(app + "/main.js", "utf8");
  assert.match(main, /talking: \(\) => void lookEarly\(\),/);
  assert.match(main, /if \(!speaking \|\| peeking \|\|/);
  assert.match(main, /if \(token !== epoch \|\| !speaking\) return;\s+await askTyping\(\);\s+const frame = await media\("frame", \{ early: true,/);
});
