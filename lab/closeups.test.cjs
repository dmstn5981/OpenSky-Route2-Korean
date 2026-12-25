"use strict";
// A long task may look closely more than three times. The connector keeps the pace. No model or screen.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { View } = require("../keyboard0914/app/zoom");
const pic = (n) => "data:image/jpeg;base64," + Buffer.from("picture-" + String(n).padStart(4, "0")).toString("base64");
test("the fourth close-up of a long task is given like the ones before", async () => {
  let n = 0;
  const view = new View({ frame: async () => pic(n++), act() {}, zoom: async (box) => ({ frame: pic(n++), image: pic(n++), region: { ...box }, bounds: { width: 1000, height: 1000 } }) }), box = { x: 100, y: 100, w: 500, h: 500 };
  for (let i = 0; i < 6; i++) {
    await view.read(() => true);
    assert.deepEqual(view.resolve([{ action: "zoom", ...box, effect: "none" }]).box, box);
    await view.read(() => true, box);
    // A close-up of a close-up is still refused.
    assert.throws(() => view.resolve([{ action: "zoom", ...box, effect: "none" }]), /Invalid region/);
  }
});
