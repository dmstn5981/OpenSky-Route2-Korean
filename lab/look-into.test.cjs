"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const { tooEarly, looksInto } = require("../core/finish.cjs"), { parse } = require("../core/decision.cjs");
const p = (goal, sent = [], more = {}) => ({ context: { goal }, sent, actions: ["click"], ...more });
const said = { a: "result", text: "댓글에 170토큰이라고 적혀 있습니다." };
test("a request to look into something is not answered by reading the screen", () => {
  for (const g of ["이거 한번 알아봐 봐", "실제로 그런지 알아봐 줘", "가격을 조사해 줘", "후기 좀 찾아봐", "최신 버전 검색해 줘", "이 글에 나온 모델이 진짜 빠른지 알아봐 줘"])
    assert.equal(tooEarly(p(g), said), "only_read", g);
});
test("questions about the screen and ordinary tasks are untouched", () => {
  for (const g of ["화면에 뭐라고 써 있어?", "이 화면에서 찾아 줘", "검색창을 눌러 줘", "목록을 열어 줘", "검색 결과 읽어 줘"]) {
    assert.equal(looksInto(g), false, g);
    // A question about the screen is answered at once. Anything else is held
    // against the request once.
    const first = /화면|읽어/.test(g) ? "" : "check";
    assert.equal(tooEarly(p(g), said), first, g);
    assert.equal(tooEarly(p(g, [], { asked: [{ code: "check" }] }), said), "", g);
  }
});
test("after a real input, an insisted answer or two pushes the answer goes through", () => {
  const g = "이거 알아봐 줘";
  const once = { asked: [{ code: "check" }] };
  assert.equal(tooEarly(p(g, [{ action: "fill", feedbackInfo: {} }]), said), "check");
  assert.equal(tooEarly(p(g, [{ action: "fill", feedbackInfo: {} }], once), said), "");
  assert.equal(tooEarly(p(g, [{ action: "click", feedbackInfo: { withheld: true } }]), said), "only_read");
  assert.equal(tooEarly(p(g, [], once), { ...said, seen: true }), "");
  assert.equal(tooEarly(p(g, [], { pushes: 2, ...once }), said), "");
  assert.equal(parse('{"action":"result","text":"네","seen":true}').seen, true);
  assert.throws(() => parse('{"action":"blocked","text":"네","seen":true}'));
});
test("an answer that says itself it is something else sends the search on, twice at most", () => {
  const g = p("지하 주차장 공사가 언제 끝나는지 찾아 줘", [{ action: "click", feedbackInfo: {} }], { asked: [{ code: "check" }] });
  const r = (text) => ({ a: "result", text });
  assert.equal(tooEarly(g, r("지하 주차장 공사가 아니라 지상 주차장 공사이며 18일까지입니다.")), "not_it");
  assert.equal(tooEarly(g, r("공사 안내를 찾지 못했습니다.")), "not_it");
  assert.equal(tooEarly({ ...g, pushes: 2 }, r("공사 안내를 찾지 못했습니다.")), "");
  assert.equal(tooEarly(g, r("1월 8일에 끝납니다.")), "");
  assert.equal(tooEarly(g, r("아니요, 170토큰은 일반적인 수준이 아닙니다.")), "");
});
test("a finished report without brackets counts as an answer, a plan or a fragment does not", () => {
  assert.deepEqual(parse("설정에서 알림 소리와 자동 재생을 모두 껐습니다."), { a: "result", text: "설정에서 알림 소리와 자동 재생을 모두 껐습니다." });
  for (const s of ["이제 검색창에 입력하겠습니다.", '{"action":"click","label":"열었습니다.', "목록을 여는 중입니다.", "click 200 300 열었습니다", "네."])
    assert.throws(() => parse(s), undefined, s);
});
