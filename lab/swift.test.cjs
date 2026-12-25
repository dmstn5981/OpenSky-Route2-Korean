"use strict";
// The lane of the words, the hands for drawing and building, and the ways of the app for them. No model is asked here.
const test = require("node:test"), assert = require("node:assert/strict");
const swift = require("../core/swift.cjs"), hands = require("../core/hands.cjs"), { parse, requestFor } = require("../core/decision.cjs");
const strokes = require("../keyboard0914/app/strokes.js"), scene = require("../keyboard0914/app/scene.js"), places = require("../keyboard0914/app/places.js"), openWindows = require("../keyboard0914/app/open-windows.js"), { validateModel } = require("../keyboard0914/app/commands.js");
const all = [0, 0, 1000, 1000], web = { id: 1, app: "chrome", title: "편지 - Chrome", box: all }, mail = { ...web, typing: "본문" }, memo = { id: 2, app: "notepad", title: "메모", box: all }, term = { id: 3, app: "cmd", title: "cmd", console: true, box: all };
const said = (o, words = "", list = [web, memo], more) => swift.steps(JSON.stringify({ do: o }), words, list, more);
test("steps that need no picture become the connector's own steps", () => {
  assert.deepEqual(said([{ win: 2, to: "left" }]), { acts: [{ action: "window", id: 2, do: "left", effect: "none" }], look: false });
  assert.deepEqual(said([{ go: "search", words: "제주 날씨" }]).acts, [{ action: "open", text: "web 제주 날씨", effect: "none" }]);
  assert.deepEqual(said([{ open: "계산기", to: "right" }]).acts[0].to, "right");
  assert.equal(said([{ say: "네, 듣고 있습니다." }]).say, "네, 듣고 있습니다.");
});
test("what is no certain step is left to the lane that looks", () => {
  for (const o of [[{ win: 9, to: "front" }], [{ win: 1, to: "burn" }], [{ win: 0, to: "full" }], [{ key: "enter" }], [{ key: "delete" }], [{ click: "보내기" }], [{ go: "가게" }], [{ go: "search", words: "" }], [{ go: "search", words: "가", engine: "네이버" }], [{ erase: true }], [{ build: "집" }], []]) assert.equal(said(o), null, JSON.stringify(o));
  for (const t of ["", "모르겠습니다", "{", '{"do":7}']) assert.equal(swift.steps(t, "", [web]), null);
  assert.deepEqual(said([{ look: true }]), { acts: [], look: true });
});
test("a window is closed only when that was said, and a console never", () => {
  assert.equal(said([{ win: 2, to: "close" }], "메모 보여 줘"), null); assert.equal(said([{ win: 2, to: "close" }], "메모 닫아 줘").acts[0].do, "close");
  assert.equal(said([{ win: 3, to: "close" }], "명령창 닫아 줘", [term]), null); assert.equal(said([{ win: 3, to: "front" }], "명령창 앞으로", [term]), null);
});
test("dictated words go only where the keyboard is known to stand in a text box", () => {
  assert.equal(said([{ type: "안녕" }]), null); assert.equal(said([{ type: "안녕" }], "", [{ ...term, typing: "x" }]), null);
  assert.deepEqual(said([{ type: "안녕" }], "", [mail]).acts, [{ action: "type", text: "안녕", effect: "none" }]);
  const r = said([{ open: "메모장" }, { type: "우유" }], "", [mail]); assert.deepEqual([r.acts.length, r.look], [1, true]);
});
test("words for the end go behind what stands there", () => {
  const a = said([{ type: "\n김하나 드림", at: "end" }], "", [mail]).acts[0]; assert.equal(a.end, true);
  const s = parse(JSON.stringify(a)).steps; assert.deepEqual(s, [{ action: "press", text: "ctrl+end", effect: "none" }, { action: "type", text: "\n김하나 드림", effect: "none" }]); validateModel(s);
});
test("a clear first sentence keeps its steps when more is said, unless it is taken back", () => {
  const kept = { words: "메모장 열어 줘.", out: { acts: [{ action: "open", text: "메모장", effect: "none" }], look: false } }, look = { acts: [], look: true };
  assert.deepEqual(swift.began(kept, "메모장 열어 줘. 어제 쓴 글을 보고 싶어", look), { acts: kept.out.acts, look: true, began: true });
  for (const w of ["메모장 열어 줘. 아니 계산기", "메모장 열어 줘. 잠깐", "계산기 열어 줘. 크게", "메모장 열어 줘."]) assert.equal(swift.began(kept, w, look), look, w);
  const own = { acts: [{ action: "open", text: "계산기" }], look: false }; assert.equal(swift.began(kept, "메모장 열어 줘. 계산기도", own), own);
});
test("a step is told as done only when the windows show it", () => {
  const s = { action: "window", id: 2, do: "front" }; assert.equal(swift.shown({ windows: [web, memo] }, s), false); assert.equal(swift.shown({ windows: [memo, web] }, s), true);
  assert.equal(swift.shown({ windows: [web] }, { action: "window", id: 2, do: "close" }), true); assert.equal(swift.shown({ windows: [web, memo] }, { action: "window", id: 2, do: "close" }), false);
  assert.equal(swift.shown({ windows: [web] }, { action: "open", text: "계산기", ids: [1] }), false);
});
test("the first look at a request reads the picture first, a later one what is known", () => {
  const p = { sent: [], course: true, url: "data:image/png;base64,AA==", canZoom: true, context: { thisComputer: "PC", goal: "소리가 안 나" } }, kinds = (q) => requestFor(q, "low").messages.slice(1).flatMap((m) => m.content).map((c) => (c.type === "text" ? (/knowHow/.test(c.text) ? "manual" : "goal") : "picture"));
  assert.deepEqual(kinds(p), ["picture", "manual", "goal"]); assert.deepEqual(kinds({ ...p, sent: [{ action: "wait" }] }), ["manual", "picture", "goal"]); assert.deepEqual(kinds({ ...p, course: false }), ["manual", "picture", "goal"]);
  assert.deepEqual(kinds({ ...p, context: { goal: "케이크 주문해 줘" } }), ["picture", "goal"]);
});
test("a search address opens the app's own web search, and carries nothing that may not be typed", () => {
  const go = (text) => parse(JSON.stringify({ action: "open", text, effect: "none" })).steps;
  const s = go("https://www.google.com/search?q=%EB%82%A0%EC%94%A8"); assert.equal(s[0].text, "web 날씨"); validateModel(s); assert.equal(places.parse(s[0].text).to, "https://www.google.com/search?q=%EB%82%A0%EC%94%A8");
  for (const t of ["https://www.google.com/search?q=cmd+/c+del", "https://www.google.com/search?q=http://1.2.3.4/x", "https://example.com/a?q=1", "https://a:b@example.com/", "https://example.com:81/", "https://example.com/x.exe"]) assert.throws(() => go(t), t);
});
test("the delete key takes out words in a box, and counts as deleting where files are", () => {
  const { keyboardGoes } = require("../core/decision.cjs"), eff = (app) => { const d = parse('{"action":"key","text":"delete","effect":"none"}'); keyboardGoes({ windows: app ? [{ id: 1, app, title: "x", box: all }] : [], sent: [], context: {} }, d); return d.steps[0].effect; };
  assert.equal(eff("notepad"), "none"); assert.equal(eff("explorer"), "delete"); assert.equal(eff(""), "delete");
});
test("the app takes only drawings and bodies it knows, and nothing else in their place", () => {
  assert(strokes.is("draw clear")); assert(!strokes.parse("draw\nrm -rf /")); assert(!scene.parse("scene\nimport os")); assert(!scene.parse("scene\nadd box a 0,0,0 1,1,1 red; exec"));
  assert(scene.parse("scene\nview back")); assert.throws(() => validateModel([{ action: "open", text: "scene\nimport os", effect: "none" }])); assert(hands.is("draw clear"));
});
test("windows are placed whole or by halves, and no other way", () => {
  assert.deepEqual(Object.keys(openWindows).includes("parse"), true);
  for (const to of ["front", "full", "left", "right", "top", "bottom", "away", "close"]) assert(openWindows.parse("window 4 " + to), to);
  for (const t of ["window 4 burn", "window 0 full", "window -1 front", "window 4"]) assert(!openWindows.parse(t), t);
});
test("when the whole is not certain, a clear first sentence is asked about alone", async () => {
  const say = { "메모장 열어 줘.": '{"do":[{"open":"메모장"}]}', "메모 닫아 줘.": '{"do":[{"win":2,"to":"close"}]}' };
  const l = swift.lane({ ask: async (b) => ({ choices: [{ message: { content: say[JSON.parse(b.messages[1].content).said] || '{"do":[{"look":true}]}' } }] }) });
  assert.deepEqual(await l.head("메모장 열어 줘. 어제 쓴 글을 보고 싶어", [web, memo], [], {}), { acts: [{ action: "open", text: "메모장", effect: "none" }], look: true, began: true });
  // Taken back, only one sentence, nothing certain in it, or a window that would be closed: nothing of it counts.
  for (const w of ["메모장 열어 줘. 아니 잠깐", "메모장 열어 줘.", "키보드 찾아 줘. 싼 걸로", "메모 닫아 줘. 그리고 다음 거 보여 줘"]) assert.equal(await l.head(w, [web, memo], [], {}), null, w);
});
test("days that are told from today on are counted, not guessed", () => {
  const f = require("../core/figures.cjs"), t = new Date(2027, 0, 12, 12), day = (g) => Object.values(f.meant(g, t) || {})[1];
  for (const [g, d] of [["다음 주 금요일에", "2027-01-22 금요일"], ["이번 주 월요일", "2027-01-11 월요일"], ["다다음 주 일요일", "2027-01-31 일요일"], ["내일모레", "2027-01-14 목요일"], ["사흘 뒤에", "2027-01-15 금요일"], ["이번 주말", "2027-01-16 토요일, 2027-01-17 일요일"], ["다음 주 일요일", "2027-01-24 일요일"]]) assert.equal(day(g), d, g);
  // On a Sunday the week that began on Monday still runs, and years and short months are passed.
  assert.equal(Object.values(f.meant("다음 주 월요일", new Date(2026, 11, 27, 12)))[1], "2026-12-28 월요일"); assert.equal(Object.values(f.meant("3일 뒤", new Date(2027, 1, 27, 12)))[1], "2027-03-02 화요일");
  for (const g of ["케이크 주문해 줘", "금요일에 와", "3일 동안"]) assert.equal(f.meant(g, t), null, g);
  assert.equal(f.statedDay("오늘은 2027년 1월 5일 화요일입니다.").getDate(), 5); assert.equal(f.statedDay("오늘 2027년 2월 31일"), null); assert.equal(f.statedDay("2027년 1월 5일"), null);
});
test("the words lane knows what it is", () => { assert.match(swift.RULES, /you are OpenSky/); assert.match(swift.RULES, /You are not Claude/); });
test("a page that names its today is counted from there", () => {
  const { addObservation } = require("../core/observations.cjs"), p = { sent: [{ whole: "동네 공구함\n오늘은 1월 18일 월요일입니다." }], context: { goal: "다음 주 금요일에 빌려 줘" }, items: [] };
  addObservation(p, { words: "빌리기", targets: [], items: [] }); assert.deepEqual(p.context.daysMeant, { today: "2027-01-18 월요일", "다음 주 금요일": "2027-01-29 금요일" });
});
test("a window is placed before the hand builds, and only then", () => {
  const more = { blender: true }, order = (o, words = "") => said(o, words, [web, memo], more).acts.map((a) => a.hand || a.do || a.text);
  assert.deepEqual(order([{ build: "집" }, { win: 2, to: "full" }]), ["full", "build"]); assert.deepEqual(order([{ build: "집" }, { win: 2, to: "close" }], "다 만들고 메모 닫아 줘"), ["build", "close"]);
  assert.deepEqual(order([{ draw: "고양이", on: "desk" }, { win: 2, to: "left" }]), ["draw", "left"]); assert.deepEqual(order([{ win: 2, to: "right" }, { build: "집" }]), ["right", "build"]);
});
test("another side of the scene is shown without the hand that builds", () => {
  const o = said([{ turn: "other" }], "", [web], { blender: true }).acts[0]; assert.equal(o.text, "scene\nview other"); assert(scene.parse(o.text));
  assert.equal(said([{ turn: "other" }]), null); assert.equal(said([{ turn: "up" }], "", [web], { blender: true }), null);
});
test("a line without an end is thrown away, and what was whole before it stays", async () => {
  const same = "curve #ff00ff 6 " + "160,105 ".repeat(60), good = "blob #ffaa00 500,200 600,300 500,400 400,300\n";
  for (const [text, n] of [[same, 0], [good + same, 1]]) {
    const w = hands.work("draw", {}, async (b, signal, _, watch) => { watch(text); watch(text + "160,105 "); if (signal.aborted) throw Error("stopped"); return { choices: [{ message: { content: text } }] }; }, new AbortController().signal);
    assert.equal((await w.next(2)).length, n); assert(!w.fault);
  }
});
