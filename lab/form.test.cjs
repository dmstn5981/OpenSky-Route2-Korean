"use strict";
// Small slips of form in words that start nothing must not cost a whole round. Points, typed words and effects stay strict.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { parse } = require("../core/decision.cjs"), { sessionCounters } = require("../core/counters.cjs");
const p = (o) => parse(JSON.stringify(o)), click = { action: "click", label: "열기", x: 10, y: 20, effect: "none" };
test("a long or broken note is shortened and the step still counts", () => {
  const long = p({ ...click, note: "첫째 요점입니다. ".repeat(90) }); assert(long.summary.note.length <= 700); assert(/다\.$/.test(long.summary.note));
  assert.equal(p({ ...click, note: "한 줄\n두 줄" }).summary.note, "한 줄 두 줄"); assert.throws(() => p({ ...click, note: "a\u202ec" }));
});
test("looking about needs no word on its effect, and too large a step is cut to the limit", () => {
  assert.equal(p({ action: "wait" }).steps[0].effect, "none"); assert.equal(p({ action: "scroll", x: 5, y: 5, dy: 2400 }).steps[0].dy, 1500); assert.equal(p({ action: "scroll", dy: -1900.4 }).steps[0].dy, -1500); assert.throws(() => p({ action: "scroll", dy: 5000 }));
  assert.throws(() => p({ action: "scroll", dy: 0 })); assert.throws(() => p({ action: "scroll", dy: 300, effect: "delete" }));
});
test("a long answer is cut at a sentence, one that carries a point is refused", () => {
  assert.throws(() => p({ action: "result", text: "세 가지입니다.", x: 1, y: 2 })); const t = p({ action: "result", text: "핵심은 이것입니다. ".repeat(200) }).text; assert(t.length <= 1200 && /다\.$/.test(t));
});
test("what is pressed or typed is never repaired", () => {
  for (const bad of [{ ...click, effect: undefined }, { ...click, x: 1001 }, { ...click, x: "10" }, { ...click, label: "가".repeat(200) }, { action: "fill", x: 1, y: 1, text: "가\n나", submit: true, effect: "none" }, { action: "fill", x: 1, y: 1, text: "가", submit: true }, { ...click, target: "a" }]) assert.throws(() => p(bad), JSON.stringify(bad));
});
test("the count names the wrong part only from the fixed list", () => {
  const c = sessionCounters(), add = c.write;
  add({ event: "model", refused: ["invalid"], malformed: ["note", "비밀"], ms: 5 }); const s = JSON.stringify(c.snapshot()); assert.match(s, /"form_note":1/); assert(!s.includes("비밀"));
});
