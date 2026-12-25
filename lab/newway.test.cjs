"use strict";
// Pressing the same control again: a new step of the way, or the same thing once more.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { refuse } = require("../core/progress.cjs");
const grid = (n) => {
  const g = Buffer.alloc(2 + 180 * 101, 200);
  g[0] = 180;
  g[1] = 101;
  return g.fill(20, 2, 2 + n);
};
const list = "길 안내\n누르면 자세히 나옵니다.\n갈대숲 길\n다리 셋 길\n저수지 길\n언덕 길",
  page = (n, km, up, sand) => `${n}\n${km}킬로미터\n오르막 ${up}\n흙길 ${sand}\n쉼터 두 곳\n이전 화면으로`;
const one = page("갈대숲 길", 6, "없음", "조금"), two = page("다리 셋 길", 14, "조금", "없음");
const act = (label, i, whole, x = {}) => ({ action: "click", label, x: 435, y: 312, effect: "none", feedbackInfo: { confirmed: true }, frame: "f" + i, grid: grid(60 * (i % 5)), whole, words: whole, ...x });
const p = (sent, whole, n) => ({ context: { goal: "오르막 없는 길이 어디야?" }, items: [], sent, frame: "now", grid: grid(n), whole, words: whole });
const back = (q) => refuse(q, { a: "click", summary: { action: "click", label: "이전 화면으로", x: 435, y: 312, effect: "none" } });
test("back from the next entry is a new step, back from the same one is asked about", () => {
  const way = [act("갈대숲 길", 1, list, { x: 170, y: 195 }), act("이전 화면으로", 2, one), act("다리 셋 길", 3, list, { x: 170, y: 230 })];
  assert.equal(back(p(way, two, 330)), "");
  assert.equal(back(p([way[0], way[1], { ...way[2], label: "갈대숲 길", y: 195 }], one, 125)), "pressed");
  // Once more to a page of some steps ago takes one step, and asking about it would take as long.
  const again = { a: "click", summary: { action: "click", label: "갈대숲 길", x: 170, y: 195, effect: "none" } },
    third = act("저수지 길", 5, list, { x: 170, y: 265 });
  const seen = [...way, act("이전 화면으로", 4, two)];
  assert.equal(refuse(p(seen, list, 0), again), "");
  assert.notEqual(refuse(p([...seen, act("갈대숲 길", 5, list, { x: 170, y: 195 }), act("이전 화면으로", 6, one)], list, 0), again), "");
  assert.equal(third.label, "저수지 길");
});
test("the same button after a box was corrected, but not twice without a reason", () => {
  const form = (v) => "예약\n이름\n한서윤\n전화\n" + v + "\n번호는 숫자만 적어 주세요\n예약하기",
    send = (i, v) => act("예약하기", i, form(v), { x: 174, y: 352 }),
    fill = act("", 3, form("010-4422-3750"), { action: "fill", label: "전화", text: "01044223750", submit: false, x: 335, y: 297 });
  const go = (sent) => refuse(p(sent, form("01044223750"), 300), { a: "click", summary: { action: "click", label: "예약하기", x: 174, y: 352, effect: "none" } });
  assert.equal(go([send(1, "010-4422-3750"), fill]), "");
  assert.equal(go([fill, send(4, "01044223750")]), "pressed");
});
