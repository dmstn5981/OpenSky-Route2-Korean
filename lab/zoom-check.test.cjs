"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { parse, requestFor, deliver } = require("../core/decision.cjs");
const { View, validRegion } = require("../upstream-0.9.11/app/zoom");
const crop = (x, y, add = {}) =>
  JSON.stringify({ action: "zoom", x, y, effect: "none", ...add });
test("point based inspection fits every corner and never becomes input", () => {
  for (const x of [0, 1, 400, 500, 997, 1000])
    for (const y of [0, 1, 300, 500, 900, 1000]) {
      const { steps, summary } = parse(crop(x, y));
      assert.equal(steps.length, 1);
      const [r] = steps;
      assert(validRegion(r));
      assert.equal(r.action, "zoom");
      assert.equal(r.effect, "none");
      assert(r.x <= x && r.x + r.w >= x && r.y <= y && r.y + r.h >= y);
      assert.equal(summary.x, x);
      assert.equal(summary.y, y);
    }
});
test("old invalid top left boxes and side effects stay invalid", () => {
  for (const raw of [
    crop(70, 300, { w: 930, h: 260 }),
    crop(210, 200, { w: 50 }),
    crop(0, 0, { effect: "pay" }),
    crop(1001, 20),
    crop(1, 8.2),
  ])
    assert.throws(() => parse(raw));
});
test("same zoom authority cannot be spent twice or after a changed observation", () => {
  const d = parse(crop(500, 500));
  const p = {
    actions: ["zoom", "click"],
    canZoom: true,
    detail: false,
    sent: [],
    ids: [],
    frame: "same",
    chain: "A",
  };
  const m = deliver(p, d, () => {});
  assert.equal(m.tool_calls[0].function.name, "desktop");
  assert.throws(() => deliver({ ...p, canZoom: false }, d, () => {}));
  assert.throws(() =>
    deliver({ ...p, sent: [{ ...d.summary, frame: p.frame }] }, d, () => {}),
  );
});
test("unmodified view maps a center point into a cropped window; no input during zoom", async () => {
  let dispatched = 0,
    sent;
  const pic = "data:image/jpeg;base64,AQID";
  const v = new View({
    frame: async () => pic,
    act: (s) => {
      sent = s;
      dispatched++;
    },
    zoom: async (box) => ({
      region: box,
      image: "data:image/jpeg;base64,BAUG",
      frame: pic,
      bounds: { width: 2000, height: 1000 },
    }),
  });
  await v.read(() => true);
  const { box } = v.resolve(parse(crop(800, 810)).steps);
  await v.read(() => true, box);
  assert.equal(dispatched, 0);
  assert.throws(() => v.resolve(parse(crop(5, 6)).steps));
  const next = v.resolve([{ action: "click", x: 500, y: 500, effect: "none" }]);
  await v.act(next.steps);
  assert.equal(dispatched, 1);
  assert.equal(sent[0].x, box.x + box.w / 2);
  assert.equal(sent[0].y, box.y + box.h / 2);
});
