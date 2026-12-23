"use strict";
// What a close-up shows at a pressed control is kept until something is
// pressed. No model, screen, port or input.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const core = "../core";
const panel = require(core + "/panel.cjs"),
  { refuse } = require(core + "/progress.cjs");
const line = (v, x, y, w = 40, h = 13) => ({ v, x, y, w, h, words: [{ v, l: x - w / 2, w }] });
const words = "금요일 모임 · 자리 배치 · 마이크 점검 · 화면 연결 · 난방 틀기";
const rows = ["자리 배치", "마이크 점검", "화면 연결", "난방 틀기"].map((v, i) => line(v, 190, 204 + 47 * i, 60));
const view = (items, more = {}) => ({ items: [...rows, ...items], frame: "after", words, marks: [], sent: [], context: { goal: "마이크 점검 켜 줘" }, actions: ["click", "zoom"], ...more });
const box = { x: 489, y: 1, w: 500, h: 500 };
const press = (read, row = "마이크 점검", label = "꺼짐") => ({ action: "click", row, label, x: 739, y: 251, effect: "none", frame: "before", words, feedbackInfo: { confirmed: true }, control: { heading: "", ...(read ? { read } : {}) } });
const zoom = (closely) => ({ action: "zoom", effect: "none", words, box, ...(closely ? { closely } : {}) });
// The switch stands in the middle of the close-up, twice as large.
const closeup = (v, sent) => ({ ...view([]), items: [line(v, 500, 500, 80, 26)], words: "", detail: true, sent });
const again = (label = "꺼짐", row = "마이크 점검") => ({ a: "click", summary: { action: "click", row, label, x: 739, y: 251, effect: "none" } });
test("what the close-up shows is told at once and on the next full picture", () => {
  const p = closeup("켜짐", [press("꺼장"), zoom()]);
  panel.watch(p, []);
  assert.deepEqual(p.closely, [{ x: 739, y: 251, read: "켜짐" }]);
  assert.equal(p.context.untrustedChangedControls[0].now, "켜짐");
  // On the full picture the small words are not read at all.
  const q = view([], { sent: [press("꺼장"), zoom(), { action: "wait", effect: "none", words: "", closely: p.closely }] });
  panel.watch(q, []);
  assert.deepEqual(q.context.untrustedChangedControls, [{ item: "마이크 점검", was: "꺼장", now: "켜짐" }]);
  assert.equal(refuse(q, again()), "undo");
});
test("it also holds when the small words could not be read before the press", () => {
  const q = view([], { sent: [press(""), zoom([{ x: 739, y: 251, read: "켜짐" }])] });
  panel.watch(q, []);
  assert.equal(q.context.untrustedChangedControls[0].was, "꺼짐");
  assert.equal(refuse(q, again()), "undo");
});
test("the same words, words of another kind and a later press claim nothing", () => {
  const seen = (read) => [{ x: 739, y: 251, read }];
  for (const [before, sent] of [
    ["the press did nothing", [press("꺼짐"), zoom(seen("꺼짐"))]],
    ["a sign and not a word", [press("", "머그컵", "더하기"), zoom(seen("+"))]],
    ["another press since", [press("꺼짐"), zoom(seen("켜짐")), { ...press("꺼짐", "자리 배치"), y: 204 }]],
  ]) {
    const q = view([], { sent });
    panel.watch(q, []);
    assert.equal(q.context.untrustedChangedControls, undefined, before);
    assert.notEqual(refuse(q, before[0] === "a" && before[2] === "s" ? again("더하기", "머그컵") : again()), "undo", before);
  }
});
test("a row that shows the same as a finished one, and not the same as an open one, is finished", () => {
  const { doneLike } = panel, names = ["자리 배치", "마이크 점검", "화면 연결", "난방 틀기"];
  const items = (...on) => names.flatMap((v, i) => [line(v, 190, 204 + 47 * i, 60), ...(on[i] ? [line(on[i], 739, 204 + 47 * i)] : [])]);
  const ask = (...on) => doneLike(items(...on), "마이크 점검", ["자리 배치"], ["화면 연결", "난방 틀기"]);
  assert.equal(ask("켜짐", "켜짐", "꺼짐", "꺼짐"), true);
  assert.equal(ask("켜짐", "꺼짐", "꺼짐", "꺼짐"), false);
  // One word is not read, all are alike as on another item's page, or no open row is in view: no claim.
  assert.equal(ask("켜짐", "", "꺼짐", "꺼짐"), undefined);
  assert.equal(ask("꺼짐", "꺼짐", "꺼짐", "꺼짐"), undefined);
  assert.equal(doneLike(items("켜짐", "켜짐"), "마이크 점검", ["자리 배치"], []), undefined);
});
test("a close-up of the switches alone is put back beside the names of their rows", () => {
  const names = ["자리 배치", "마이크 점검", "화면 연결"], full = names.map((v, i) => line(v, 190, 204 + 47 * i, 60));
  const seen = [["켜짐", 204], ["켜짐", 251], ["꺼짐", 298]].map(([v, y]) => line(v, 500, (y - 1) * 2, 80, 26));
  const p = { detail: true, items: seen, sent: [{ action: "zoom", box, items: [...full, line("꺼짐", 739, 251)] }] };
  assert.equal(panel.doneLike(panel.whole(p), "마이크 점검", ["자리 배치"], ["화면 연결"]), true);
  assert.equal(panel.whole({ items: full, sent: [] }), full, "a full picture stays as it is");
});
test("a point in a named row that could not be read never goes to the same words in the next row", () => {
  const { aim } = require(core + "/aim.cjs");
  const items = [line("켜침", 739, 250), line("꺼짐", 739, 298)], s = { row: "빵 채우기", label: "꺼짐", x: 739, y: 250 };
  assert.match(aim(view(items), s, "click").off, /"켜침", not "꺼짐"/);
  // Nothing was read at the point either: the model's own point stays.
  assert.equal(aim(view(items.slice(1)), s, "click"), null);
  // A little beside the words in the same line it still goes onto them.
  assert.deepEqual(aim(view(items.slice(1)), { ...s, x: 705, y: 299 }, "click"), { x: 739, y: 298 });
});
