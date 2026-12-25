"use strict";
// What came out of the first run of tasks f1 to f14. No model, no screen.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { parse, keyboardGoes, besideText, fromHistory } = require("../core/decision.cjs"), { refuse } = require("../core/progress.cjs"), { anotherName } = require("../core/finish.cjs");
const p = (o) => parse(JSON.stringify(o)), line = (v, x, y, w = 60, h = 14) => ({ v, x, y, w, h }), box = [0, 0, 1000, 1000];
const memo = "보리차 3,500원\n생강차 9,700원\n식혜 4,200원.\n끝", fill = () => p({ action: "fill", x: 463, y: 374, text: memo, submit: false, effect: "none" });
const state = (w) => ({ windows: w ? [w] : [], sent: [], marks: [], context: { goal: "메모에 적어 줘" } });
test("lines go in as one line where a break could send or nothing is known", () => {
  const long = p({ action: "fill", x: 463, y: 374, text: memo + "\n덤", submit: false, effect: "none" }), chat = { id: 4, app: "KakaoTalk", title: "가람", box };
  for (const [w, d, more] of [[null, fill(), ""], [chat, long, ", 덤"]]) { keyboardGoes(state(w), d); for (const t of [d.summary.text, d.steps[1].text]) assert.equal(t, "보리차 3,500원, 생강차 9,700원, 식혜 4,200원. 끝" + more); assert.match(d.reason, /one line/); }
  // In a known messenger the break is made with Shift, which sends nothing.
  const said = fill(); keyboardGoes(state(chat), said); assert.deepEqual(said.steps.slice(1).map((s) => s.text), memo.split("\n").flatMap((x, i) => (i ? ["shift+enter", x] : [x]))); assert(said.steps.every((s) => s.effect === "none")); assert.equal(said.summary.text, memo);
  const d = fill(); keyboardGoes(state({ id: 1, app: "chrome", title: "메모", box }), d); assert.equal(d.steps[1].text, memo);
  assert.throws(() => keyboardGoes(state({ id: 3, app: "WindowsTerminal", title: "터미널", box, console: true }), fill()), { code: "one_line" });
});
const seen = (label, y, more = {}) => ({ action: "click", label, x: 739, y, effect: "none", frame: "a", feedback: "", feedbackInfo: {}, words: "", items: [], ...more });
const now = (items, sent) => ({ items, words: items.map((o) => o.v).join("\n"), whole: "", marks: [], windows: [], sent, frame: "b", context: { goal: "알림 안 오게 하고 배터리도 아껴 줘" } });
test("words may follow a click into the box that showed nothing", () => {
  const sent = [seen("입력란", 374, { x: 463, feedbackInfo: { ineffective: true, uncertain: true }, feedback: "No visible change near the click." })];
  assert.equal(refuse(now([], sent), p({ action: "fill", x: 463, y: 375, text: "보리차", submit: false, effect: "none" })), "");
});
test("the first switch of another list is another switch", () => {
  const grid = (n) => Buffer.from([180, 101, ...Array.from({ length: 18180 }, (_, i) => (i < n ? 200 : 10))]);
  const quiet = (w) => [line("집중", 190, 120), line("방해 금지", 190, 204), line(w, 739, 204, 20), line("아침 알람 7시", 190, 240), line("켜짐", 739, 240, 20)], power = [line("전원", 190, 120), line("절전", 190, 204), line("꺼짐", 739, 204, 20), line("빠른 충전", 190, 240), line("켜짐", 739, 240, 20)];
  const words = (l) => ({ words: l.map((o) => o.v).join("\n"), whole: l.map((o) => o.v).join("\n"), items: l }), ok = { feedbackInfo: { confirmed: true }, feedback: "The screen changed." };
  const sent = [seen("꺼짐", 204, { row: "방해 금지", ...ok, ...words(quiet("꺼짐")), grid: grid(0) }), seen("전원", 32, { x: 219, ...ok, ...words(quiet("켜짐")), grid: grid(60) })];
  const press = (row) => p({ action: "click", row, label: "꺼짐", x: 739, y: 204, effect: "none" });
  assert.equal(refuse({ ...now(power, sent), grid: grid(300) }, press("절전")), "");
  const garbled = power.map((o) => (o.v === "절전" ? { ...o, v: "절 x-l" } : o));
  assert.equal(refuse({ ...now(garbled, sent), grid: grid(300) }, press("절전")), "");
  // The same row on the page it was pressed on is still a repeat.
  assert.notEqual(refuse({ ...now(quiet("켜짐"), sent.slice(0, 1)), grid: grid(60) }, press("방해 금지")), "");
});
test("a close-up between a name and its value takes the name in", () => {
  const items = [line("엄중 장지 손보기", 201, 270), line("15,000원", 740, 271, 28), line("사슬 갈기", 188, 306, 33)], st = { x: 213, y: 20, w: 500, h: 500 };
  const row = besideText({ items }, st, 463, 270); assert(row.x <= 171 && row.x + row.w >= 754 && row.w <= 750, JSON.stringify(row));
  // Too far apart for one close-up: then at least the words stand in it whole.
  const far = [line("엄중 장지 손보기", 101, 270), line("15,000원", 940, 271, 28)], part = besideText({ items: far }, st, 463, 270); assert(part.x <= 71 && part.w === 500 && part.x + 500 >= 463, JSON.stringify(part));
  for (const list of [[], [line("가운데", 460, 270)]]) assert.deepEqual(besideText({ items: list }, st, 463, 270), { x: 213, w: 500 });
});
test("what stands at one height is told as one row, and a close-up says what it cut off", () => {
  const { addObservation } = require("../core/observations.cjs"), items = [line("바람 넣기", 176, 194), line("사슬 갈기", 176, 300), line("그냥", 694, 195, 20), line("22,000원", 694, 301, 26)], view = (more) => ({ sent: [], actions: ["click"], windows: [], context: { goal: "체인 값 알려 줘", sent: [] }, ...more });
  const a = view(); addObservation(a, { words: items.map((o) => o.v).join("\n"), items }); assert.equal(a.context.untrustedOCR, "바람 넣기 | 그냥\n사슬 갈기 | 22,000원"); assert(!a.whole.includes(" | ")); assert.equal(a.context.untrustedRowsOnFullScreen, undefined);
  const zoom = { action: "zoom", box: { x: 100, y: 200, w: 500, h: 300 }, items, words: "", feedbackInfo: {} }, b = view({ detail: true, sent: [zoom] }); addObservation(b, { words: "사슬 갈기", items: [line("사슬 갈기", 150, 330)] }); assert.equal(b.context.untrustedRowsOnFullScreen, "사슬 갈기 | 22,000원");
});
test("a name that was read as scraps does not send the press elsewhere, a real other word does", () => {
  const { aim } = require("../core/aim.cjs"), w = (v, x, y) => ({ ...line(v, x, y, 14, 13), words: [{ v, l: x - 7, w: 14 }] }), menu = w("집중", 172, 31), s = { action: "click", label: "집중", x: 167, y: 228 };
  for (const v of ["지 八", "저 °", "절 x-l", "XI 八"]) assert.equal(aim({ items: [menu, w(v, 168, 228)], sent: [] }, s, "click"), null, v);
  for (const v of ["연결", "1층", "A동"]) assert.match(aim({ items: [menu, w(v, 168, 228)], sent: [] }, s, "click").off, /was read at x 172, y 31/, v);
});
test("back from the next entry is a new step also when the entry shares most words with its list", () => {
  const grid = (n) => Buffer.from([180, 101, ...Array.from({ length: 18180 }, (_, i) => (i < n ? 200 : 10))]), text = (...l) => ({ words: l.join("\n"), whole: l.join("\n"), items: l.map((v, i) => line(v, 190, 120 + 35 * i)) }), ok = { feedbackInfo: { confirmed: true }, feedback: "The screen changed." };
  const list = { ...text("방 고르기", "바람방", "여섯 사람", "구름방", "여덟 사람", "나무방", "여섯 사람", "이전 화면으로"), grid: grid(0) }, room = (name, cost, n, size = "여섯 사람까지") => ({ frame: name, ...text(name, size, "한 시간에 " + cost + "원입니다.", "큰 화면이 있습니다.", "이전 화면으로"), grid: grid(n) });
  const a = room("구름방", "13,000", 130, "여덟 사람까지"), b = room("나무방", "10,000", 170), back = (from) => seen("이전 화면으로", 261, { x: 434, ...ok, ...from }), into = (name, y) => seen(name, y, { x: 171, ...ok, ...list });
  const s = p({ action: "click", label: "이전 화면으로", x: 434, y: 261, effect: "none" }), at = (view, sent) => ({ ...now(view.items, sent), ...view });
  assert.equal(refuse(at(b, [into("구름방", 194), back(a), into("나무방", 229)]), s), "");
  assert.notEqual(refuse(at(a, [into("구름방", 194), back(a), into("구름방", 194)]), s), "");
});
test("the hint about other words is for questions, after the first step", () => {
  const q = (goal, sent = [{}]) => anotherName({ sent, context: { goal } });
  assert(q("브레이크 고치는 데 얼마 드는지 알려 줘.")); assert.equal(q("브레이크 고치는 데 얼마 드는지 알려 줘.", []), ""); assert.equal(q("와이파이 켜 줘."), "");
});
test("the sharp picture is for the text reader alone", () => {
  const tool = structuredClone(require("../keyboard0914/app/commands").tool), url = "data:image/jpeg;base64,AAAA", sharp = "data:image/jpeg;base64,BBBBCCCC";
  const body = (more) => ({ model: "muse-glimmer-1.5", messages: [{ role: "system", content: "x" }, { role: "user", content: [{ type: "text", text: "버스 시간 알려 줘" }, { type: "image_url", image_url: { url, ...more } }] }], tools: [{ type: "function", function: tool }] });
  const h = fromHistory(body({ sharp }), () => null); assert.equal(h.sharp, sharp); assert.equal(h.url, url);
  assert.equal(fromHistory(body({ sharp: "http://x" }), () => null).sharp, undefined); assert.equal(fromHistory(body({}), () => null).sharp, undefined);
});
test("back to the window that was just left is asked about once, with the words that stood in it", () => {
  const windows = require("../core/windows.cjs"), memo = { id: 2, app: "notepad", title: "할 일", box: [500, 300, 800, 700] }, site = { id: 1, app: "chrome", title: "집", box };
  const to = (id, top, whole) => ({ action: "window", id, do: "front", top: { id: top, title: "" }, whole }), read = "우리 집\n부엌 불 끄기\n현관 켜 두기";
  const p = (sent, list = [site, memo], asked = []) => ({ windows: list, sent, asked, whole: "우리 집\n난방" }), s = { id: 2, do: "front" };
  assert.equal(windows.refuse(p([to(1, 2, read)]), s), "just_left");
  assert.equal(windows.readThere(p([to(1, 2, read)])), "부엌 불 끄기\n현관 켜 두기");
  assert.equal(windows.refuse(p([to(1, 2, read)], undefined, [{ code: "just_left" }]), s), "");
  // Something was done in between, another window is meant, or the step before did not work.
  assert.equal(windows.refuse(p([to(1, 2, read), { action: "click", x: 5, y: 5, top: { id: 1 }, whole: "" }]), s), "");
  assert.equal(windows.refuse(p([to(1, 3, read)]), s), "");
  assert.equal(windows.refuse(p([to(2, 1, read)], [memo, site]), { id: 1, do: "front" }), "just_left");
});
test("a switch that was turned is told at every later step, also on another page", () => {
  const { addObservation } = require("../core/observations.cjs"), items = [line("안방 난방", 190, 194), line("현관 문", 190, 240)], turns = [{ item: "거실 난방", was: "켜짐", now: "꺼짐" }];
  const p = { sent: [], actions: ["click"], windows: [], context: { goal: "난방 끄고 문 잠가 줘", sent: [] }, turns }, q = { ...p, turns: [], context: { ...p.context } };
  addObservation(p, { items, words: items.map((o) => o.v).join("\n") }); addObservation(q, { items, words: items.map((o) => o.v).join("\n") });
  assert.deepEqual(p.context.switchedSoFar.rows, turns); assert.match(p.context.switchedSoFar.now, /answer now/); assert.equal(q.context.switchedSoFar, undefined);
});
test("a page that was read down to its end is not opened again to read it once more", () => {
  const wider = require("../core/wider.cjs"), ok = { feedbackInfo: { confirmed: true } }, still = { feedbackInfo: { uncertain: true } }, web = { id: 1, app: "chrome", title: "공방", box };
  const view = (n, words) => ({ frame: "f" + n, words, whole: words }), list = view(1, "방 고르기\n구름방\n나무방"), room = view(2, "구름방\n여덟 사람까지\n큰 화면"), none = view(3, "검색 결과가 없습니다.");
  const open = { action: "click", label: "구름방", x: 171, y: 264, effect: "none", ...ok, ...list }, wheel = { action: "scroll", x: 400, y: 400, dy: 450, effect: "none", ...still, ...room }, find = { action: "fill", text: "프린터", x: 800, y: 31, submit: true, effect: "none", ...ok, ...room };
  const p = (sent) => ({ sent, windows: [web], context: { goal: "구름방에 프린터 있어?" }, asked: [], ...none }), said = JSON.stringify({ finished: "a", next: "이전 화면으로", ways: "이전 화면으로 돌아가 구름방 상세를 다시 열어 끝까지 확인 | 처음 오신 분께에서 시설 안내 확인" });
  assert.deepEqual(wider.readOut(p([open, wheel, find])), ["구름방"]);
  assert.match(wider.read(p([open, wheel, find]), said).next, /^처음 오신 분께/);
  // It was not read to its end, so opening it again can still tell something.
  assert.deepEqual(wider.readOut(p([open, find])), []);
  assert.match(wider.read(p([open, find]), said).next, /구름방 상세/);
});
test("a plain fact read on the way goes out at once, a missing part or a number from nowhere is held against the goal", () => {
  const { tooEarly } = require("../core/finish.cjs"), step = (label, whole) => ({ action: "click", label, x: 1, y: 1, effect: "none", feedbackInfo: { confirmed: true }, frame: label, whole, words: whole });
  const p = (goal, more = {}) => ({ actions: ["click", "wait"], windows: [], asked: [], frame: "now", items: [line("토마토 모종", 190, 230), line("3,200원", 690, 230)], words: "토마토 모종\n3,200원", whole: "토마토 모종\n3,200원", sent: [step("늦은 봄", "심는 때"), step("심을 것", "토마토는 5월 초에 심습니다.")], context: { goal, untrustedOCR: "토마토 모종 | 3,200원" }, ...more }), said = (text) => ({ a: "result", text }), two = "토마토는 언제 심고 모종 값은 얼마야?";
  assert.equal(tooEarly(p(two), said("5월 초에 심고, 모종은 3,200원입니다.")), "");
  assert.equal(tooEarly(p(two), said("토마토 모종은 3,200원입니다.")), "check");
  assert.equal(tooEarly(p(two), said("6월 초에 심고, 모종은 3,200원입니다.")), "check");
  assert.equal(tooEarly(p("제일 싼 모종이 얼마야?"), said("토마토 모종이 3,200원입니다.")), "check");
});
test("an answer that was held against the goal once is not asked about again when it stays the same", () => {
  const { tooEarly } = require("../core/finish.cjs"), p = (held) => ({ actions: ["click", "wait"], windows: [], asked: [], held, items: [line("햇살방", 190, 230)], words: "햇살방", whole: "햇살방", sent: [{ action: "click", label: "햇살방", x: 1, y: 1, effect: "none", feedbackInfo: { confirmed: true } }], context: { goal: "토요일 예약 값이 모두 얼마인지 계산해 줘", untrustedOCR: "햇살방" } }), d = { a: "result", text: "햇살방은 한 시간에 6,000원이므로 세 시간에 18,000원입니다." };
  assert.equal(tooEarly(p(""), d), "check"); assert.equal(tooEarly(p(d.text), d), ""); assert.equal(tooEarly(p(d.text.replace("18,000", "12,000")), d), "check");
  const off = { a: "result", text: "거실 난방을 끄고 문을 잠갔습니다." };
  const q = (held) => ({ ...p(held), context: { goal: "거실 난방 끄고 문 잠가 줘", untrustedOCR: "햇살방" } });
  assert.equal(tooEarly(q("거실 난방을 켜고 문을 잠갔습니다."), off), "check"); assert.equal(tooEarly(q(off.text), off), "");
});
