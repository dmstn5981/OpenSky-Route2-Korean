"use strict";
// Who only asks gets an answer. Nothing is sent off or saved on the way, and a fact that is not given ends the search in time.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { onlyAsks, enough, placesLooked } = require("../core/finish.cjs"),
  { keeps } = require("../core/progress.cjs"),
  wider = require("../core/wider.cjs");
test("a question is told from an order", () => {
  for (const g of ["여기 신발도 고쳐 주는지, 카드로 낼 수 있는지 봐 줘.", "지퍼 가는 데 얼마 들어?", "일요일에 여는 가게 전화번호 알려 줘.", "예약 문자 몇 시에 오게 되어 있어?"]) assert.ok(onlyAsks(g), g);
  for (const g of ["언제 비는지 보고 예약해", "장바구니에서 흙을 한 봉지로 줄이고 얼마인지 말해 줘.", "자리 있으면 신청하고 얼마인지 알려 줘.", "몇 시인지 메모에 적어 줘.", "얼마인지 보고 두 개 담아 줘.", "큰 이불 하나 맡겨 줘."]) assert.ok(!onlyAsks(g), g);
});
const at = (x, i) => ({ action: "click", x: 100, y: 100 + i * 60, effect: "none", feedbackInfo: { confirmed: true }, frame: "f" + i, whole: "쪽 " + i, ...x });
test("a form that was filled in on the way is not saved for a question", () => {
  const form = { context: { goal: "카드로 낼 수 있는지 봐 줘." }, frame: "z", whole: "맡기기", sent: [at({ label: "무엇" }, 0), at({ action: "fill", text: "운동화", label: "무엇" }, 1)] };
  assert.ok(keeps(form, { label: "적어 두기" }));
  assert.ok(keeps(form, { label: "신청하기" }));
  assert.ok(!keeps(form, { label: "이전 화면으로" }));
  // The same word in a menu opens a page.
  assert.ok(!keeps({ ...form, sent: [at({ label: "처음" }, 0)] }, { label: "신청하기" }));
});
test("two looks at the whole that learned the same end the search", () => {
  const sent = Array.from({ length: 10 }, (_, i) => at({ label: "곳 " + i }, i));
  sent[4] = at({ action: "fill", text: "카드", submit: true }, 4);
  sent[5].emptied = true;
  const p = { context: { goal: "여기 신발도 고쳐 주는지, 카드로 낼 수 있는지 봐 줘." }, frame: "z", whole: "끝", sent, asked: [], plan: { at: 6, n: 1, learned: "신발은 6,000원에 고쳐 줌; 카드 검색 결과 없음", next: "처음 오신 분께 열기", closed: [], others: [] } };
  const say = (learned) => JSON.stringify({ finished: "둘 다 알려 드림", learned, answer: "", cause: "아직 못 찾음", unopened: "담당자 소개", drop: "검색", ways: "담당자 소개 열기", next: "담당자 소개 열기" });
  const more = wider.read(p, say("신발은 6,000원에 고쳐 줌; 카드 결제는 가게에서만 됨"));
  assert.ok(!more.nothingNew && !enough({ ...p, plan: more }));
  const same = wider.read(p, say("신발은 6,000원에 고쳐 줌; 카드 검색 결과 없음"));
  assert.ok(same.nothingNew);
  const q = { ...p, plan: same, context: { ...p.context } };
  assert.ok(enough(q));
  assert.match(placesLooked(q).now, /^Enough/u);
  wider.note(q);
  assert.equal(q.context.widerView.wayNow, undefined);
  // An order to do something goes on.
  assert.ok(!enough({ ...q, context: { goal: "카드로 낼 수 있으면 신발 맡겨 줘. 얼마인지도 알려 줘." } }));
});
test("what was said besides the request is held against the form once before it is sent", () => {
  const { toldToo } = require("../core/finish.cjs"), { sendsOff } = require("../core/progress.cjs");
  const p = (goal, ...sent) => ({ context: { goal }, sent });
  assert.equal(toldToo(p("어린이 자전거 두 대 세 시간 빌려 줘. 애들이 여덟 살, 열 살이야.", { label: "어린이 자전거" })), "애들이 여덟 살, 열 살이야");
  assert.equal(toldToo(p("점심 도시락 세 개 주문해 줘. 한 명은 땅콩을 못 먹어.")), "한 명은 땅콩을 못 먹어");
  // Used already, a part of the request itself, or an order.
  assert.equal(toldToo(p("점심 도시락 세 개 주문해 줘. 한 명은 땅콩을 못 먹어.", { label: "땅콩 빼기" })), "");
  for (const g of ["가족사진 예약해 줘. 이름은 배수현이야.", "흙을 한 봉지로 줄여 줘. 주문은 하지 마.", "아, 하나가 아니라 두 개야. 바꿔 줘.", "아침 알람은 그대로 둬."]) assert.equal(toldToo(p(g)), "", g);
  const box = "빌리기\n자전거\n몇 대\n머리 보호대\n같이 빌리기",
    f = { context: { goal: "x" }, items: [], frame: "z", whole: box, sent: [at({ label: "몇 대", whole: box }, 0), at({ action: "fill", text: "홍길동", label: "이름", whole: box }, 1)] };
  assert.ok(sendsOff(f, { label: "빌리기" }));
  assert.ok(!sendsOff(f, { label: "이전 화면으로" }));
  // A choice of a menu that is open now is no such button.
  assert.ok(!sendsOff({ ...f, whole: box + "\n배달\n가져가기\n매장에서" }, { label: "가져가기" }));
});
