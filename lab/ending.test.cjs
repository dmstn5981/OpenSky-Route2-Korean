"use strict";
// The end of a task: a value that was asked for has to be in the answer, a finished step is not asked about twice,
// and another entry that came to stand under the pointer is no second press.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { lacksValue, tooEarly } = require("../core/finish.cjs"), { arrivedBy, refuse } = require("../core/progress.cjs");
test("a day, a number or an amount that was asked for has to be named", () => {
  for (const [q, a] of [["모임이 며칠인지 알려 줘", "모임은 매달 첫 월요일에 열립니다."], ["좌석이 몇 개야", "좌석은 안내문에 적혀 있습니다."], ["가격이 얼마야", "가격은 신청서에 있습니다."]]) assert(lacksValue(q, a), q);
  for (const [q, a] of [["모임이 며칠인지 알려 줘", "3월 4일입니다."], ["좌석이 몇 개야", "네 개입니다."], ["가격이 얼마야", "무료입니다."], ["모임 장소 알려 줘", "별관입니다."], ["얼마 전에 본 글 열어 줘", "열었습니다."], ["며칠인지 알려 줘", "날짜는 어디에도 적혀 있지 않습니다. 확인할 곳이 없습니다."]]) assert(!lacksValue(q, a), q + a);
});
const pic = (words, at) => ({ words, frame: words, items: at.map(([v, x, y, w = 200]) => ({ v, x, y, w, h: 18 })) });
const home = pic("장터 · 처음 · 새 글 모두 보기 · 공지 사항 · 이용 약관 · 문의처", [["새 글 모두 보기", 210, 200]]);
const list = pic("장터 · 새 글 · 파란 의자 나눕니다 · 화분 나눕니다 · 책장 나눕니다", [["파란 의자 나눕니다", 215, 202]]);
const OK = { confirmed: true };
const task = (now, sent, goal = "새 글 들어가 줘") => ({ ...now, sent, asked: [], windows: [], actions: ["click", "wait"], context: { goal } });
const went = { action: "click", label: "새 글 모두 보기", x: 210, y: 200, effect: "none", feedbackInfo: OK, ...home };
const press = (label, x, y, more = {}) => ({ a: "click", steps: [{}], summary: { action: "click", label, x, y, effect: "none", ...more } });
test("naming the step that just led here means that nothing is missing", () => {
  const p = task(list, [went]);
  assert(arrivedBy(p, press("새 글 모두 보기", 212, 200))); assert(!arrivedBy(p, press("파란 의자 나눕니다", 215, 202))); assert(!arrivedBy(p, press("새 글 모두 보기", 212, 200, { again: true })));
  assert(!arrivedBy(task(home, [{ ...went, feedbackInfo: {} }]), press("새 글 모두 보기", 212, 200)), "a press without effect is not done");
  for (const label of ["+", "2", "다음 페이지", "더 보기"]) assert(!arrivedBy(task(list, [{ ...went, label }]), press(label, 210, 200)), label);
});
test("another entry at the same place is a first press, the same button is not", () => {
  const p = task(list, [went]); assert.equal(refuse(p, press("파란 의자 나눕니다", 213, 200)), "");
  // The same page with one word turned round: that would undo the choice.
  const off = pic("설정 · 알림 받기 · 켜기 · 소리 · 화면 · 언어", [["켜기", 800, 200, 40]]), on = pic("설정 · 알림 받기 · 끄기 · 소리 · 화면 · 언어", [["끄기", 800, 200, 40]]);
  const { sameSurface } = require("../core/panel.cjs"); assert(sameSurface(on, { ...off, control: {} }));
});
test("the missing value is asked for once, then the answer is only checked", () => {
  const p = task(list, [went], "모임이 며칠인지 알려 줘"); const d = { a: "result", text: "매달 첫 월요일입니다." };
  assert.equal(tooEarly(p, d), "no_value"); p.asked.push({ code: "no_value", tried: d }); assert.equal(tooEarly(p, d), "check");
});
const { arrived } = require("../core/finish.cjs");
test("a request that only opens something ends when its page is there, any other one is still checked", () => {
  const seen = pic("장터 · 파란 의자 · 새 글 모두 보기 · 화분 나눕니다 · 책장 나눕니다 · 이용 순서", []), sent = [went];
  const p = (goal, now = seen, s = sent) => task(now, s, goal), d = { a: "result", text: "새 글 모두 보기를 열었습니다." };
  assert(arrived(p("새 글 모두 보기 눌러 줘"))); assert.equal(tooEarly(p("새 글 모두 보기 눌러 줘"), d), "");
  for (const goal of ["새 글 모두 보기 들어가서 의자 찾아 줘", "새 글 모두 보기 말고 공지 열어 줘", "새 글 모두 보기 정리해 줘", "공지 사항 열어 줘", "새 글 모두 보기 열고 화분 글 열어 줘"]) { assert(!arrived(p(goal)), goal); assert.notEqual(tooEarly(p(goal), d), "", goal); }
  assert(!arrived(p("새 글 모두 보기 눌러 줘", home)), "the page did not turn"); assert(!arrived(p("새 글 모두 보기 눌러 줘", seen, [{ ...went, feedbackInfo: {}, words: seen.words, frame: seen.words }])));
  assert(!arrived(p("새 글 모두 보기 눌러 줘", seen, [went, { ...went, label: "뒤로" }])), "after a detour it is checked");
});
