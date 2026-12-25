"use strict";
// Longer writing and moving about with the keyboard. What could run or send
// something without being asked must still be held back.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { parse, instruction, keyboardGoes } = require("../core/decision.cjs"), progress = require("../core/progress.cjs"), { reasonFor } = require("../core/asks.cjs");
const p = (o) => parse(JSON.stringify(o)), fill = (text, more = {}) => p({ action: "fill", x: 300, y: 400, text, submit: false, effect: "none", ...more });
const code = (f) => { try { f(); return ""; } catch (e) { assert(reasonFor(e.code), e.code); return e.code; } };
const box = [0, 0, 1000, 1000], web = { id: 1, app: "chrome", title: "글", box }, note = { id: 2, app: "notepad", title: "메모", box }, term = { id: 3, app: "WindowsTerminal", title: "터미널", box, console: true }, chat = { id: 4, app: "KakaoTalk", title: "가람", box };
const key = (text, more = {}) => p({ action: "key", text, effect: "none", ...more }), enter = (label = "9번 버스 시간표") => key("enter", { label });
const state = (w, sent = [{ action: "key", text: "tab" }], more = {}) => ({ windows: [w], sent, marks: [["쉬는 날", 200, 300]], context: { goal: "버스 시간표 열어 줘" }, ...more });

