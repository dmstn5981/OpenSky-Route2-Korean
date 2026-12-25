"use strict";
// Where the first new picture after an input usually was the last one, it is sent ahead at once. No window, no input device.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { Guard } = require("../keyboard0914/app/controls/guard");
function make() {
  const ahead = [];
  let list = [];
  const guard = new Guard({
    access: { close() {}, async run() { return true; } },
    inFront: () => "w", front: () => ({ id: "app" }), clicks: () => 0, strokes: () => 0,
    bounds: () => ({ x: 0, y: 0, width: 1000, height: 650 }),
    patchMatches: (a, b) => a === b, letterChanged: () => false, inked: () => true,
    read: async () => { reads.push(list[0]); return list.length > 1 ? list.shift() : list[0]; },
    delay: async () => {}, glimpse: (f) => ahead.push([f, reads.length]),
  });
  const reads = [];
  guard.focused = async () => ({ window: "w" });
  // One click, and the pictures the screen shows from then on. Tells what went ahead, and after how many pictures.
  const click = async (...frames) => {
    list = frames;
    ahead.length = reads.length = 0;
    guard.observation = { frame: "before", focus: { window: "w" }, map: null };
    await guard.after({ action: "click", x: 400, y: 500, effect: "none" }, null, { arrived: true, settle: true, hand: { at: 0 } });
    return ahead.map((x) => [...x]);
  };
  return { guard, click };
}
test("the first new picture waits for a second one until it was right twice", async () => {
  const { click } = make();
  assert.deepEqual(await click("A"), [["A", 2]]);
  assert.deepEqual(await click("B"), [["B", 2]]);
  assert.deepEqual(await click("C"), [["C", 1]]);
  assert.deepEqual(await click("before", "D"), [["D", 2]]);
});
test("a page that is drawn bit by bit ends it, and the right picture still goes ahead", async () => {
  const { guard, click } = make();
  for (const f of ["A", "B", "C"]) await click(f);
  assert.deepEqual((await click("half", "whole")).map((x) => x[0]), ["half", "whole"]);
  assert.equal(guard.steady.click, 0);
  assert.deepEqual((await click("half 2", "whole 2")).map((x) => x[0]), ["whole 2"]);
});
