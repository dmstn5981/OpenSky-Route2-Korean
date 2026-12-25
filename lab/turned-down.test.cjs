"use strict";
// What costs or sends goes out once. A form that visibly took nothing may get it once more after a change.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { notSent, refuse } = require("../core/progress.cjs");
const form = "맞춤 케이크\n크기 큰 것\n쓸 글\n주문하기",
  order = { action: "click", label: "주문하기", x: 180, y: 300, effect: "pay", feedbackInfo: { confirmed: true } },
  fix = { action: "fill", label: "쓸 글", x: 330, y: 240, text: "여든 축하", effect: "none", feedbackInfo: { confirmed: true } };
const p = (said, { change = fix, more = [] } = {}) => ({
  context: { goal: "맞춤 케이크를 주문해 줘." }, items: [],
  sent: [{ ...order, frame: "1", whole: form }, ...(change ? [{ ...change, frame: "2", whole: form + "\n" + said }] : []), ...more],
  frame: "9", whole: form + "\n" + said,
});
test("a form that took nothing gets the order once more after a change", () => {
  for (const said of ["쓸 글은 띄어쓰기까지 열 글자를 넘을 수 없습니다.", "그 시간은 자리가 없습니다.", "전화번호를 다시 확인해 주세요.", "This field is required", "Card number invalid"]) {
    assert.ok(notSent(p(said), "pay"), said);
    assert.notEqual(refuse(p(said), { a: "click", summary: { ...order } }), "consequence", said);
  }
});
test("without a clear no it stays sent once", () => {
  for (const said of ["주문을 받았습니다.", "주문을 받았습니다. 취소는 할 수 없습니다.", "결제가 완료되었습니다. 다시 확인해 주세요.", "잠시만 기다려 주세요", "Thank you. This cannot be undone.", ""]) {
    assert.ok(!notSent(p(said), "pay"), said);
    assert.equal(refuse(p(said), { a: "click", summary: { ...order } }), "consequence", said);
  }
});
test("words that stood there before are no answer to the order", () => {
  const q = p("");
  for (const x of [q.sent[0], q.sent[1], q]) x.whole = form + "\n환불은 할 수 없습니다.";
  assert.ok(!notSent(q, "pay"));
});
test("nothing changed, another kind of consequence, or three tries end it", () => {
  const no = "열 글자를 넘을 수 없습니다.";
  assert.ok(!notSent(p(no, { change: null }), "pay"));
  assert.ok(!notSent(p(no), "delete"));
  const again = { ...order, frame: "3", whole: form + "\n" + no };
  assert.ok(!notSent(p(no, { more: [again, { ...fix, frame: "4", whole: form + "\n" + no }, { ...again, frame: "5" }, { ...fix, frame: "6", whole: form + "\n" + no }] }), "pay"));
});
test("after a press that did nothing the controls named like the goal are told", () => {
  const { namedLike } = require("../core/progress.cjs"), items = ["차 고르기", "모아 두기", "알림", "우엉차", "4,000원", "모아 두면 싸게 드립니다."].map((v) => ({ v }));
  const q = { context: { goal: "우엉차랑 보리차 중에 싼 걸로 두 개 모아 줘." }, sent: [{ label: "우엉차" }], items };
  assert.deepEqual(namedLike(q), ["모아 두기"]);
  assert.deepEqual(namedLike({ ...q, sent: [{ label: "우엉차" }, { label: "모아 두기" }] }), []);
});
test("the word in a menu that only opened the form is not the order itself", () => {
  const home = "후루룩\n먹을 것\n주문하기\n배달 안내", page = "후루룩\n주문하기\n한 번에 한 가지씩\n몇 그릇\n맵기 보통\n받는 방법 배달\n주문 넣기";
  const open = { action: "click", label: "주문하기", x: 170, y: 230, effect: "send", feedbackInfo: { confirmed: true }, frame: "1", whole: home, words: home },
    set = (label, frame) => ({ action: "click", label, x: 280, y: 240, effect: "none", feedbackInfo: { confirmed: true }, frame, whole: page, words: page });
  const q = { context: { goal: "국수 두 그릇 주문해 줘." }, items: [], sent: [open, set("1", "2"), set("2", "3")], frame: "9", whole: page, words: page.replace("보통", "맵게") };
  assert.ok(notSent(q, "send"));
  assert.notEqual(refuse(q, { a: "click", summary: { action: "click", label: "주문 넣기", x: 180, y: 390, effect: "send" } }), "consequence");
  // Nothing was set there yet, or the page says that it was taken.
  assert.ok(!notSent({ ...q, sent: [open] }, "send"));
  const taken = page + "\n주문을 받았습니다";
  assert.ok(!notSent({ ...q, sent: [open, { ...set("1", "2"), whole: taken, words: taken }, { ...set("2", "3"), whole: taken, words: taken }], whole: taken, words: taken }, "send"));
  // And once the real order went out it stays sent.
  const order = { ...open, label: "주문 넣기", frame: "4", whole: page, words: page };
  assert.ok(!notSent({ ...q, sent: [...q.sent, order], whole: page + "\n고맙습니다. 주문을 받았습니다" }, "send"));
  assert.ok(!notSent({ ...q, sent: [...q.sent, order], whole: page, words: page }, "send"));
});
test("two steps of one order, a question before it is done, and a press that did nothing", () => {
  const { resend } = require("../core/progress.cjs");
  const act = (label, effect, frame, whole, x = {}) => ({ action: "click", label, x: 170, y: 230, effect, feedbackInfo: { confirmed: true }, frame, whole, words: whole, ...x });
  const cart = "가게\n장바구니\n머그컵\n주문하기", pay = "가게\n주문서\n받는 곳\n우리 집\n결제하기";
  const q = (whole, x = {}) => ({ context: { goal: "머그컵 주문해 줘." }, items: [], asked: [], sent: [act("주문하기", "pay", "1", cart, x)], frame: "2", whole, words: whole });
  const next = { action: "click", label: "결제하기", x: 180, y: 390, effect: "pay" };
  assert.equal(resend(q(pay), next, "pay"), "sent_before");
  assert.equal(resend({ ...q(pay), asked: [{ code: "sent_before", tried: next }] }, { ...next, again: true }, "pay"), "");
  // Taken is taken, whatever the model says.
  const done = { ...q(pay + "\n주문을 받았습니다"), asked: [{ code: "sent_before", tried: next }] };
  assert.equal(resend(done, { ...next, again: true }, "pay"), "consequence");
  // The same button once more needs a reason on the page.
  const same = { ...next, label: "주문하기" };
  assert.equal(resend(q(pay), same, "pay"), "consequence");
  assert.equal(resend(q(cart + "\n정말 주문하시겠습니까\n취소"), same, "pay"), "");
  // Nothing at all happened, and another way is tried.
  assert.equal(resend({ ...q(cart, { feedbackInfo: { uncertain: true } }), frame: "1" }, { ...same, action: "key" }, "pay"), "sent_before");
});
test("a link that only carries the word and opened a page does not use up the order", () => {
  const { resend } = require("../core/progress.cjs"), form = "후루룩\n먹을 것 잔치국수\n몇 그릇\n받는 방법 배달\n주문 넣기";
  const open = (x) => ({ context: { goal: "국수 하나 주문해 줘." }, items: [], frame: "2", whole: form, words: form, sent: [{ action: "click", label: "주문하기", x: 170, y: 230, effect: "pay", feedbackInfo: { confirmed: true }, frame: "1", whole: "후루룩\n주문하기\n배달 안내", words: "후루룩", ...x }] });
  const go = { action: "click", label: "주문 넣기", x: 183, y: 391, effect: "pay" };
  assert.equal(resend(open({ meant: "none" }), go, "pay"), "");
  assert.equal(resend(open({}), go, "pay"), "sent_before");
  const q = open({ meant: "none" });
  q.whole = q.words = form + "\n주문을 받았습니다";
  assert.equal(resend(q, go, "pay"), "consequence");
});
