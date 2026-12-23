"use strict";
// Reading a long page: what was scrolled past stays known, so the model does not walk back up. And a fact that a site does not
// give is reported in time.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { addObservation } = require("../core/observations.cjs"), { refuse } = require("../core/progress.cjs"), { placesLooked, tooEarly } = require("../core/finish.cjs"), { parse } = require("../core/decision.cjs");
const OK = { confirmed: true }, view = (n) => ["부엌 이야기", ...[0, 1, 2, 3].map((k) => `${n + k}번째 줄에는 재료와 불 세기를 적었습니다`)].join("\n");
const page = (goal, sent, words) => { const p = { url: "", frame: "now", sent, asked: [], windows: [], actions: ["click", "scroll", "wait", "press"], context: { goal } }; addObservation(p, { words, items: [], targets: [] }); return p; };
const down = (n) => ({ action: "scroll", x: 500, y: 500, dy: 450, effect: "none", feedbackInfo: OK, frame: "f" + n, whole: view(n), words: view(n).slice(0, 60) });
const step = (o) => parse(JSON.stringify({ effect: "none", ...o }));
test("lines that were scrolled past are handed on once, without what is on the picture", () => {
  const p = page("부엌 이야기 글 정리해 줘", [down(0), down(3)], view(6)), t = p.context.untrustedReadBefore.text;
  for (const n of [0, 1, 2, 3, 4, 5]) assert(t.includes(n + "번째 줄"), n); assert(!t.includes("6번째")); assert.equal(t.split("3번째 줄").length, 2); assert(t.indexOf("0번째") < t.indexOf("5번째"));
});
test("only for requests that want to know something, never secrets, and not without limit", () => {
  assert.equal(page("부엌 이야기 열어 줘", [down(0)], view(6)).context.untrustedReadBefore, undefined);
  const secret = { ...down(0), whole: "인증 번호 123456 을 넣으세요\n" + view(0) }; assert(!page("이 글 요약해 줘", [secret], view(6)).context.untrustedReadBefore.text.includes("인증"));
  assert(page("이 글 요약해 줘", Array.from({ length: 30 }, (_, i) => down(i * 10)), view(900)).context.untrustedReadBefore.text.length <= 1900);
});
test("back up is asked about once and then allowed, down is always free", () => {
  const p = page("부엌 이야기 글 정리해 줘", [down(0), down(3)], view(6)), up = step({ action: "key", text: "home" });
  assert.equal(refuse(p, up), "reread"); assert.equal(refuse(p, step({ action: "scroll", x: 5, y: 5, dy: -900 })), "reread"); assert.equal(refuse(p, step({ action: "scroll", x: 500, y: 500, dy: 450 })), "");
  p.asked.push({ code: "reread", tried: up.summary }); assert.equal(refuse(p, up), "");
});
test("after many steps for one fact the places are named, and that it is not given may be said at once", () => {
  const click = (n) => ({ action: "click", label: "메뉴" + n, x: 100, y: 50 * n, effect: "none", feedbackInfo: OK, frame: "c" + n, words: "쪽" + n });
  const many = Array.from({ length: 10 }, (_, i) => click(i)), miss = { a: "result", text: "주차 요금은 이 사이트에서 찾지 못했습니다." };
  const p = page("주차 요금이 얼마인지 알려 줘", many, "안내"); p.context.alreadyLooked = placesLooked(p); assert.equal(p.context.alreadyLooked.places.length, 10); assert.notEqual(tooEarly(p, miss), "not_it");
  const q = page("주차 요금이 얼마인지 알려 줘", many.slice(0, 3), "안내"); assert.equal(placesLooked(q), ""); assert.equal(tooEarly(q, miss), "not_it"); assert.equal(placesLooked(page("메뉴 모두 켜 줘", many, "안내")), "");
});
test("a plain answer may end with a remark in brackets", () => {
  assert.equal(parse("수강료는 **35,000원**입니다. (공책 값 포함)").a, "result"); assert.equal(parse("수강료는 35,000원입니다. (공책 값 포함)").a, "result");
  for (const bad of ["다음에는 메뉴를 누르겠습니다. (확인)", "click 500 500 합니다.", "수강료는 {35000}원입니다."]) assert.throws(() => parse(bad), bad);
});
const { enough } = require("../core/finish.cjs"), { deliver } = require("../core/decision.cjs");
test("a search ends only after five different empty searches in a dozen steps, and only for a question", () => {
  const fill = (n, empty) => ({ action: "fill", text: "낱말" + n, submit: true, x: 800, y: 30, effect: "none", feedbackInfo: OK, frame: "s" + n, words: "결과" + n, emptied: n > 0 && empty });
  const walk = (goal, empties, total) => page(goal, Array.from({ length: total }, (_, i) => fill(i, i <= empties)), "안내");
  const ask = "주차 요금이 얼마인지 알려 줘";
  assert(enough(walk(ask, 6, 13))); assert(!enough(walk(ask, 3, 13)), "three empty searches are not enough"); assert(!enough(walk(ask, 6, 9)), "nor are nine steps"); assert(!enough(walk("주차 등록 화면 열어 줘", 6, 13)), "something to do is not given up"); assert(!enough(walk("주차 제도를 조사해서 정리해 줘", 6, 13)));
  const p = walk(ask, 6, 13); p.context.alreadyLooked = placesLooked(p); assert.match(p.context.alreadyLooked.now, /^Enough/); p.ids = []; p.checked = "x";
  assert.throws(() => deliver(p, step({ action: "click", label: "메뉴", x: 100, y: 100 }), () => assert.fail("sent")), (e) => e.code === "enough");
  assert.match(deliver(p, { a: "result", text: "주차 요금은 이 사이트에 나와 있지 않습니다. 이용 안내와 검색을 확인했습니다." }, () => {}).content, /나와 있지 않습니다/);
});
