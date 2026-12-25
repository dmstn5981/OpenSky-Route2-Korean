"use strict";
// A list that is turned page by page: the button stays, only the lines beside it change.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { refuse, history, annotate } = require("../core/progress.cjs");
const grid = (share) => {
  const g = Buffer.alloc(2 + 180 * 101, 200);
  g[0] = 180;
  g[1] = 101;
  for (let i = 0; i < 180 * 101 * share; i++) g[2 + i] = 20;
  return g;
};
const page = (n, l) => ["강바람 자전거", "자전거" + n, "한 시간 값입니다.", ...l, "다음 페이지", "이전 화면으로"].join("\n");
const one = page("", ["도시 자전거 4,000원", "산악 자전거 7,000원", "접는 자전거 4,500원"]),
  two = page(" (2쪽)", ["전기 자전거 9,000원", "어린이 자전거 2,500원", "둘이 타는 자전거 8,000원"]);
const p = (label, whole) => ({
  context: { goal: "제일 싼 자전거가 뭐야?", sent: [{ n: 1 }] },
  items: [{ v: label, x: 401, y: 312, w: 30, h: 10 }],
  sent: [{ action: "click", label, x: 401, y: 312, effect: "none", feedbackInfo: {}, frame: "1", grid: grid(0), whole: one, words: one }],
  frame: "2",
  grid: grid(0.008),
  whole,
  words: whole,
});
const again = (q, label) => refuse(q, { a: "click", summary: { action: "click", label, x: 401, y: 312, effect: "none" } });
test("the button to the next page may be pressed once more when other lines stand there", () => {
  const q = p("다음 페이지", two);
  assert.equal(history(q)[0].outcome, "moved");
  assert.equal(again(q, "다음 페이지"), "");
  annotate(q);
  assert.match(q.context.sent[0].change, /other lines/);
});
test("where the lines stayed, or the button is no pager, it is not repeated blindly", () => {
  assert.equal(again(p("다음 페이지", one.replace("4,000", "4,100")), "다음 페이지"), "same_control");
  assert.ok(again(p("켜짐", two), "켜짐"));
});
