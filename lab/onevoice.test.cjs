"use strict";
// What the model is told at one step must not contradict itself. Each of these made it argue with our words for seconds.
const test = require("node:test"), assert = require("node:assert/strict");
const wider = require("../core/wider.cjs"), finish = require("../core/finish.cjs"), lists = require("../core/lists.cjs"), progress = require("../core/progress.cjs");
const { instruction } = require("../core/decision.cjs");
const step = (label, more = {}) => ({ action: "click", label, x: 100, y: 100, effect: "none", ...more });
const plan = (next, others = [], at = 1) => ({ at, n: 1, next, others, closed: [], finished: "f", learned: "l", cause: "c", unopened: ["지난 글"] });
test("a way that was taken is not told as still to go", () => {
  const p = (sent, pl) => { const q = { sent, plan: pl, context: { goal: "차 댈 데 있어?" }, items: [] }; wider.note(q); return q.context.widerView; };
  const ways = ["지난 글 열기", "웹에서 '국수 주차' 찾기"];
  const waits = p([step("먹을 것")], plan("이용 약속 메뉴 열기", ways)); assert.equal(waits.wayNow, "이용 약속 메뉴 열기"); assert.match(waits.now, /Follow wayNow/);
  const begun = p([step("먹을 것"), step("이용 약속")], plan("이용 약속 메뉴 열기", ways)); assert.equal(begun.wayNow, undefined); assert.equal(begun.wayBegun, "이용 약속 메뉴 열기"); assert.match(begun.now, /began wayBegun/);
  const past = p([step("먹을 것"), step("이용 약속"), step("지난 글")], plan("이용 약속 메뉴 열기", ways)); assert.equal(past.wayNow, undefined); assert.equal(past.wayBegun, undefined);
  assert.deepEqual(past.otherWays, [ways[1]]); assert.match(past.now, /was gone/); assert.equal(past.cause, undefined);
  const load = p([step("먹을 것"), { action: "key", text: "reload", effect: "none" }], plan("페이지를 새로고침한 뒤 확인", ways)); assert.equal(load.wayBegun, "페이지를 새로고침한 뒤 확인");
  const web = p([step("먹을 것"), step("가"), step("나"), step("다")], plan("웹에서 '국수 주차' 찾기", [])); assert.equal(web.wayNow, "웹에서 '국수 주차' 찾기", "a way outside waits until it is taken");
});
test("an entry is taken with its unit or its price, and a guess that fits nothing takes nothing", () => {
  const list = (names) => { const before = { whole: "몇 그릇\n1" }, after = { whole: "몇 그릇\n1\n" + names.join("\n") }, at = { action: "click", label: "1", x: 280, y: 200, outcome: "changed", size: "some", before, after };
    return [{ items: names.map((v, i) => ({ v, x: 280, y: 230 + i * 30, w: 60, h: 14 })) }, [at]]; };
  const take = (names, want) => lists.entry(...list(names), want)?.v ?? null;
  assert.equal(take(["한 그릇", "두 그릇", "세 그릇"], "두 그릇"), "두 그릇");
  assert.equal(take(["1그릇", "2그릇", "3그릇"], "2"), "2그릇"); assert.equal(take(["2그릇", "12그릇"], "2"), null); assert.equal(take(["2그릇 추가", "3그릇"], "2"), null);
  assert.equal(take(["작은 것 28,000원", "큰 것 45,000원"], "큰 것"), "큰 것 45,000원"); assert.equal(take(["큰 것 (3호)", "작은 것"], "큰 것"), "큰 것 (3호)");
  assert.equal(take(["서울 강남점", "부산점"], "서울"), null, "another name"); assert.equal(take(["안 맵게", "보통"], "덜 맵게"), null);
});
test("a page that Windows calls by another name is another page, and a form there is a new one", () => {
  const top = (title) => ({ id: 1, title }), pic = (whole, title, n) => ({ whole, words: whole, top: top(title), grid: null, frame: "f" + n });
  const pages = [pic("가게\n먹을 것\n주문하기\n안내", "홈 - Chrome", 1), pic("가게\n먹을 것\n주문하기\n면 국물", "먹을 것 - Chrome", 2), pic("가게\n먹을 것\n주문하기\n약속 글", "이용 약속 - Chrome", 3)];
  const sent = [step("먹을 것"), step("이용 약속")].map((s, i) => ({ ...s, ...pages[i], feedback: "The screen changed. Check the result in the new image before continuing." }));
  const p = { ...pages[2], sent, context: { goal: "차 댈 데 있는지 봐 줘." }, items: [] };
  assert.equal(progress.keeps(p, step("주문하기")), false, "a word in the menu sends nothing");
});
test("the wording says which effect an order has, that a guess is free, and where the last button belongs", () => {
  assert.match(instruction, /"send" for the press that hands in an order/); assert.match(instruction, /If none says it, the nearest one is taken and the row goes on, so a guess costs nothing/); assert.match(instruction, /press it alone in the next step/);
  const at = { type: "text", text: "" }; wider.question({ sent: [], context: { goal: "가" }, items: [] }, { messages: [{}, { content: [at] }] }); assert.doesNotMatch(at.text, /do not answer yet/);
});
test("one more way is said once, and then it is time to answer", () => {
  const acts = (n, note = {}) => Array.from({ length: n }, (_, i) => ({ ...step("메뉴 " + i), note: note[i], whole: "쪽 " + i, words: "쪽 " + i, frame: "g" + i, top: { id: 1, title: "쪽" + "가나다라마바사아자차카타파하"[i] }, feedback: "The screen changed. Check the result in the new image before continuing." }));
  const at = (n, note) => finish.placesLooked({ sent: acts(n, note), whole: "끝", words: "끝", frame: "z", top: { id: 1, title: "끝" }, items: [], context: { goal: "수영장 물 온도가 몇 도인지 알려 줘." } }).now || "";
  assert.equal(at(8), ""); assert.match(at(9), /at most one more way/); assert.match(at(12), /Answer now in result/);
  assert.match(at(12, { 11: "물 온도 표: 월 24도, 화 25도, 수 26도" }), /at most one more way/, "something new came up"); assert.match(at(12, { 11: "만든 사람들 쪽에는 물 온도가 없음" }), /Answer now/);
});