test("a memo of several lines is typed as it is, and Enter never follows by itself", () => {
  const text = "장보기\n- 우유 2개\n- 달걀 1판\n\n1. 토요일 오전";
  const d = fill(text); assert.deepEqual(d.steps.map((s) => s.action), ["click", "type"]); assert.equal(d.steps[1].text, text);
  assert.equal(fill("가\r\n나").steps[1].text, "가\n나"); assert.equal(fill("가".repeat(1500)).steps.length, 2);
  assert.equal(code(() => fill("가".repeat(1501))), "long_text"); assert.equal(code(() => fill("가\n나", { submit: true })), "long_text"); assert.equal(code(() => fill("가".repeat(281), { submit: true })), "long_text");
});
test("not said means not sent", () => {
  assert.deepEqual(p({ action: "fill", x: 1, y: 1, text: "가", effect: "none" }).steps.map((s) => s.action), ["click", "type"]);
  assert.equal(code(() => p({ action: "fill", x: 1, y: 1, text: "가", submit: "true", effect: "none" })), "entry"); assert.equal(code(() => fill(" ")), "entry");
});
test("every line of a longer text is held to the same rules as a short one", () => {
  for (const bad of ["안녕\npowershell -c dir", "안녕\n- cmd /c del a", "메모\nhttp://a.example/x?y=1", "메모\n-rf", "a\n=1+1", "a\n- =1+1"]) assert(["command", "address"].includes(code(() => fill(bad))), bad);
  assert.equal(fill("제목\n---\n내용").steps.length, 2); assert.throws(() => fill("가\u202e나")); assert.throws(() => fill("가\u0007\n나"));
});
test("several lines only go where a line break is a line break", () => {
  const d = () => fill("가\n나"); assert.equal(code(() => keyboardGoes(state(note), d())), ""); assert.equal(code(() => keyboardGoes(state(web), d())), "");
  assert.equal(code(() => keyboardGoes(state(term), d())), "one_line");
  // Elsewhere the lines go in without the break, so nothing is sent half.
  for (const s of [{ windows: [], sent: [], context: { goal: "" } }]) { const f = d(); keyboardGoes(s, f); assert.equal(f.steps[1].text, "가, 나"); }
  { const f = d(); keyboardGoes(state(chat), f); assert.deepEqual(f.steps.slice(1).map((x) => x.text), ["가", "shift+enter", "나"]); } assert.equal(code(() => keyboardGoes(state(term), fill("가"))), "");
});
test("the keyboard moves the mark, and Enter has to say what it opens", () => {
  for (const [k, v] of [["Tab", "tab"], ["shift+tab", "shift+tab"], ["Escape", "escape"], ["Alt+Left", "alt+left"], ["F5", "ctrl+r"], ["down", "down"], ["Enter", ""], ["F12", ""], ["reload", "ctrl+r"]]) if (v) assert.equal(key(k).steps[0].text, v); else assert(code(() => key(k)), k);
  assert.equal(code(() => key("enter")), "enter_what"); assert.equal(enter().steps[0].text, "enter"); assert.equal(enter("삭제").steps[0].effect, "delete"); assert.equal(enter("결제하기").steps[0].effect, "pay");
  assert.equal(code(() => key("tab", { effect: "send" })), "entry");
});
test("Enter goes to a known window after a step of our own, never to a console", () => {
  assert.equal(code(() => keyboardGoes(state(web), enter())), "");
  assert.equal(code(() => keyboardGoes(state(term), enter())), "no_enter"); assert.equal(code(() => keyboardGoes(state({ ...term, console: undefined }), enter())), "no_enter");
  assert.equal(code(() => keyboardGoes(state(web, undefined, { marks: [] }), enter())), "no_enter"); assert.equal(code(() => keyboardGoes({ ...state(web), windows: [] }, enter())), "no_enter"); assert.equal(code(() => keyboardGoes(state(web, []), enter())), "no_enter");
  assert.equal(code(() => keyboardGoes(state(web, undefined, { marks: [["결제하기", 800, 800]] }), enter())), "no_enter");
  const d = enter(); keyboardGoes(state(chat), d); assert.equal(d.steps[0].effect, "send");
});
test("Enter after typing counts like sending the box", () => {
  const go = (label, marks = []) => { const d = enter("입력한 말"); keyboardGoes(state(web, [{ action: "fill", x: 300, y: 900, text: "가", label }], { marks }), d); return d.steps[0].effect; };
  assert.equal(go("검색"), "none"); assert.equal(go("메시지 입력"), "send"); assert.equal(go(undefined, [["댓글 추가", 310, 905]]), "send");
});
test("what the person ruled out stays ruled out with the keyboard too", () => {
  const s = { ...state(web), context: { goal: "버스 표를 찾아 줘. 결제는 하지 마" } }; assert.equal(code(() => keyboardGoes(s, enter("결제하기"))), "forbidden");
});
test("a longer text on the screen is found by its pieces", () => {
  const { shows } = progress;
  const long = "오늘 회의에서 정한 내용입니다. 다음 주 월요일까지 초안을 보내기로 했습니다.\n참석자는 네 명입니다.";
  assert.equal(shows({ whole: "제목 없음\n다음 주 월요일까지\n초안을 보내기로 했습니다" }, long), true); assert.equal(shows({ whole: "제목 없음\n파일 편집 보기" }, long), false);
});
test("the instructions show the line break as the model has to write it", () => { assert(instruction.includes("characters, \\n between lines")); assert(!instruction.includes("\\\\n")); });
test("a window number written as a word still counts, a wrong one does not", () => {
  assert.equal(p({ action: "window", id: "2", do: "front" }).steps[0].text, "window 2 front"); for (const id of ["0", "-1", "2a", "", 0, 1.5, true]) assert.equal(code(() => p({ action: "window", id, do: "front" })), "entry", String(id));
  assert.equal(code(() => p({ action: "ask", x: 1, y: 1, text: "가".repeat(300), effect: "send" })), "long_question");
});
test("several controls further in one go, but only for keys that move the mark", () => {
  assert.equal(key("tab", { times: 4 }).steps.length, 4); assert.equal(key("down", { times: 40 }).steps.length, 6); assert.equal(key("tab", { times: 0 }).steps.length, 1); assert.equal(key("esc", { times: 5 }).steps.length, 1);
  assert.equal(p({ action: "key", text: "enter", label: "열기", times: 3, effect: "none" }).steps.length, 1);
});
test("a mark too thin to see may move on twice more, another key without effect may not", () => {
  const view = { frame: "a", words: "가\n나" }, un = { feedbackInfo: { uncertain: true }, ...view };
  const refuse = (sent, d) => progress.refuse({ sent, windows: [web], context: { goal: "시간표" }, ...view }, d), tab = { action: "key", text: "tab", ...un };
  assert.equal(refuse([tab], key("tab")), ""); assert.equal(refuse([tab, tab], key("tab")), ""); assert.equal(refuse([tab, tab, tab], key("tab")), "same_key"); assert.equal(refuse([{ ...tab, times: 3 }], key("tab")), "same_key");
  assert.equal(refuse([{ ...tab, text: "pagedown" }], key("pagedown")), "same_key");
});
test("walking there with the keyboard is offered once, and only as the last way inside", () => {
  const wider = require("../core/wider.cjs"), view = { frame: "a", words: "쉬는 날\n새로 들어온 책" }, dead = { action: "click", label: "쉬는 날", x: 200, y: 300, effect: "none", feedbackInfo: { uncertain: true }, ...view };
  const look = (o, more = {}, sent = [dead, dead]) => wider.read({ sent, windows: [web], context: { goal: "쉬는 날 알려 줘" }, asked: [], ...view, ...more }, JSON.stringify({ finished: "a", ...o }));
  assert.match(look({ ways: "키보드로 열기" }).next, /tab/); assert.match(look({ ways: "맨 아래까지 내려 보기" }).next, /맨 아래/); assert.match(look({ ways: "맨 아래까지 내려 보기" }, { whole: "이 목록은 키보드로만 움직입니다." }).next, /tab/);
  const held = { action: "wait", asked: { code: "same_control", tried: { action: "click", label: "쉬는 날" } }, ...view }, page = { whole: "이 화면의 목록은 기보드로안 움직입니다." };
  assert.match(look({ next: "검색 상자에 입력" }, page, [dead, held]).next, /tab/); assert.match(look({ next: "검색 상자에 입력" }, page, [dead]).next, /검색/);
  assert.equal(look({ ways: "키보드로 열기" }, {}, [dead, dead, { action: "key", text: "tab", ...view }]), null); assert.equal(look({ ways: "키보드로 열기" }, { windows: [] }), null);
});
test("a long memo is only mentioned by its beginning and is no search", () => {
  const finish = require("../core/finish.cjs"), wider = require("../core/wider.cjs"), long = "첫 줄입니다\\n" + "가나다 ".repeat(200);
  const said = finish.emptySearch({ sent: [{ action: "fill", text: long, submit: false, frame: "a" }, { action: "fill", text: "겨울 엽서", submit: true, frame: "b", feedbackInfo: { confirmed: true } }], frame: "c", items: [{ v: "검색 결과가 없습니다." }], windows: [web], context: { goal: "엽서 찾아 줘" } });
  assert.match(said, /found nothing/); assert(!said.includes("가나다"), said);
  const p0 = { sent: [{ action: "fill", x: 1, y: 1, text: long, effect: "none", feedbackInfo: { uncertain: true }, frame: "a" }], frame: "a", windows: [web], context: { goal: "메모" }, asked: [] };
  assert(wider.failed(p0).join().length < 120);
});
test("a page is loaded again once, only after waiting in vain, and never over typed words", () => {
  const { loadsAgain } = require("../core/decision.cjs"), open = { action: "click", label: "배편", x: 200, y: 300 }, wait = { action: "wait" }, again = { action: "key", text: "reload" }, typed = { action: "fill", text: "가나다", x: 300, y: 400, submit: false };
  const go = (...sent) => code(() => loadsAgain(state(web, sent.map((s, i) => ({ frame: "f" + i, feedbackInfo: { confirmed: true }, ...s }))), key("reload")));
  assert.equal(go(open, wait), ""); assert.equal(go(wait), ""); assert.equal(go(open), "not_stuck");
  assert.equal(go(open, wait, again, wait), "same_key"); assert.equal(go(open, wait, again, open, wait), ""); assert.equal(go(wait, again, wait), "same_key");
  assert.equal(go(open, typed, wait), "not_stuck"); assert.equal(go(typed, open, wait), ""); assert.equal(go({ ...typed, submit: true }, wait), "");
  assert.match((reasonFor("waiting") && require("../core/asks.cjs").explain("waiting")).why, /"reload"/);
});
