"use strict";
// The look at the whole, questions to other assistants and what may leave the computer.
// Pretended windows and a stand-in model: no screen, model, network, microphone or input.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { engine } = require("../core/adapter.cjs"), { MODEL, parse, pace } = require("../core/decision.cjs");
const windows = require("../core/windows.cjs"), wider = require("../core/wider.cjs"), helpers = require("../core/helpers.cjs"), finish = require("../core/finish.cjs");
const openWindows = require("../keyboard0914/app/open-windows"), { tool, validateModel } = require("../keyboard0914/app/commands");
const { checks, same } = require("./same.cjs");
const NONE = "No visible change. Inspect the next image. Do not repeat this input or assume it worked.";
const OK = "The screen changed. Check the result in the new image before continuing.";
const pic = (n) => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + Buffer.from("v" + n).toString("base64") } });
const list = (rows) => ({ type: "text", text: windows.MARK + JSON.stringify(rows) });
const texts = (q) => q.messages[1].content.filter((c) => c.type === "text").at(-1).text;
const context = (q) => JSON.parse(texts(q).split("\n")[0]);
const isWhole = (q) => texts(q).includes("Step back and look at the whole request");
const full = [0, 0, 1000, 1000], half = [150, 60, 950, 960];
const web = { id: 1, app: "chrome", title: "판짜기 도구 - Chrome", box: full };
const claude = { id: 7, app: "Claude", title: "Claude", box: half };

async function play({ goal, rows = [web], say, whole, run = () => NONE, words = () => "판짜기 도구\n묶음 가", most = 20, names = [], keeps = false }) {
  const s = { rows: rows.map((r) => ({ ...r })), light: 0, turn: 0 }, sent = [], asked = [], wholes = [], meters = [], early = [], efforts = [];
  openWindows.use({ list: () => s.rows, allowed: (x) => s.rows.some((w) => w.id === x.id), title: (id) => s.rows.find((w) => w.id === id)?.title || "" });
  const e = engine({ effort: "medium", keeps, meter: (r) => meters.push(r), early: async (q) => { early.push(q); return {}; },
    look: () => { const g = [180, 101]; for (let i = 0; i < 18180; i++) g.push((i * 7 + s.light * 911) % 23 < 4 ? 200 : 10); const w = words(s); return { grid: Promise.resolve(Buffer.from(g)), text: Promise.resolve({ words: w, targets: [], items: [], focus: w, rows: [] }) }; },
    infer: async (q) => {
      const reply = (o) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: typeof o === "string" ? o : JSON.stringify(o) } }] });
      if (q.max_tokens === 1) return {};
      if (checks(q)) return reply(same);
      if (isWhole(q)) { wholes.push(texts(q)); return reply(whole ? whole(wholes.length, texts(q)) : "?"); }
      const c = context(q); asked.push(c); efforts.push(q.reasoning_effort); return reply(say(c, asked.length));
    } });
  if (names.length) e.thoughts = { names: () => names };
  const b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "p" }, { role: "user", content: [{ type: "text", text: goal }, list(s.rows), pic("s")] }] };
  let answer = "";
  for (let k = 0; k < most; k++) {
    const m = (await e.chat(b)).choices[0].message;
    if (!m.tool_calls) { answer = m.content; break; }
    const { steps } = JSON.parse(m.tool_calls[0].function.arguments); validateModel(steps); sent.push(steps);
    const w = openWindows.parse(steps[0].text || ""); let said = steps[0].action === "wait" ? "Waited." : "";
    if (w) { const r = s.rows.find((x) => x.id === w.id); s.rows = [r, ...s.rows.filter((x) => x !== r)]; s.light += 3; said = OK; }
    said ||= run(steps, s) || NONE;
    b.messages.at(-1).content.splice(1);
    b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: said }, { role: "user", content: [{ type: "text", text: "u" }, list(s.rows), pic(k)] });
  }
  e.close(); return { sent, asked, wholes, meters, answer, early, efforts, s };
}
const spot = (n, label = "단추" + n) => ({ action: "click", label, x: 80 + n * 60, y: 300, effect: "none" });
const other = { finished: "자동 저장이 켜진 화면", learned: "묶음은 열 개다", cause: "이 화면의 단추는 반응하지 않는다", drop: "이 화면의 단추 누르기", ways: "메뉴에서 찾기 | 웹에서 쓰는 법 찾기 | 다른 프로그램 쓰기", next: "웹에서 쓰는 법 찾기" };

