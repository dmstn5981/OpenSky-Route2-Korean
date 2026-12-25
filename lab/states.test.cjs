"use strict";
// An answer about a switch is held against the row on the picture. No model, screen or input.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { misstated } = require("../core/panel.cjs"), { tooEarly, lacksValue, asksPerson, differs, amount } = require("../core/finish.cjs");
const line = (v, x, y) => ({ v, x, y, w: 40, h: 13 });
const page = (...on) => ["복도 등", "베란다 등", "환풍기"].flatMap((v, i) => [line(v, 190, 200 + 40 * i), line("약하게", 600, 200 + 40 * i), line(on[i], 739, 200 + 40 * i)]);
const at = (items, more = {}) => ({ items, words: "집 안 기기", context: { goal: "환풍기 켜 줘" }, sent: [{ action: "click", feedbackInfo: { confirmed: true } }], actions: ["click", "wait", "zoom"], canZoom: true, ...more });
const says = (text, ...on) => misstated({ items: page(...on) }, text);
test("a state told otherwise than the row shows is found, with the row and what stands there", () => {
  assert.deepEqual(says("복도 등은 꺼짐으로, 환풍기는 약하게·켜짐 상태입니다.", "꺼짐", "켜짐", "꺼짐"), { row: "환풍기", yourAnswer: "on", readThere: "꺼짐", x: 739, y: 280 });
  assert.equal(says("환풍기를 켰습니다.", "꺼짐", "켜짐", "꺼짐").row, "환풍기");
  assert.equal(says("복도 등과 베란다 등을 껐습니다.", "켜짐", "꺼짐", "꺼짐").row, "복도등");
  assert.equal(misstated({ items: [line("환풍기 약하게 꺼짐", 300, 200)] }, "환풍기 약하게 켜짐입니다.").yourAnswer, "on");
});
test("a true answer, an old state, a condition and other names raise nothing", () => {
  const now = ["꺼짐", "켜침", "켜짐"];
  for (const t of ["환풍기를 켰습니다.", "환풍기를 꺼짐에서 켜짐으로 바꿨습니다.", "꺼져 있던 환풍기를 켰습니다.", "복도 등은 꺼져 있고 베란다 등은 켜져 있습니다.", "환풍기를 끄려면 한 번 더 누르면 됩니다.", "베란다 등과 환풍기를 켰습니다.", "거실 난방을 껐습니다.", "환풍기는 약하게 돌아갑니다."])
    assert.equal(says(t, ...now), null, t);
  assert.equal(misstated({ items: [] }, "환풍기를 켰습니다."), null);
  // "Turn on" is the name of a button and says nothing about the state.
  assert.equal(misstated({ items: [line("환풍기", 190, 200), line("끄기", 739, 200)] }, "환풍기를 켰습니다."), null);
});
test("it goes back to the model once, and not after a look at that very switch", () => {
  const d = { a: "result", text: "환풍기를 켰습니다." }, p = at(page("꺼짐", "켜짐", "꺼짐"));
  assert.equal(tooEarly(p, d), "state_differs");
  assert.equal(tooEarly({ ...p, asked: [{ code: "state_differs" }] }, d), "check");
  const zoom = { action: "zoom", box: { x: 489, y: 30, w: 500, h: 500 } };
  assert.equal(tooEarly({ ...p, sent: [...p.sent, zoom] }, d), "check");
  assert.equal(tooEarly(at(page("꺼짐", "켜짐", "켜짐")), d), "check");
});
test("half, all of it and every day are values, and what a source advises is no question to the person", () => {
  for (const t of ["절반만 돌려줍니다.", "전액 돌려줍니다.", "매일 줍니다."]) assert.equal(lacksValue("얼마나 돌려받는지 알려 줘", t), false, t);
  assert.equal(lacksValue("며칠인지 알려 줘", "매달 마지막 월요일입니다."), true);
  for (const t of ["겉흙이 마르면 물을 주세요.", "일찍 알려 주시면 모두 돌려드리고, 당일에는 돌려드리지 않습니다."]) assert.equal(asksPerson(t), false, t);
  for (const t of ["어느 쪽인지 알려 주세요.", "번호를 말씀해 주시면 계속 진행하겠습니다.", "골라 주시면 이어서 할 수 있습니다.", "로그인해 주십시오.", "이대로 할까요?"]) assert.equal(asksPerson(t), true, t);
});
test("a state nobody could read is looked at from close by, and a title or a plain row is not", () => {
  const items = page("꺼짐", "켜짐", "켜짐").filter((o) => o.y !== 240 || o.x !== 739);
  const odd = misstated({ items }, "복도 등은 꺼짐, 베란다 등은 켜짐입니다.");
  assert.deepEqual({ row: odd.row, x: odd.x, y: odd.y, unread: odd.unread }, { row: "베란다등", x: 739, y: 240, unread: true });
  // Read as something that is no state: nobody has seen it either.
  assert(misstated({ items: [...items, line("께집", 739, 240)] }, "베란다 등은 켜짐입니다.").unread);
  const p = at(items), d = { a: "result", text: "베란다 등을 켰습니다." };
  // No question about it, but the check is done with a closer look.
  assert.equal(tooEarly(p, d), "check"); assert(differs(p, d.text).unread);
  assert.equal(differs({ ...p, sent: [...p.sent, { action: "zoom", box: { x: 489, y: 0, w: 500, h: 500 } }] }, d.text), null);
  assert.equal(misstated({ items: [{ v: "거실", x: 190, y: 170, w: 60, h: 26 }, ...page("꺼짐", "켜짐", "켜짐")] }, "거실 등을 켰습니다."), null);
  assert.equal(misstated({ items }, "복도 등을 껐습니다."), null, "nothing was said about the unread row");
});
test("whether a number is the final amount or the difference is named, and only where a number is changed", () => {
  for (const g of ["흙을 한 봉지로 줄여 줘", "달걀 세 개로 맞춰 줘", "소리를 30으로 낮춰 줘", "밝기 50%로 해 줘"]) assert.match(amount(g), /final amount: afterwards/, g);
  for (const g of ["우유 두 개 더 넣어 줘", "흙을 한 봉지 줄여 줘", "소리 20만큼 줄여 줘"]) assert.match(amount(g), /names the difference/, g);
  for (const g of ["두 번째로 바꿔 줘", "세로로 맞춰 줘", "하나로 합쳐 줘", "12월 25일로 바꿔 줘", "서울로 가는 기차 두 장 찾아 줘", "한글로 바꿔 줘"]) assert.equal(amount(g), "", g);
});
