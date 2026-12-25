// Tests marked "skip" need pictures or a build of the developer that are not published.
"use strict";
// The new page reader on stored pictures. Local program only, no capture.
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { viewReader } = require("../core/view.cjs");
const { env } = require("../core/runtime.cjs");
const { cells } = require("../core/progress.cjs");
const picture = (id) =>
  "data:image/jpeg;base64," +
  fs
    .readFileSync(path.join(__dirname, "..", "results", "read-fixtures", id + ".jpg"))
    .toString("base64");
const skip = process.platform !== "win32";
test.skip("cancelled pictures never leak into the next answer, order is kept", { skip }, async () => {
  const r = viewReader(env());
  try {
    await r.warm();
    const a = picture("c2-preview"),
      b = picture("b5-train");
    const c = new AbortController();
    const first = r.look(a, c.signal),
      second = r.look(b);
    c.abort();
    assert.equal(await first.text, "");
    const words = await second.text;
    assert.match(words.words, /청솔역/);
    assert.doesNotMatch(words.words, /물안개/);
    assert.throws(() => r.look(a, c.signal));
    const bad = r.look("data:image/jpeg;base64,AQID");
    assert.equal(await bad.grid, null);
    const empty = await bad.text;
    assert(!empty || !empty.words);
    assert.match((await r.look(a).text).words, /물안개가 걷히는/);
    assert.equal(await r.look("file:///x").text, "");
  } finally {
    r.close();
  }
  assert.equal(await r.look(picture("b5-train")).text, "");
});
test.skip("the picture value comes first and tells the same picture from another", { skip }, async () => {
  const r = viewReader(env());
  try {
    const order = [];
    const one = r.look(picture("c2-preview"));
    one.grid.then(() => order.push("grid"));
    one.text.then(() => order.push("text"));
    await one.text;
    assert.deepEqual(order, ["grid", "text"]);
    const g = await one.grid;
    assert.equal(cells(g, await r.look(picture("c2-preview")).grid), 0);
    assert(cells(g, await r.look(picture("b5-train")).grid) > 0.02);
  } finally {
    r.close();
  }
});
