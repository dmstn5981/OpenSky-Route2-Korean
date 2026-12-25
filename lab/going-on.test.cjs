"use strict";
// Working through lists and pages: what is a new step, what is a repeat, and what is told on the way.
// No model, screen, port or input.
const { test } = require("node:test"), assert = require("node:assert/strict");
const panel = require("../core/panel.cjs"), { refuse } = require("../core/progress.cjs"), { parse } = require("../core/decision.cjs"), wider = require("../core/wider.cjs"), finish = require("../core/finish.cjs");
const OK = { confirmed: true, feedback: "The screen changed." };
const line = (v, x, y) => ({ v, x, y, w: 60, h: 13, words: [{ v, l: x - 30, w: 60 }] });
const page = (title, ...rows) => [line(title, 190, 120), ...rows.map((v, i) => line(v, 190, 200 + 40 * i)), line("다음 묶음", 463, 700)];
const shown = (items) => items.map((i) => i.v).join("\n");
const at = (items, sent = [], more = {}) => ({ items, words: shown(items), whole: shown(items), heading: items[0].v.replace(/\s/gu, ""), marks: [], frame: shown(items), context: { goal: "제일 싼 것 찾아 줘", sent: [] }, sent, actions: ["click", "fill", "scroll", "wait"], ...more });
const press = (p, label, x, y) => { const s = { action: "click", label, row: label, x, y, effect: "none" }; return { ...s, words: p.words, whole: p.whole, frame: p.frame, control: panel.remember(p, s), feedback: OK.feedback, feedbackInfo: OK }; };
const want = (label, x, y) => ({ a: "click", summary: { action: "click", label, row: label, x, y, effect: "none" } });
// Pictures as the app sees them: n cells of 18180 differ from the plain screen.
const grid = (n, from = 0) => Buffer.from([180, 101, ...Array.from({ length: 18180 }, (_, i) => (i >= from && i < from + n ? 200 : 10))]);
const doctors = page("의사 안내", "허리 보는 분", "귀 보는 분", "피부 보는 분", "눈 보는 분").filter((o) => o.v !== "허리 보는 분"), menu = page("작은 의원", "의사 안내", "쉬는 날", "차 세우는 곳"), one = page("귀 보는 분", "2층 1호", "월요일과 목요일", "쉬는 시간 있음");
// The text reader missed the first entry, so only the lines around it tell.
test("the first entry of the list that just opened may be pressed where the menu entry stood", () => {
  const first = { ...press(at(menu), "의사 안내", 190, 200), grid: grid(0) }, now = { grid: grid(200) };
  assert.equal(refuse(at(doctors, [first], now), want("허리 보는 분", 190, 200)), "");
  // The same words at the same place are still the same press.
  assert.notEqual(refuse(at(menu, [first], { grid: grid(0) }), want("의사 안내", 190, 200)), "");
});
test("a switch that only changed its own word is no new list", () => {
  const list = (w) => page("집 안 기기", w, "거실 등", "부엌 등"), first = { ...press(at(list("환풍기 켜기")), "환풍기 켜기", 190, 200), grid: grid(0) };
  assert.notEqual(refuse(at(list("환풍기 끄기"), [first], { grid: grid(90) }), want("환풍기 끄기", 190, 200)), "");
});
test("back on the next entry of a list is a new step, a switch pressed before from the same screen is not", () => {
  const list = at(page("의사 안내", "허리 보는 분", "귀 보는 분", "피부 보는 분"), [], { grid: grid(0) });
  const a = at(page("허리 보는 분", "1층 3호", "화요일과 금요일", "다음 달은 쉼"), [], { grid: grid(900) }), b = at(page("귀 보는 분", "2층 1호", "월요일과 목요일", "점심 뒤에 엶"), [], { grid: grid(1000) });
  const led = (p, label, x, y) => ({ ...press(p, label, x, y), grid: p.grid });
  const way = [led(list, "허리 보는 분", 190, 200), led(a, "다음 묶음", 463, 700), led(list, "귀 보는 분", 190, 240)];
  assert.equal(refuse({ ...b, sent: way }, want("다음 묶음", 463, 700)), "");
  // Back on the very page it was pressed on: going on from there once more is free, twice more is a repeat.
  assert.equal(refuse({ ...a, sent: [way[0], way[1]] }, want("다음 묶음", 463, 700)), "pressed");
  assert.notEqual(refuse({ ...a, sent: [...way, led(a, "다음 묶음", 463, 700), led(list, "귀 보는 분", 190, 240)] }, want("다음 묶음", 463, 700)), "");
  // The press before only changed something on the page and opened none.
  const on = at(page("허리 보는 분", "1층 3호", "화요일과 금요일", "다음 달은 쉼"), [], { grid: grid(950) });
  assert.equal(refuse({ ...b, sent: [led(a, "다음 묶음", 463, 700), led(on, "귀 보는 분", 190, 240)] }, want("다음 묶음", 463, 700)), "pressed");
  // Going from entry to entry is no step in vain, going round between known pages is.
  const more = [...way, led(b, "다음 묶음", 463, 700)];
  assert.equal(wider.points({ ...list, sent: more }), 0);
  const round = [...more, led(list, "귀 보는 분", 190, 240), led(b, "다음 묶음", 463, 700), led(list, "귀 보는 분", 190, 240), led(b, "다음 묶음", 463, 700)];
  assert(wider.points({ ...list, sent: round }) >= 3);
});
test("pages with little on them count as pages too, an opened menu does not", () => {
  const { ledAway } = require("../core/progress.cjs"), v = (items) => ({ whole: shown(items) });
  const shop = page("강가점", "저녁 7시까지", "월요일에 쉼", "빵집"), list = page("가게 찾기", "강가점 빵집", "언덕점 빵집", "한울 세탁소");
  assert.equal(ledAway({ size: "some", before: v(shop), after: v(list) }), true);
  assert.equal(ledAway({ size: "some", before: v(list), after: v([...list, line("열기", 300, 240), line("지우기", 300, 260), line("이름 바꾸기", 300, 280)]) }), false);
  assert.equal(ledAway({ size: "some", before: v(list), after: v(page("가게 찾기", "강가점 빵집 ✓", "언덕점 빵집", "한울 세탁소")) }), false);
});
test("values are asked for before a page is left when several are compared, and only then", () => {
  const p = (goal, sent = [{ action: "click" }]) => ({ context: { goal }, sent });
  assert.match(finish.jot(p("화분 중에 제일 싼 게 뭐야?")), /names of all candidates/);
  assert.equal(finish.jot(p("화분 중에 제일 싼 게 뭐야?", [])), "");
  assert.equal(finish.jot(p("환풍기 켜 줘")), "");
  assert.equal(finish.jot({ ...p("화분 중에 제일 싼 게 뭐야?"), readOnly: true }), "");
});
test("after two searches in vain and some pages it is asked whether a fact is given here at all", () => {
  const f = (text) => ({ action: "fill", text }), c = { action: "click", emptied: false }, gone = { action: "click", emptied: true };
  const p = (sent, goal = "회비가 얼마인지 알려 줘") => ({ context: { goal }, sent });
  assert.equal(finish.nowhere(p([f("회비"), gone, f("돈"), gone, c])), true);
  assert.equal(finish.nowhere(p([f("회비"), gone, c, c, c])), false, "one search is not enough");
  assert.equal(finish.nowhere(p([f("회비"), gone, f("돈"), gone])), false, "nothing else was opened yet");
  assert.equal(finish.nowhere(p([f("회비"), gone, f("돈"), gone, c], "환풍기 켜 줘")), false, "a task is no fact");
  assert.equal(finish.nowhere(p([f("회비"), gone, f("돈"), gone, c]), 3), false, "not again right after it was asked");
});
test("an answer without its brackets counts in any polite form, a promise or a question does not", () => {
  for (const t of ["겨울에는 열흘에 한 번이면 돼요.", "겨울에는 횟수를 줄이고 흙이 마르면 주세요.", "문은 아침 아홉 시에 열립니다."]) assert.equal(parse(t).a, "result", t);
  for (const t of ["이제 다음 쪽을 열어 볼게요.", "이 글을 먼저 열어 볼까요?", "값을 찾으려면 확인이 필요", "목록을 확인하겠습니다."]) assert.throws(() => parse(t), /format/, t);
});
test("an answer the overview look just gave is not asked about once more, another one is", () => {
  const p = { context: { goal: "제일 싼 화분 찾아서 이름이랑 값 알려 줘" }, sent: [{ action: "click", feedbackInfo: { confirmed: true } }], actions: ["click", "wait"], plan: { answer: "로즈마리가 5,000원으로 제일 쌉니다.", at: 1 } };
  assert.equal(finish.tooEarly(p, { a: "result", text: "로즈마리가 5,000원으로 제일 쌉니다." }), "");
  assert.equal(finish.tooEarly(p, { a: "result", text: "아이비가 6,000원으로 제일 쌉니다." }), "check");
  assert.equal(finish.tooEarly({ ...p, plan: null }, { a: "result", text: "로즈마리가 5,000원으로 제일 쌉니다." }), "check");
});
test("what an answer quotes, advises or lists does not make it a promise", () => {
  for (const t of [
    "접수했습니다. “밤마다 쿵쿵거려서 잠을 못 자겠어요.”라고 적었고, 화면에 “잘 받았습니다.”라고 표시됩니다.",
    "안 됩니다. 남은 공간은 1.8 GB뿐이라 더 올리려면 Plus로 업그레이드해야 합니다.",
    "전주 보통이 더 싸다. 강릉보다 2,500원 더 저렴하다.",
    "취소하면 이렇게 돌려받습니다.\n\n- 사흘 전까지: 전액\n- 하루 전: 90%",
    "준비물을 한 줄에 하나씩 적었습니다: 손전등, 장갑, 따뜻한 물",
    "작은방 난방은 지금 꺼짐 상태입니다. (설정 온도 18도)",
  ])
    assert.equal(parse(t).a, "result", t);
  for (const t of ["저장 버튼을 눌러야 합니다.", "바구니에 넣었습니다. 이어서 결제 버튼을 클릭하겠습니다.", "먼저 설정 화면을 열어 확인해야 합니다.", "지금 페이지를 불러오는 중입니다."]) assert.throws(() => parse(t), /format/, t);
});
test("an answer that only gives the rule, or says it cannot tell, is not the value", () => {
  const goal = "부산 가는 표 무르면 얼마 돌려받아?";
  assert.ok(finish.lacksValue(goal, "출발일까지 남은 기간에 따라 돌려받는 금액이 달라집니다. 하루 전에는 90%입니다."));
  assert.ok(!finish.lacksValue(goal, "25,200원을 돌려받습니다."));
  assert.ok(finish.admitsMiss("출발일이 알려지지 않아 정확한 금액은 정할 수 없으며, 표는 무르지 않았습니다."));
  assert.ok(!finish.admitsMiss("하루 전에는 10%를 뗍니다."));
});
test("a page looked at before is handed on in its rows, without the menus and without lists whose entry was taken", () => {
  const { addObservation } = require("../core/observations.cjs");
  const g = (n) => { const b = Buffer.alloc(2 + 180 * 101, 200); b[0] = 180; b[1] = 101; return b.fill(20, 2, 2 + n); };
  const menu = [["구름 상담소", 60, 30], ["바로가기", 34, 90], ["많이 본 글", 760, 90], ["오시는 길", 40, 120]],
    at = (l) => [...menu, ...l].map(([v, x, y, w = 60]) => ({ v, x, y, w, h: 12 }));
  const form = (who, more = []) => at([["만날 날 잡기", 200, 120], ["누구", 170, 200], [who, 290, 200], ["까닭", 170, 240], ["잠", 290, 240], ["잡기", 180, 300], ...more]),
    people = at([["사람들", 180, 120], ["하도윤", 170, 200], ["잠과 꿈", 330, 200], ["서다온", 170, 235], ["아이와 부모", 330, 235], ["이전 화면으로", 430, 280]]);
  const p = { context: { goal: "잠을 못 자서 그런데 맞는 분으로 잡아 줘." }, sent: [], items: [] };
  const see = (items, grid) => { const q = { ...p, context: { goal: p.context.goal }, frame: "f" + p.sent.length, grid }; addObservation(q, { words: items.map((o) => o.v).join("\n"), items }); return q; };
  const step = (items, grid, label, x, y) => { const q = see(items, grid); p.sent = [...p.sent, { action: "click", label, x, y, effect: "none", feedbackInfo: { confirmed: true }, frame: q.frame, grid, words: q.words, whole: q.whole, short: q.short, places: q.places }]; };
  step(at([["구름 상담소", 200, 120], ["오늘은 3월 2일입니다.", 220, 150], ["만날 날 잡기", 180, 200], ["사람들", 180, 235]]), g(0), "만날 날 잡기", 180, 200);
  step(form("아무나"), g(9000), "아무나", 290, 200);
  step(form("아무나", [["하도윤", 285, 230], ["서다온", 285, 260], ["민새벽", 285, 290]]), g(9300), "사람들", 186, 30);
  step(people, g(0), "이전 화면으로", 430, 280);
  step(form("아무나"), g(9000), "아무나", 290, 200);
  step(form("아무나", [["하도윤", 285, 230], ["서다온", 285, 260], ["민새벽", 285, 290]]), g(9300), "하도윤", 285, 230);
  const said = see(form("하도윤"), g(9100)).context.untrustedVisits, text = JSON.stringify(said);
  assert.match(text, /하도윤 \| 잠과 꿈 · 서다온 \| 아이와 부모/, "who it is and what for, together");
  assert.doesNotMatch(text, /많이 본 글|바로가기/, "menus stand everywhere");
  assert(!said.some((v) => v.before === 6), "the list whose entry was taken");
  assert(!said.some((v) => v.before === 5), "only values of the form that stands here");
});
