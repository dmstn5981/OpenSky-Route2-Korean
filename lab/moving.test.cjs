"use strict";
// Screens that keep moving. No window, no input device.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { Guard } = require("../keyboard0914/app/controls/guard");
// `same` says which comparison holds: the wide patch, or only the thing itself.
function make({ core = true, ink = true, letter = false, window = "w" } = {}) {
  const log = [];
  const guard = new Guard({
    access: { close() {}, async run() { return true; } },
    inFront: () => "w", front: () => ({ id: "app" }), clicks: () => 0, strokes: () => 0,
    bounds: () => ({ x: 0, y: 0, width: 1000, height: 650 }),
    patchMatches: (a, b, step, area) => { log.push(area ?? null); return a === b || (!!area && core); },
    letterChanged: () => letter, inked: () => ink,
    read: async () => "now", delay: async () => {},
  });
  guard.observation = { frame: "then", focus: { window: "w" } };
  guard.focused = async () => ({ window });
  return { guard, log };
}
const click = { action: "click", x: 400, y: 500, effect: "none" };
test("a button that is still there is pressed although its surroundings move", async () => {
  const { guard, log } = make();
  assert.equal(await guard.keeps("then", "now", click, true), true);
  assert.deepEqual(log.at(-1), { x: 366, y: 483, w: 68, h: 34 });
});
test("nothing is pressed when the thing itself changed, is blank, or reads differently", async () => {
  for (const o of [{ core: false }, { ink: false }, { letter: true }])
    assert.equal(await make(o).guard.keeps("then", "now", click, true), false);
});
test("a step with consequences, a switch or a text box keeps the wider comparison", async () => {
  const { guard } = make();
  assert.equal(await guard.keeps("then", "now", { ...click, effect: "send" }, true), false);
  assert.equal(await guard.keeps("then", "now", click, false), false);
  assert.equal(await make({ core: false }).guard.keeps("then", "now", { action: "type", effect: "none" }, true, { x: 1, y: 1, w: 9, h: 9 }, true), false);
});
test("the wheel and the keys need the same window, not a still screen", async () => {
  const scroll = { action: "scroll", x: 500, y: 500, dy: 400, effect: "none" };
  assert.equal(await make().guard.keeps("then", "now", scroll, true), true);
  assert.equal(await make({ window: "other" }).guard.keeps("then", "now", scroll, true), false);
  const key = { action: "press", text: "enter", effect: "none" };
  assert.equal(await make().guard.keeps("then", "now", key, true, null, true), true);
  assert.equal(await make().guard.keeps("then", "now", key, true, null, false), false);
});
test("a core at the edge of the screen stays inside it", async () => {
  const { guard, log } = make();
  await guard.keeps("then", "now", { ...click, x: 5, y: 995 }, true);
  assert.deepEqual(log.at(-1), { x: 0, y: 978, w: 39, h: 22 });
});
test("a control without a name goes through both checks while its surroundings move", async () => {
  let n = 0;
  const guard = new Guard({
    access: { close() {}, async run(m) { return m === "snapshot" ? { window: "w", controls: [] } : true; }, async focus() { return { window: "w" }; } },
    inFront: () => "w", front: () => ({ id: "app" }), clicks: () => 0, strokes: () => 0, reviewMode: () => "matters",
    bounds: () => ({ x: 0, y: 0, width: 1000, height: 650 }), approve: async () => { throw Error("must not ask"); },
    patchMatches: (a, b, step, area) => a === b || !!area, inked: () => true,
    read: async () => "frame " + ++n, delay: async () => {},
  });
  await guard.observe("frame 0");
  const before = await guard.before(click, () => {});
  assert.equal(before.plain, true);
  await guard.recheck(before, click);
});
test("after three misses in a row the model is told to take another way", () => {
  const { guard } = make(); const miss = () => guard.goOn(Error("Paused · The target changed. Ask again."), false);
  assert.doesNotMatch(miss(), /another way/); assert.doesNotMatch(miss(), /another way/); assert.match(miss(), /3 times in a row, so take another way/);
  assert.match(miss(), /^Input was withheld\. Nothing ran/);
});
