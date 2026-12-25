"use strict";
require("node:test")("a spoken number of several parts is worked out, single words and particles are left alone", () => {
  const { amounts } = require("../core/figures.cjs"), one = (t) => amounts(t).map((o) => o.digits).join();
  for (const [t, n] of [["만 팔천팔십이 번 포트", "18082"], ["천팔백 원", "1800"], ["이만 오천 원만", "25000"], ["십이만 삼천사백 원", "123400"], ["삼억 이천만 원", "320000000"], ["이만 오천이 더 싸", ""], ["이천 쌀 하나", ""], ["만 원짜리", ""], ["이사 오는 날", ""], ["천만에요", ""], ["천만 원", "10000000"]]) require("node:assert/strict").equal(one(t), n, t);
});
// Numbers read out digit by digit, and numbers that nobody said or showed.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { said, invented, corrects } = require("../core/figures.cjs"),
  { tooEarly } = require("../core/finish.cjs"),
  { goesOn } = require("../core/progress.cjs"),
  { MODEL } = require("../core/decision.cjs"),
  { engine } = require("../core/adapter.cjs"),
  { tool } = require("../upstream-0.9.14/app/commands");
const digits = (t) => said(t).map((x) => x.digits).join("; ");
test("digits read out one by one are written as digits", () => {
  assert.equal(digits("전화는 공일공 이삼사오 육칠팔구야."), "010-2345-6789");
  assert.equal(digits("공일공 다시 칠칠이일 다시 공공삼사로 해 줘"), "010-7721-0034");
  assert.equal(digits("공일공에 사사사삼에 이이일일이에요"), "010-4443-2211");
  assert.equal(digits("010 삼삼사오 육칠팔이야"), "010 3345 678");
  assert.equal(digits("비밀번호 말고 문 번호는 일이삼사번이야"), "1234");
  assert.equal(digits("송장 사팔이공일구삼삼칠오 찾아 줘"), "4820193375");
});
test("ordinary words of the same syllables are no number", () => {
  for (const t of ["이사 오이 구이 주문해 줘", "사이사이에 넣어 줘", "일이 많아서 이사 못 가", "오이 구이 이십 개", "삼 일 뒤로 미뤄 줘", "구일에 오라고 해", "이 일 이 년 됐어"]) assert.equal(digits(t), "", t);
});
const at = (goal, more = {}) => ({ context: { goal }, sent: [], items: [], ...more });
test("a number that no source shows is found, one from any source is not", () => {
  const spoken = "전화는 공일공 이삼사오 육칠팔구로 해 줘";
  assert.equal(invented(at(spoken), "010-1234-5678"), "01012345678");
  assert.equal(invented(at(spoken), "010-2345-6789"), "");
  assert.equal(invented(at("전화 010 2345 6789로"), "01023456789"), "");
  assert.equal(invented(at("메모장 번호로 찾아 줘", { items: [{ v: "번호 4820-1933-75" }] }), "4820193375"), "");
  assert.equal(invented(at("메모장 번호로 찾아 줘", { sent: [{ note: "택배 번호 4820-1933-75" }] }), "4820193375"), "");
  assert.equal(invented(at("메모장 번호로 찾아 줘", { items: [{ v: "번호 4820-1933-75" }] }), "4820193357"), "4820193357");
});
test("dates, amounts and short numbers are the model's own work", () => {
  for (const t of ["2027-01-14", "20270114", "2027.01.14 15:00", "1,234,500원", "15000", "3층 201호", "서울 날씨"]) assert.equal(invented(at("다음 주 목요일로"), t), "", t);
});
test("a list that goes on is known until its next page was opened", () => {
  const items = [{ v: "기타 줄 갈기" }, { v: "다음 페이지" }];
  assert.equal(goesOn({ items, sent: [] }), "다음 페이지");
  assert.equal(goesOn({ items, sent: [{ label: "다음 페이지" }] }), "");
  assert.equal(goesOn({ items: [{ v: "다음 페이지는 준비 중입니다" }, { v: "더 보기 좋은 화면" }], sent: [] }), "");
  assert.equal(goesOn({ items: [{ v: "더보기" }], sent: [] }), "더보기");
});
test("a sum or a best told from a part of the list waits for the rest, a single price does not", () => {
  const items = [{ v: "우엉차", x: 200, y: 200 }, { v: "다음 페이지", x: 400, y: 420 }],
    p = (goal, sent = [{ action: "click", label: "차", effect: "none" }]) => ({ items, sent, words: "", context: { goal } }),
    d = { a: "result", text: "가장 싼 차는 우엉차, 4,000원입니다." };
  assert.equal(tooEarly(p("가장 싼 차가 뭐야?"), d), "goes_on");
  assert.notEqual(tooEarly(p("우엉차 얼마야?"), d), "goes_on");
  // After something was sent off, the way on has nothing to do with it.
  assert.notEqual(tooEarly(p("가장 싼 차가 뭐야? 그걸로 신청해 줘.", [{ action: "click", label: "신청하기", effect: "change" }]), d), "goes_on");
  assert.notEqual(tooEarly({ ...p("가장 싼 차가 뭐야?"), items: items.slice(0, 1) }, d), "goes_on");
});
test("a made-up number is asked about once, and what the person said is offered as digits", async () => {
  const page = { role: "user", content: [{ type: "text", text: "신청서 전화 칸에 공일공 이삼사오 육칠팔구 넣어 줘." }, { type: "image_url", image_url: { url: "data:image/jpeg;base64,AQID" } }] };
  const fill = (text) => JSON.stringify({ action: "fill", label: "전화", x: 400, y: 300, text, submit: false, effect: "none" });
  const asked = [], answers = [fill("010-1234-5678"), fill("010-2345-6789")];
  const e = engine({ infer: async (b) => (asked.push(JSON.stringify(b)), { choices: [{ finish_reason: "stop", message: { role: "assistant", content: answers[asked.length - 1] } }] }) });
  const r = await e.chat({ model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, page] });
  assert.match(r.choices[0].message.tool_calls[0].function.arguments, /010-2345-6789/u);
  assert.match(asked[0], /digitsSaid/u);
  assert.match(asked[0], /010-2345-6789/u);
  assert.equal(asked.length, 2);
  e.close();
});
test("a correction is told from other text", () => {
  for (const [a, b] of [["4820-1933-75", "4820193375"], ["010 2345 6789", "010-2345-6789"], ["우유", "우유 두 개"], ["김민수", "김민서"], ["2026-12-25", "2026.12.26"]]) assert.ok(corrects(a, b), a + " / " + b);
  for (const [a, b] of [["우유", "계란"], ["첫 줄입니다", "다음 이야기는 이렇습니다"], ["", "글"]]) assert.ok(!corrects(a, b), a + " / " + b);
});
// Two steps in one box, as the app reports them back.
const url = (n) => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + Buffer.from("picture" + n).toString("base64") } });
async function twice(first, second, more = []) {
  const asked = [], answers = [first, ...[second, ...more].map((x) => ({ action: "fill", label: "번호", x: 400, y: 300, submit: false, effect: "none", ...x }))].map((x) => JSON.stringify({ action: "fill", label: "번호", x: 400, y: 300, submit: false, effect: "none", ...x }));
  const e = engine({ infer: async (b) => (asked.push(JSON.stringify(b)), { choices: [{ finish_reason: "stop", message: { role: "assistant", content: answers[asked.length - 1] } }] }) });
  const base = [{ role: "system", content: "policy" }, { role: "user", content: [{ type: "text", text: "칸을 채워 줘." }, url(1)] }];
  const one = await e.chat({ model: MODEL, tools: [{ type: "function", function: tool }], messages: base });
  const call = one.choices[0].message;
  const two = await e.chat({ model: MODEL, tools: [{ type: "function", function: tool }], messages: [...base, call, { role: "tool", tool_call_id: call.tool_calls[0].id, content: "The screen changed. Check the result in the new image before continuing." }, { role: "user", content: [{ type: "text", text: "Latest screen." }, url(2)] }] });
  e.close();

  const args = two.choices[0].message.tool_calls?.[0]?.function.arguments;
  return { steps: args ? JSON.parse(args).steps : null, text: two.choices[0].message.content, asked };
}
test("a corrected line takes the place of the one before it", async () => {
  const r = await twice({ text: "김민수" }, { text: "김민서" });
  assert.equal(r.steps?.find((s) => s.action === "type").replace, true, r.text);
  assert.equal(r.asked.length, 2);
});
test("other text for a filled box is asked about once", async () => {
  const r = await twice({ text: "우유" }, { text: "계란" }, [{ text: "계란", replace: false }]);
  assert.equal(r.steps?.find((s) => s.action === "type").replace, undefined, r.text);
  assert.equal(r.asked.length, 3);
  assert.match(r.asked[2], /already holds the line/u);
});
test("several lines are never put in the place of one", () => {
  const { parse } = require("../core/decision.cjs");
  const fill = (text) => parse(JSON.stringify({ action: "fill", x: 400, y: 300, text, submit: false, replace: true, effect: "none" })).steps[1].replace;
  assert.equal(fill("한 줄"), true);
  assert.equal(fill("첫 줄\n둘째 줄"), undefined);
});
const { ownDay } = require("../core/figures.cjs");
// A month whose first day is a Monday, seven columns wide.
const MONTH = Array.from({ length: 31 }, (_, i) => ({ v: String(i + 1), x: 200 + 30 * (i % 7), y: 300 + 26 * Math.floor(i / 7), w: 14, h: 14 }));
const cal = (goal, sent = [], more = {}) => ({ items: [{ v: "2027년 3월", x: 290, y: 250, w: 80, h: 16 }, ...MONTH], context: { goal, ...more }, sent });
const pick = (d) => ({ action: "click", label: String(d), x: 200 + 30 * ((d - 1) % 7), y: 300 + 26 * Math.floor((d - 1) / 7) });
test("a day that nobody named and no page showed is a guess", () => {
  assert.equal(ownDay(cal("3월에 가는 산책에 우리 둘이 간다고 이름 남겨 줘."), pick(1)), "1");
  // The plan of that place was read on the way.
  assert.equal(ownDay(cal("3월에 가는 산책에 우리 둘이 간다고 이름 남겨 줘.", [{ whole: "강변 억새길\n3월 17일" }]), pick(17)), "");
  assert.equal(ownDay(cal("3월에 가는 산책에 우리 둘이 간다고 이름 남겨 줘.", [{ whole: "강변 억새길\n3월 17일" }]), pick(7)), "7");
  for (const goal of ["3월 5일로 해 줘", "다음 주 금요일에 받게 해 줘", "모레 갈게", "삼월 십칠일로 잡아 줘", "제일 빠른 날로 해 줘", "아무 날이나 괜찮아", "3/17로 해 줘", "월말로 잡아 줘"]) assert.equal(ownDay(cal(goal), pick(1)), "", goal);
  // Numbers that stand in no calendar are other things.
  assert.equal(ownDay({ items: MONTH.slice(0, 5), context: { goal: "두 개로 해 줘" }, sent: [] }, pick(2)), "");
  assert.equal(ownDay(cal("3월에 예약해 줘"), { action: "click", label: "예약하기", x: 200, y: 300 }), "");
});
test("about four minutes is no hour, and one of something stays one", () => {
  const f = require("../core/figures.cjs").about,
    d = (s) => f(s).map((x) => x.digits).join();
  assert.equal(d("한 사 분은 켜져 있게"), "약 4분");
  assert.equal(d("한 다섯 달 맡길 건데"), "약 5달");
  assert.equal(d("한 이십오 분 뒤에"), "약 25분");
  assert.equal(d("한 서른 명"), "약 30명");
  for (const s of ["한 시간만", "한 번만", "한 달만", "그 한 사람은", "강한 오 분", "한 분이 오셨어"]) assert.equal(d(s), "", s);
});
