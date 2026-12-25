"use strict";
// Days in a small calendar, where reading finds only the numbers with two digits.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { aim, monthOf } = require("../core/aim.cjs"), { refuse } = require("../core/progress.cjs");
const item = (v, x, y, w = 8, h = 10) => ({ v, x, y, w, h });
// A month that starts on column `first`.
const month = (first, days, seen = (d) => d > 9) =>
  Array.from({ length: days }, (_, i) => i + 1).filter(seen).map((d) => item(String(d), 283 + 27.3 * ((d - 1 + first) % 7) + (d % 3) * 0.4, 352 + 34.3 * Math.floor((d - 1 + first) / 7)));
const p = (items) => ({ items, context: {}, sent: [] }), at = (items, label, x, y) => aim(p(items), { label, x, y }, "click");
test("a day that was not read is found from the others", () => {
  const jan = month(5, 31);
  const nine = at(jan, "9", 448, 351);
  assert.ok(nine && Math.abs(nine.x - 447) <= 2 && Math.abs(nine.y - 386) <= 2, JSON.stringify(nine));
  assert.deepEqual(at(jan, "1월 9일", 448, 351), nine);
  assert.equal(at(jan, "9", 446, 387), null);
  // Another month begins on another day of the week.
  const feb = at(month(1, 28), "3", 338, 352);
  assert.ok(feb && Math.abs(feb.x - 365) <= 2 && Math.abs(feb.y - 352) <= 2, JSON.stringify(feb));
});
test("numbers that are no calendar, and points beside it, stay as chosen", () => {
  assert.equal(monthOf(p(Array.from({ length: 12 }, (_, i) => item(String(i + 1), 300 + 25 * i, 500))), 400, 500), null);
  assert.equal(monthOf(p([12, 7, 30, 4, 18, 25, 9, 2, 21].map((n, i) => item(String(n), 300 + 60 * (i % 3), 200 + 40 * Math.floor(i / 3)))), 350, 240), null);
  assert.equal(at(month(5, 31), "9", 283, 199), null);
  assert.equal(at(month(5, 31), "이전 달", 300, 320), null);
});
test("a box that shows another choice than the one pressed may be opened again", () => {
  const grid = (n) => {
    const g = Buffer.alloc(2 + 180 * 101, 200);
    g[0] = 180;
    g[1] = 101;
    return g.fill(20, 2, 2 + n * 60);
  };
  const act = (label, y, frame, whole) => ({ grid: grid(+frame - 1), action: "click", label, x: 306, y, effect: "none", feedbackInfo: { confirmed: true }, frame, whole, words: whole });
  const page = (v) => "예약\n사진\n가족사진\n날짜\n" + v + "\n시간\n오전 10시\n이름\n예약 넣기";
  const q = (shows, chosen) => ({ context: { goal: "토요일에 예약해 줘" }, items: [item(shows, 306, 244, 65, 14)], sent: [act("날짜를 고르세요", 245, "1", page("날짜를 고르세요")), { ...act(chosen, 351, "2", page("날짜를 고르세요") + "\n2027년 1월\n12\n13\n14"), x: 448 }], frame: "3", grid: grid(2), whole: page(shows), words: page(shows) });
  const open = (shows, chosen) => refuse(q(shows, chosen), { a: "click", summary: { action: "click", label: shows, x: 306, y: 244, effect: "none" } });
  assert.equal(open("2027년 1월 2일 (토)", "9"), "");
  assert.equal(open("2027년 1월 9일 (토)", "9"), "pressed");
  assert.equal(open("가족사진", "가족사진"), "pressed");
});
