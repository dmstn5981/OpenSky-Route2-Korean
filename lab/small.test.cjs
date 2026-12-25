"use strict";
// Small letters near a click, on made-up pictures. No window or input.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { smallChange } = require("../keyboard0914/app/controls/small");
const { Guard } = require("../keyboard0914/app/controls/guard");
const W = 240,
  H = 108;
const picture = (...boxes) => {
  const b = Buffer.alloc(W * H * 4, 255);
  for (const [x, y, w, h, v = 40, dotted] of boxes)
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++)
        if (!dotted || (i + j) % 2) b.fill(v, (j * W + i) * 4, (j * W + i) * 4 + 3);
  return b;
};
const differs = (a, b) => smallChange(a, b, W, H);
test("a changed digit or letter is seen, whichever way it changes", () => {
  const one = picture([118, 50, 2, 9]),
    two = picture([115, 50, 6, 2], [119, 52, 2, 3], [115, 55, 6, 2], [115, 57, 6, 2]);
  assert.equal(differs(one, two), true);
  assert.equal(differs(two, one), true);
});
test("nothing, a caret, an underline, a ring or a faint shade is no change", () => {
  const empty = picture();
  assert.equal(differs(empty, empty), false);
  for (const width of [1, 2, 3]) assert.equal(differs(empty, picture([110, 40, width, 18])), false);
  assert.equal(differs(empty, picture([80, 70, 60, 1])), false);
  assert.equal(differs(empty, picture([80, 70, 60, 2])), false);
  assert.equal(differs(empty, picture([80, 40, 60, 1], [80, 70, 60, 1], [80, 40, 1, 31], [139, 40, 1, 31])), false);
  assert.equal(differs(empty, picture([80, 40, 60, 30, 235])), false);
  assert.equal(differs(empty, picture([10, 10, 2, 2], [60, 80, 3, 1], [200, 30, 2, 3])), false);
});
test("a pointer that arrives or leaves is no change, a letter beside it still is", () => {
  const empty = picture(),
    at = { x: 120, y: 54 };
  const arrow = [120, 54, 12, 19],
    text = [117, 46, 7, 16];
  for (const shape of [arrow, text]) {
    assert.equal(smallChange(empty, picture(shape), W, H, [at]), false);
    assert.equal(smallChange(picture(shape), empty, W, H, [at]), false);
  }
  assert.equal(smallChange(empty, picture(arrow, [100, 50, 9, 8]), W, H, [at]), true);
  // The place of the previous click counts as well, and one outside the picture does no harm.
  const old = { x: 60, y: 54 };
  assert.equal(smallChange(picture([60, 54, 12, 19]), picture(arrow), W, H, [at, old]), false);
  assert.equal(smallChange(empty, picture([100, 50, 9, 8]), W, H, [{ x: -500, y: 900 }]), true);
});
test("pictures of another size are never compared", () => {
  assert.equal(smallChange(Buffer.alloc(16), Buffer.alloc(32), 2, 2), false);
  assert.equal(smallChange(Buffer.alloc(0), Buffer.alloc(0), 0, 0), false);
});
async function press(frames, letterChanged, pointerAt) {
  let n = 0;
  const guard = new Guard({
    access: { close() {}, async run() { return null; }, async focus() { return null; } },
    bounds: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
    read: async () => frames[Math.min(n++, frames.length - 1)],
    patchMatches: () => true,
    letterChanged,
    pointerAt,
    reviewMode: () => "matters",
    delay: async () => {},
  });
  const step = { action: "click", x: 500, y: 500, effect: "none" };
  await guard.observe("old");
  await guard.before(step, () => {});
  const text = await guard.after(step, undefined, { arrived: true, settle: true, hand: { ...guard.hands(), own: {} } });
  return { text, stalled: guard.stalled.length };
}
test("a click that changed one digit may be repeated, a dead or flashing one may not", async () => {
  const seen = (a, b) => b === "new";
  const good = await press(["old", "new"], seen);
  assert.match(good.text, /screen changed/i);
  assert.equal(good.stalled, 0);
  for (const frames of [["old", "same"], ["old", "new", "same"]]) {
    const dead = await press(frames, seen);
    assert.match(dead.text, /No visible change/);
    assert.equal(dead.stalled, 1);
  }
});
test("only a pointer that the person moved is left out of the comparison", async () => {
  const run = async (...places) => {
    let points,
      n = 0;
    await press(["old", "new"], (a, b, step, area, p) => ((points = p), true), () => places[Math.min(n++, places.length - 1)]);
    return points;
  };
  const a = { x: 10, y: 20 },
    b = { x: 500, y: 505 };
  assert.deepEqual(await run(a), []);
  assert.deepEqual(await run(a, b), [a, b]);
  assert.deepEqual(await run(null), []);
  // A pointer that can't be read must never stop a click.
  const text = (await press(["old", "new"], () => true, () => { throw Error("no pointer"); })).text;
  assert.match(text, /screen changed/i);
});
// The same key again and again through the real guard, with the same picture each time or always another one.
async function keysOn(text, times, moves) {
  let n = 0;
  const guard = new Guard({
    access: { close() {}, async run() { return null; }, async focus() { return null; } },
    bounds: () => ({ x: 0, y: 0, width: 1000, height: 1000 }), read: async () => (moves ? "p" + n : "p0"), patchMatches: () => true, reviewMode: () => "matters", delay: async () => {},
  });
  const step = { action: "press", text, effect: "none" }, said = [];
  await guard.observe("p0");
  for (let i = 0; i < times; i++) {
    try { await guard.before(step, () => {}); } catch (e) { said.push("held: " + e.message); break; }
    n++; said.push(await guard.after(step, undefined, { settle: true, hand: { ...guard.hands(), own: {} } }));
    await guard.observe(moves ? "p" + n : "p0");
  }
  return said;
}
test("the app lets a mark that is out of view go on twice, and never ends a series that moves", async () => {
  const dead = await keysOn("tab", 6, false); assert.equal(dead.length, 4); assert.match(dead[0], /may have moved/); assert.match(dead[1], /may have moved/); assert.match(dead[2], /No visible change/); assert.match(dead[3], /held: .*no visible effect/);
  const good = await keysOn("tab", 9, true); assert.equal(good.length, 9); assert(good.every((x) => /screen changed/i.test(x)), good.join("|"));
  const other = await keysOn("pagedown", 4, false); assert.match(other[0], /No visible change/); assert.match(other[1], /held: /);
});