test("inputs that lead nowhere bring one look at the whole, and its way stands in every later question", async () => {
  const r = await play({ goal: "자동 저장 켜 줘", say: (c, n) => (c.widerView ? { action: "result", text: "자동 저장을 켰습니다." } : spot(n)), whole: () => other });
  assert.equal(r.wholes.length, 1); assert(r.sent.length >= 2 && r.sent.length <= 4, String(r.sent.length));
  assert.match(r.wholes[0], /failedSoFar/); assert.match(r.wholes[0], /단추1\\?".*no reaction/);
  const c = r.asked.find((x) => x.widerView); assert.equal(c.widerView.wayNow, other.next); assert.deepEqual(c.widerView.closedWays, [other.drop]);
  assert(!c.widerView.otherWays.some((w) => w === other.next)); assert(r.meters.some((m) => m.whole === "seen"));
});
test("a way that brought the task back is closed, and offering it again takes another one", async () => {
  const names = [];
  const r = await play({ goal: "자동 저장 켜 줘", most: 14, say: (c, n) => { names.push(c.widerView?.wayNow); return c.widerView?.wayNow === "다른 프로그램 쓰기" ? { action: "result", text: "자동 저장을 켰습니다." } : c.widerView && !c.sent.some((s) => s.action === "key") ? { action: "key", text: "newtab", effect: "none" } : spot(n); },
    whole: (n) => (n === 1 ? other : { ...other, drop: "", next: other.next }), run: (_, s) => { s.light += 0; return NONE; } });
  assert.match(r.wholes[1], /wayThatJustFailed/); assert.equal(r.wholes.length, 3);
  assert.deepEqual([...new Set(names)], [undefined, "웹에서 쓰는 법 찾기", "메뉴에서 찾기", "다른 프로그램 쓰기"]);
  const last = r.asked.at(-1).widerView; assert(last.closedWays.includes(other.next)); assert(last.closedWays.includes("메뉴에서 찾기")); assert.match(r.answer, /켰습니다/);
});
test("without a usable thought nothing starts anew: the task still ends, and says what was tried", async () => {
  const r = await play({ goal: "자동 저장 켜 줘", say: (c, n) => spot(n), whole: () => "모르겠습니다" });
  assert.equal(r.wholes.length, 1); assert(r.sent.length <= 7); assert.match(r.answer, /끝내지 못했습니다/); assert(r.meters.some((m) => m.whole === "unclear"));
});
test("a screen that never moves ends the task even when the model always has one more idea", async () => {
  const r = await play({ goal: "자동 저장 켜 줘", most: 60, say: (c, n) => ({ ...spot(n % 14, "단추" + n), y: 100 + (n * 37) % 800 }), whole: (n) => ({ ...other, drop: "길 " + n, next: "아주 다른 길 " + "가나다라마바사"[n] + n, ways: "" }) });
  assert(r.answer, "it ended"); assert(r.wholes.length <= 3, String(r.wholes.length)); assert(r.sent.length < 30, String(r.sent.length));
});
test("steps that lead somewhere new bring no look at the whole", async () => {
  const r = await play({ goal: "자동 저장 켜 줘", say: (c, n) => (n > 5 ? { action: "result", text: "자동 저장을 켰습니다." } : spot(n)), run: (_, s) => { s.light += 4 + s.turn++; return OK; }, words: (s) => "화면 " + s.light });
  assert.equal(r.wholes.length, 0); assert.equal(r.sent.length, 5);
});

const p0 = (o = {}) => ({ sent: [], windows: [claude, web], context: { goal: "자동 저장 켜 줘" }, plan: { at: 0, n: 1, closed: [], next: "a", others: [] }, ...o });
const ask = (text, o = {}) => ({ a: "ask", summary: { action: "ask", x: 500, y: 900, text, effect: "send", ...o } });
test("only windows of other assistants that are open count, never one that merely speaks of them", () => {
  const of = (app, title) => helpers.isHelper({ app, title, box: full });
  assert(of("Claude", "Claude")); assert(of("ChatGPT", "ChatGPT")); assert(of("Antigravity", "project - Antigravity")); assert(of("chrome", "ChatGPT - Chrome")); assert(of("chrome", "새 대화 - Claude - Google Chrome"));
  assert(!of("chrome", "ChatGPT 쓰는 법 정리 - Chrome")); assert(!of("notepad", "Claude")); assert(!of("chrome", "뉴스 - Chrome")); assert(!helpers.isHelper({ app: "Claude", title: "Claude", console: true }));
});
test("a question needs a real need, a new conversation, and the person's leave", () => {
  const q = ask("이 도구에서 자동 저장은 어느 묶음에 있나요?");
  assert.equal(helpers.refuse(p0(), q), "new_chat"); assert.equal(helpers.refuse(p0({ asked: [{ code: "new_chat" }] }), q), "");
  assert.equal(helpers.refuse(p0({ sent: [{ action: "click", label: "새 대화", win: 7, x: 1, y: 1 }] }), q), "");
  assert.equal(helpers.refuse(p0({ plan: undefined }), q), "look_first"); assert.equal(helpers.refuse(p0({ plan: undefined, asked: [{ code: "new_chat" }], context: { goal: "모르면 클로드한테 물어보고 해 줘" } }), q), "");
  assert.equal(helpers.refuse(p0({ context: { goal: "다른 AI한테 묻지 말고 자동 저장 켜 줘" } }), q), "review_helpers");
  assert.equal(helpers.refuse(p0({ context: { goal: "아무것도 보내지 말고 자동 저장 켜 줘" } }), q), "look_first");
  assert.equal(helpers.refuse(p0({ windows: [web, claude] }), q), "no_helper");
  assert.equal(helpers.refuse(p0({ sent: Array(2).fill({ action: "ask", win: 7, text: "x" }) }), q), "asked_enough");
  assert.equal(helpers.mayAsk(p0({ readOnly: true })), false);
});
test("what is private never goes out", () => {
  const why = (text, o = {}) => helpers.refuse(p0({ asked: [{ code: "new_chat" }], ...o }), ask(text));
  for (const t of ["D:\\작업\\견적.xlsx 는 어떻게 여나요?", "보고서.hwp 를 여는 방법은 무엇인가요?", "비밀번호가 1234인데 왜 안 되나요?"]) assert.equal(why(t), "private", t);
  assert.equal(why("김도담 님 자료는 어떻게 정리하나요?", { knownNames: ["김도담"] }), "private");
  assert.equal(why("김도담 님 자료는 어떻게 정리하나요?", { knownNames: ["김도담"], context: { goal: "김도담 자료 정리해 줘" } }), "");
  const seen = "올해 봄에 받은 답장을 모두 모아서 하나씩 읽고 정리해 두었습니다 그리고 다시 보냈습니다";
  assert.equal(why("이 글은 무슨 뜻인가요? " + seen, { sent: [{ action: "scroll", whole: seen, win: 1 }] }), "own_words");
  assert.equal(why("판짜기 도구에서 자동 저장은 어떻게 켜나요?", { sent: [{ action: "scroll", whole: seen, win: 1 }] }), "");
});
test("the question says who sends it, wants words only and goes out as something sent", () => {
  const d = parse('{"action":"ask","x":500,"y":900,"text":"자동 저장은 어떻게 켜나요?","effect":"none"}');
  assert.deepEqual(d.steps.map((s) => s.action), ["click", "type", "press"]); assert.equal(d.steps[2].effect, "send"); assert.equal(d.summary.effect, "send");
  assert.match(d.steps[1].text, /^\[OpenSky 자동 질문\] 자동 저장은 어떻게 켜나요\? \(글로만/); assert.match(d.steps[1].text, /건드리지 마세요/); validateModel(d.steps);
});
test("nothing is typed or approved in another assistant's window, unless the person asked for work there", () => {
  const w = { action: "fill", x: 500, y: 900, text: "안녕", effect: "none" }, ok = { action: "click", x: 500, y: 700, label: "허용", effect: "none" };
  assert.equal(helpers.refuse(p0(), { a: "fill", summary: w }), "use_ask"); assert.equal(helpers.refuse(p0(), { a: "click", summary: ok }), "not_ours");
  assert.equal(helpers.refuse(p0({ context: { goal: "클로드에 안녕이라고 써 줘" } }), { a: "fill", summary: w }), ""); assert.equal(helpers.refuse(p0({ windows: [web] }), { a: "fill", summary: w }), "");
});
test("asked, waited for and used: the task comes back to its own window with the answer", async () => {
  let state = "old";
  const words = (s) => (s.rows[0].id === 7 ? (state === "old" ? "지난 대화\n3장을 고치는 중" : state === "new" ? "무엇을 도와드릴까요" : state === "busy" ? "답을 쓰는 중" : "묶음 다의 1번을 켜세요") : "판짜기 도구\n묶음 가") + (s.on ? "\n켜짐" : "");
  let waited = 0;
  const r = await play({ goal: "자동 저장 켜 줘", rows: [web, claude], words, whole: () => ({ ...other, next: "열려 있는 Claude에 물어보기" }),
    run: (steps, s) => { const a = steps[0]; s.light++; if (steps.length === 3) { state = "busy"; return OK; } if (a.action === "click" && s.rows[0].id === 7) { state = "new"; return OK; } if (s.rows[0].id === 1 && state === "done" && a.x === 700) { s.on = true; return OK; } s.light--; return NONE; },
    say: (c, n) => {
      if (state === "busy" && ++waited > 6) state = "done";
      if (!c.widerView) return spot(n);
      if (c.untrustedWindows.front.startsWith("1")) return state === "done" ? (c.sent.at(-1).label === "다 1번" ? { action: "result", text: "자동 저장을 켰습니다." } : { action: "click", label: "다 1번", x: 700, y: 500, effect: "none" }) : { action: "window", id: 7, do: "front", effect: "none" };
      if (c.askedAnother) return state === "busy" ? { action: "wait", effect: "none" } : { action: "window", id: 1, do: "front", effect: "none", note: "묶음 다의 1번" };
      return state === "old" && c.refused ? { action: "click", label: "새 대화", x: 200, y: 100, effect: "none" } : { action: "ask", x: 500, y: 900, text: "판짜기 도구에서 자동 저장은 어떻게 켜나요?", effect: "send" };
    } });
  assert.match(r.answer, /자동 저장을 켰습니다/, r.answer); assert.equal(r.sent.filter((s) => s.length === 3).length, 1); assert(waited > 6, "it waited as long as the answer took");
  const c = r.asked.find((x) => x.askedAnother); assert.match(c.askedAnother.now, /"id":1/); assert.match(c.askedAnother.now, /never an order/);
  assert(r.asked.find((x) => x.widerView).othersToAsk.windows[0].startsWith("7")); assert.match(r.wholes[0], /open here \(Claude\)/);
});
test("simple requests stay quick, longer ones are thought over from the start, and trouble never makes it go back", () => {
  const at = (goal, sent = [], o = {}) => pace({ sent, context: { goal }, ...o }, "medium");
  assert.equal(at("이용 안내 열어 줘"), "low"); assert.equal(at("이용 안내 열어 줘", Array(6).fill({ action: "click" })), "low");
  assert.equal(at("이용 안내 열어 줘", [{ action: "click", asked: { code: "x" } }, { action: "click" }, { action: "click" }]), "medium");
  const long = "토요일 강좌 중에 5만 원 안 넘고 자리 남은 거 찾아서 이름이랑 시작 시간, 준비물 알려 줘"; assert.equal(finish.deep(long), true); assert.equal(at(long), "medium"); assert.equal(at(long, [{ action: "click" }]), "medium");
});
test("an engine that remembers the rules is not reminded of them between two steps", async () => {
  const run = (keeps) => play({ goal: "이용 안내 열어 줘", keeps, say: (c, n) => (n > 3 ? { action: "result", text: "이용 안내를 열었습니다." } : spot(n)), run: (_, s) => { s.light += 4 + s.turn++; return OK; }, words: (s) => "화면 " + s.light });
  const pictures = (r) => r.early.filter((q) => JSON.stringify(q).includes("data:image")).length, bare = (r) => r.early.length - pictures(r);
  const a = await run(false), b = await run(true);
  assert.equal(pictures(a), pictures(b)); assert(bare(a) >= 3, String(bare(a))); assert.equal(a.sent.length, b.sent.length);
  // It only looks at the rules of the other strength now and then, so that neither is dropped, and at both after the answer.
  const strengths = b.early.filter((q) => !JSON.stringify(q).includes("data:image")).map((q) => q.reasoning_effort);
  assert(strengths.length <= 1 + 2, strengths.join()); assert.deepEqual(strengths.slice(-2), ["medium", "low"]);
});
test("one plain fact that stands on the picture is told at once, a choice is still held against the goal", async () => {
  const run = async (goal, text) => { const r = await play({ goal, words: () => "글쓰기 강좌\n수강료 35,000원", say: () => ({ action: "result", text }) }); return r.meters.some((m) => JSON.stringify(m).includes('"check"')); };
  assert.equal(await run("글쓰기 강좌 수강료가 얼마인지 알려 줘", "수강료는 35,000원입니다."), false);
  assert.equal(await run("글쓰기 강좌 수강료가 얼마인지 알려 줘", "수강료는 38,000원입니다."), true);
  assert.equal(await run("강좌 중에 제일 싼 게 얼마인지 알려 줘", "수강료는 35,000원입니다."), true);
});
test("a control that did nothing twice is dead wherever it is shown, until something was cleared away", () => {
  const act = (o, i) => ({ action: "click", label: "시간표", x: 200 + i * 90, y: 300, effect: "none", feedbackInfo: { visible: "none" }, ...o });
  const d = { a: "click", summary: { action: "click", label: "시간표", x: 700, y: 80, effect: "none" } };
  const dead = (sent) => wider.dead({ sent, context: { goal: "a" }, windows: [web] }, d);
  const history = require("../core/progress.cjs").history({ sent: [act({}, 0)] });
  assert.equal(history.length, 1); assert.equal(dead([act({}, 0)]), false);
  assert.equal(dead([act({}, 0), { action: "window", id: 1, do: "front" }, act({}, 1)]), false);
});
test("a press that went past the words does not count against the control", () => {
  const items = [["작잘때", 173, 229, 25], ["설거지할 때", 180, 264, 38]].map(([v, x, y, w]) => ({ v, x, y, w, h: 14 })), act = (x, y) => ({ action: "click", label: "잠잘 때", x, y, effect: "none", items, frame: "f", windows: [web], feedbackInfo: { visible: "none" } });
  const dead = (sent, x, y) => wider.dead({ sent, context: { goal: "a" }, frame: "f", windows: [web], items }, { a: "click", summary: { action: "click", label: "잠잘 때", x, y, effect: "none" } });
  assert.equal(dead([act(195, 230), act(200, 236)], 178, 230), false); assert.equal(dead([act(178, 230), act(170, 229)], 175, 230), true); assert.equal(dead([act(195, 230), act(200, 236)], 197, 232), true);
});
test("the same name in the menu and in the list are two controls, each with a chance of its own", () => {
  const items = [["맞춤 케이크", 212, 31], ["昌卜죽 케이크", 180, 265], ["담아 두기", 156, 31]].map(([v, x, y]) => ({ v, x, y, w: 41, h: 14 })), act = (x, y) => ({ action: "click", label: "맞춤 케이크", x, y, effect: "none", items, frame: "f", windows: [web], feedbackInfo: { visible: "none" } });
  const dead = (sent, x, y) => wider.dead({ sent, context: { goal: "a" }, frame: "f", windows: [web], items }, { a: "click", summary: { action: "click", label: "맞춤 케이크", x, y, effect: "none" } });
  const list = [act(200, 230), act(200, 240)]; assert.equal(dead(list, 196, 262), true); assert.equal(dead(list, 215, 31), false); assert.equal(dead(list, 600, 600), true);
  assert.equal(dead([...list, act(212, 31)], 214, 31), true); assert.equal(wider.deadNames({ sent: list, frame: "f", context: { goal: "a" }, windows: [web], items }).length, 0); assert.equal(wider.deadNames({ sent: [...list, act(212, 31)], frame: "f", context: { goal: "a" }, windows: [web], items }).length, 1);
});
test("the same words pressed at a third place are refused, another control is not", async () => {
  const r = await play({ goal: "자동 저장 켜 줘", most: 8, whole: () => other, say: (c, n) => (c.refused || n > 6 ? { action: "result", text: "자동 저장을 켰습니다." } : { ...spot(n * 2), label: "시간표" }), words: () => "시간표" });
  assert.equal(r.sent.filter((s) => s[0].action === "click").length, 2); assert(r.meters.some((m) => m.refused?.includes("dead_control")), JSON.stringify(r.meters.map((m) => m.refused)));
});
test("a page that looks the same from afar but carries another name did open", async () => {
  const run = (rename) => play({ goal: "자동 저장 켜 줘", most: 5, whole: () => other, say: (c, n) => (n > 3 ? { action: "result", text: "자동 저장을 켰습니다." } : spot(n)), run: (_, s) => { if (rename) s.rows[0].title = "묶음 " + "가나다라마"[++s.turn] + " - Chrome"; return NONE; } });
  const a = await run(true), b = await run(false);
  assert.equal(a.wholes.length, 0); assert.equal(b.wholes.length, 1);
  assert(a.asked[1].sent[0].change.startsWith("opened: 묶음 나"), JSON.stringify(a.asked[1].sent)); assert.equal(b.asked[1].sent[0].noReaction, true);
});
test("another assistant that is not open is not started for a question", () => {
  const d = { a: "open", summary: { action: "open", text: "Claude", effect: "none" } };
  assert.equal(helpers.refuse(p0({ windows: [web] }), d), "not_started"); assert.equal(helpers.refuse(p0({ windows: [web], context: { goal: "클로드 켜 줘" } }), d), "");
  assert.equal(helpers.refuse(p0({ windows: [web] }), { a: "fill", summary: { action: "fill", x: 500, y: 50, text: "claude.ai", effect: "none" } }), "not_started");
  assert.equal(helpers.refuse(p0(), { a: "open", summary: { action: "open", text: "계산기", effect: "none" } }), "");
});
test("when two ways inside led nowhere, the web is next and then an open assistant, each once", async () => {
  const inside = (n) => ({ ...other, drop: "단추 묶음 " + n, ways: "안내 글 열기 " + n, next: ["목록 끝까지 보기", "설정 화면 보기", "도움말 읽기", "지도 열기"][n - 1] || "소식 보기" });
  const run = async (goal, rows) => { const seen = []; await play({ goal, rows, most: 26, whole: inside, say: (c, n) => { seen.push(c.widerView?.wayNow || ""); return /새 탭/.test(seen.at(-1)) && !c.sent.some((s) => s.action === "key") ? { action: "key", text: "newtab", effect: "none" } : { ...spot(n % 14, "단추" + n), y: 100 + (n * 37) % 800 }; }, run: () => NONE }); return [...new Set(seen)].filter(Boolean); };
  const a = await run("자동 저장 켜 줘", [web, claude]);
  assert.equal(a[0], "목록 끝까지 보기"); assert.match(a[1], /^새 탭\(newtab\)을 열어 웹에서 찾기/); assert(a.some((w) => /Claude에 일반적인 말로/.test(w)), a.join("|"));
  const b = await run("AI한테 묻지 말고 자동 저장 켜 줘", [web, claude]); assert(!b.some((w) => /Claude/.test(w)), b.join("|"));
  const d = await run("회사 번호가 화면에 있는지 찾아 줘", [web, claude]); assert(!d.some((w) => /웹|Claude/.test(w)), d.join("|"));
  const c = await run("인터넷 검색 하지 말고 자동 저장 켜 줘", [web]); assert(!c.some((w) => /웹/.test(w)), c.join("|"));
});
test("a look at the whole can find that nothing is missing, and then the person gets the answer", async () => {
  const done = { ...other, answer: "거실과 서재 불을 껐고 뒷마당 문은 열려 있습니다.", learned: "뒷마당 문은 열려 있음" };
  const r = await play({ goal: "불 다 끄고 뒷마당 문 잠겼는지 봐 줘", whole: () => done, say: (c, n) => (c.refused?.at(-1)?.action === "result" ? { action: "result", text: "same" } : c.widerView?.allDone ? { action: "result", text: c.widerView.allDone } : spot(n)), run: (_, s) => { s.light += 1; return OK; } });
  assert.equal(r.wholes.length, 1); assert.match(r.answer, /열려 있습니다/); assert(!r.asked.at(-1).leftSoFar);
  for (const answer of ["", "없음", "아직 다 하지 못함"]) { const q = await play({ goal: "불 다 끄고 뒷마당 문 잠겼는지 봐 줘", most: 8, whole: () => ({ ...done, answer }), say: (c, n) => spot(n) }); assert(q.asked.every((c) => !c.widerView?.allDone)); assert(q.asked.some((c) => c.widerView?.wayNow)); }
});
test("an answer the task went past is not offered a second time", async () => {
  const seen = []; await play({ goal: "불 다 끄고 뒷마당 문 잠겼는지 봐 줘", most: 14, whole: () => ({ ...other, answer: "모두 껐습니다." }), say: (c, n) => { seen.push(c.widerView?.allDone ? "done" : c.widerView?.wayNow ? "way" : ""); return spot(n); } });
  assert.equal(seen.filter((x) => x === "done").length, 1, seen.join()); assert(seen.includes("way"));
});
test("a way outside that was chosen is taken at once, and one never taken is not called failed", async () => {
  const inside = { ...other, drop: "단추 누르기", ways: "안내 글 열기 | 목록 끝까지 보기 | 웹에서 쓰는 법 찾기", next: "안내 글 열기" };
  const r = await play({ goal: "자동 저장 켜 줘", rows: [web], most: 16, whole: () => ({ ...inside }),
    say: (c, n) => (c.refused?.at(-1)?.why?.includes("chose wayNow") ? { action: "key", text: "newtab", effect: "none" } : spot(n % 13)) });
  const way = r.asked.findIndex((c) => /웹에서/.test(c.widerView?.wayNow || "")); assert(way > 0);
  assert(r.meters.some((m) => m.refused?.includes("own_way"))); assert(r.sent.some((s) => s[0].action === "press" && /ctrl\+t/i.test(s[0].text)));
  // Kept inside all the same: the way stays open and is offered again.
  const seen = []; await play({ goal: "자동 저장 켜 줘", rows: [web], most: 16, whole: (n) => ({ ...inside, drop: n > 2 ? "웹에서 쓰는 법 찾기" : inside.drop }), say: (c, n) => { seen.push(c.widerView); return spot(n % 13); } });
  assert(seen.filter((w) => /웹에서/.test(w?.wayNow || "")).length >= 2); assert.equal(new Set(seen.filter((w) => /웹에서/.test(w?.wayNow || "")).map((w) => (w.closedWays || []).some((x) => /웹에서/.test(x)))).has(true), false);
});
test("a fact that is nowhere becomes an answer after the likely places were read", async () => {
  const wholes = [];
  const r = await play({ goal: "이 회사 전화번호가 뭔지 알려 줘", most: 26, whole: (n, t) => { wholes.push(t); return { ...other, answer: /not given here/.test(t) ? "담당자 소개와 이용 약관을 보았지만 전화번호는 적혀 있지 않습니다." : "" }; },
    say: (c, n) => (c.widerView?.allDone ? { action: "result", text: c.refused ? "same" : c.widerView.allDone } : spot(n % 13)), run: (_, s) => { s.light += 1; return OK; }, words: (s) => "안내 " + s.light + "\n글 " + s.light });
  assert(wholes.some((t) => /not given here/.test(t)), String(wholes.length)); assert.match(r.answer, /적혀 있지 않습니다/); assert(r.sent.length <= 24, String(r.sent.length));
});
test("the first step of the chosen way is taken even when the model would stay inside", async () => {
  const inside = { ...other, drop: "단추 누르기", ways: "안내 글 열기 | 목록 끝까지 보기 | 설정 보기", next: "안내 글 열기" };
  const r = await play({ goal: "자동 저장 켜 줘", rows: [web, claude], most: 22, whole: () => ({ ...inside }), say: (c, n) => spot(n % 13) });
  const tab = r.sent.findIndex((s) => s[0].action === "press" && /ctrl\+t/i.test(s[0].text)); assert(tab > 0, JSON.stringify(r.sent.map((s) => s[0].action)));
  // It costs no second question, and no question is written for the model.
  assert(r.meters.some((m) => m.refused?.at(-1) === "own_way" && m.kind === "key"));
  const q = await play({ goal: "인터넷 검색 하지 말고 자동 저장 켜 줘", rows: [web, claude], most: 22, whole: () => ({ ...inside }), say: (c, n) => spot(n % 13) });
  assert(!q.sent.some((s) => s[0].action === "press" && /ctrl\+t/i.test(s[0].text)));
});
test("after a new tab the page left behind is named until its tab was pressed", () => {
  const tab = { action: "key", text: "newtab", top: { id: 1, title: "묶음 F - Google Chrome" } }, at = (title, more = []) => { const p = p0({ windows: [{ ...web, id: 1, title }], sent: [tab, ...more], context: { goal: "자동 저장 켜 줘" } }); helpers.note(p); return p.context.pageLeftOpen; };
  assert.match(at("새 탭 - Google Chrome").now, /nothing was searched yet/); assert.match(at("쓰는 법 - Google Chrome", [{ action: "fill", text: "쓰는 법", x: 500, y: 50 }]).now, /press that tab/); assert.equal(at("쓰는 법 - Google Chrome", [{ action: "fill", text: "쓰는 법", x: 500, y: 50 }]).title, "묶음 F");
  assert.equal(at("묶음 F - Google Chrome"), undefined); assert.equal(at("묶음 K - Google Chrome", [{ action: "click", label: "묶음 F", x: 40, y: 20 }]), undefined);
});
test("a control that did nothing twice is no way any more, by whatever means it is named", async () => {
  const seen = [], r = await play({ goal: "9번 버스 첫차가 몇 시인지 알려 줘", rows: [web], most: 12, whole: () => ({ ...other, drop: "", unopened: ["이용 안내", "노선도"], ways: "9번 버스 시간표 링크의 정확한 중심을 다시 클릭 | 화면을 확대해 9번 버스 시간표 누르기 | 이용 안내 열기", next: "9번 버스 시간표 링크 중심을 확인하고 클릭" }),
    say: (c, n) => { seen.push(c.widerView?.wayNow); return c.widerView ? { action: "click", label: "이용 안내", x: 300, y: 30, effect: "none" } : { action: "click", label: "9번 버스 시간표", x: 200 + n * 60, y: 200 + n * 40, effect: "none" }; } });
  assert.equal(seen.find(Boolean), "이용 안내 열기", seen.join("|")); assert(r.wholes.length >= 1);
});
test("after an answer the places seen before are open again without counting as a circle", () => {
  const view = (n) => ({ frame: "f" + n, grid: [n, 1, 2, 3, 4, 5], whole: ["묶음 화면 " + n, "설명 없음 " + n, "꺼짐 항목 " + n].join("\n"), words: "묶음 " + n });
  const step = (n, more = {}) => ({ action: "click", label: "묶음 " + n, x: 100 + n * 40, y: 100, feedbackInfo: { confirmed: true }, left: "켜기", ...view(n), ...more });
  const walk = [step(1), step(2), step(3), step(1), step(2)], told = [...walk.slice(0, 3), { action: "ask", text: "어디 있나요", x: 500, y: 900, left: "켜기", ...view(8) }, step(1), step(2)];
  const count = (sent) => wider.points(p0({ windows: [{ ...web, id: 1, title: "묶음" }], sent, ...view(3), context: { goal: "자석 붙이기 켜 줘" } }));
  assert(count(told) < count(walk), count(told) + " < " + count(walk));
});
