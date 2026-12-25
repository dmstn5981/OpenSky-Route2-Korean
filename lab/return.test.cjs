"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const {
  addObservation,
  evidence,
} = require("../core/observations.cjs");
const { parse } = require("../core/decision.cjs");
const { refuse, rowNumbers } = require("../core/progress.cjs");
const x = 321,
  y = 513;
const panel = "과학관 오늘 일정\n야간 배정표\n남쪽 전시실 이용 안내";
const sub = "전시 개장 시간\n참가자 18명\n세부 사항";
const go = (a, b) => ({
  action: "click",
  label: "표시",
  effect: "none",
  x: a,
  y: b,
});
const saved = (frame, word, a = x, b = y) => ({
  ...go(a, b),
  frame,
  words: evidence(word),
  feedbackInfo: { confirmed: true },
});
const first = saved("A", panel),
  back = saved("B", sub, 811, 651);
const make = (sent, frame = "A", words = panel) => {
  const p = { context: { goal: "눈앞의 일정을 확인해 줘" }, sent, frame };
  addObservation(p, words);
  return p;
};
const decide = (p, op = go(x, y)) =>
  refuse(p, parse(JSON.stringify(op)));
test("a just-returned page cannot reopen the identical side trip, even if the cursor moved a little", () => {
  const p = make([first, back]);
  assert.equal(
    decide(p, { ...go(x - 5, y + 4), label: "더 보기" }),
    "pressed",
  );
  assert(p.context.justReturned);
  assert(!JSON.stringify(p.context.justReturned).includes(String(x)));
  assert.equal(decide(p, go(x, y + 120)), "");
});
test("a wait cannot authorize replay of the same excursion on a repainted page", () => {
  const pause = {
    action: "wait",
    frame: "A2",
    words: evidence(panel),
    effect: "none",
    feedbackInfo: { confirmed: false },
  };
  const p = make([first, back, pause], "A3");
  assert.equal(decide(p), "pressed");
});
test("a different source, a changed option and a subsequent explicit request stay usable", () => {
  assert.equal(
    decide(
      make([first, back], "C", "과학관 오늘 일정\n야간 배정표\n새 특별전 개관"),
    ),
    "",
  );
  // Back on the first page after another trip: one more visit goes out at once.
  const p = make([
    first,
    back,
    saved("A", panel, x, y + 120),
    saved("C", "새 전시실\n서쪽 3번 통로", 812, 650),
  ]);
  assert.equal(decide(p), "");
  // The very trip just made is asked about, and so it is when another place was asked about before.
  const q = make([first, back]);
  q.asked = [{ code: "pressed", tried: go(x, y + 200) }];
  assert.equal(decide(q), "pressed");
  q.asked = [{ code: "pressed", tried: go(x, y) }];
  assert.equal(decide(q), "");
  assert.equal(decide(q, { ...go(x, y), again: true }), "");
  assert.equal(decide(p, { ...go(x, y + 200), again: true }), "");
  assert.equal(decide(make([])), "");
});
test("a same-position control in a different page does not invent a return", () => {
  const p = make([first, saved("B", sub, 110, 225)], "D", "전체 행사\n새 소식");
  assert.equal(decide(p), "");
  assert(!p.context.justReturned);
});
test("a plus sign beside a number that went up may be pressed again at once, a like or a switch may not", () => {
  const plus = (label, extra = {}) => ({ action: "click", label, effect: "none", x: 743, y: 251, ...extra });
  const row = (n, sum) => [["두꺼비 머그컵", 260, 251, 60, 14], [sum + "원", 660, 251, 40, 14], [n + "개", 718, 251, 14, 14]];
  const page = (label, numbers, cells) => {
    const p = { context: { goal: "머그컵을 네 개로 바꿔 줘" }, frame: "B", sent: [{ ...plus(label), frame: "A", words: evidence("두꺼비 머그컵 장바구니 목록"), numbers, feedbackInfo: { confirmed: true } }] };
    addObservation(p, { words: "두꺼비 머그컵 장바구니 목록", focus: "두꺼비 머그컵 장바구니 목록", targets: [], rows: [], items: cells.map(([v, x, y, w, h]) => ({ v, x, y, w, h })) });
    return p;
  };
  const before = [[660, "7500"], [718, "1"]];
  assert.equal(decide(page("+", before, row(2, "15,000")), plus("+")), "");
  assert.equal(decide(page("+", [[660, "7500"]], row(2, "15,000")), plus("+")), "", "the single digit was not read");
  assert.equal(decide(page("+", before, row(1, "7,500")), plus("+")), "pressed", "nothing in the row changed");
  assert.equal(decide(page("좋아요", before, row(2, "15,000")), plus("좋아요")), "pressed");
  assert.equal(decide(page("−", before, row(2, "15,000")), plus("+")), "pressed", "the other sign takes it back");
  assert.deepEqual(rowNumbers(page("+", before, row(3, "22,500")), plus("+")), [[660, "22500"], [718, "3"]]);
  assert.equal(rowNumbers(page("+", before, row(3, "22,500")), plus("좋아요")), undefined);
});
