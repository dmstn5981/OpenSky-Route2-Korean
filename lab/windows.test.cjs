"use strict";
// A window in the way, the same spot in another window, and a request that goes on where the last one ended.
// Pretended windows and a stand-in model: no screen, model, microphone or input.
const { test } = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { engine } = require("../core/adapter.cjs"), { MODEL, parse } = require("../core/decision.cjs");
const windows = require("../core/windows.cjs");
const openWindows = require("../keyboard0911/app/open-windows"), { validateModel, tool } = require("../keyboard0911/app/commands");
const NEAR = "No visible change near the click. Inspect the new image for effects elsewhere. Do not repeat the click or assume it worked.";
const OK = "The screen changed. Check the result in the new image before continuing.";
const reply = (o) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: typeof o === "string" ? o : JSON.stringify(o) } }] });
const pic = (n) => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + Buffer.from("v" + n).toString("base64") } });
const list = (rows) => ({ type: "text", text: windows.MARK + JSON.stringify(rows) });
const context = (q) => JSON.parse(q.messages[1].content.filter((c) => c.type === "text").at(-1).text.split("\n")[0]);
const full = [0, 0, 1000, 960], half = [300, 200, 900, 800];
const film = { id: 1, app: "chrome", title: "나눔 장터 - Chrome", box: full }, term = { id: 2, app: "WindowsTerminal", title: "작업 창", box: half, console: true };
const press = { action: "click", label: "신청서 보기", x: 600, y: 500, effect: "none" };

// A desk with two windows. The button can be pressed only while its window is in front.
function desk({ rows = [term, film], words = { 1: "나눔 장터\n신청서 보기", 2: "작업 창\n설치 중" } } = {}) {
  const s = { rows: rows.map((r) => ({ ...r })), pressed: 0, wrong: 0, turn: 0, done: false };
  const ground = () => s.rows.find((r) => !r.min);
  return {
    s,
    picture: () => ({ rows: s.rows, light: (ground()?.id || 0) * 3 + (s.done ? 50 : 0), words: s.done ? "신청서\n이름" : words[ground()?.id] || "" }),
    run(steps) {
      const a = steps[0], w = openWindows.parse(a.text || "");
      if (a.action === "wait") return "Waited.";
      if (a.action === "open" && w) {
        const r = s.rows.find((x) => x.id === w.id), before = ground()?.id;
        s.rows = s.rows.filter((x) => x !== r); if (w.to === "front") { delete r.min; s.rows.unshift(r); } else { r.min = true; s.rows.push(r); }
        return ground()?.id === before ? NEAR : OK;
      }
      if (a.action === "click") { if (ground()?.id === 1) { s.pressed++; s.done = true; return OK; } s.wrong++; return NEAR; }
      return NEAR;
    },
  };
}
async function play({ goal, d = desk(), say, past = [], most = 14, e, meters = [], remember, asked = [], temps = [] }) {
  const own = !e; let view = d.picture();
  const box = (e && e.box) || { view: null, say: null }; box.view = view;
  if (own) {
    e = engine({ effort: "medium", meter: (r) => meters.push(r), ...(remember ? { remember } : {}),
      look: (url) => { const v = box.view, g = [180, 101]; for (let i = 0; i < 18180; i++) g.push((i * 7 + v.light * 911) % 23 < 4 ? 200 : 10); return { text: Promise.resolve(v.words ? { words: v.words, targets: [], items: v.words.split("\n").map((t, i) => ({ v: t, x: 600, y: 460 + i * 40, w: 120, h: 20 })) } : ""), grid: Promise.resolve(g) }; },
      infer: async (q) => { if (q.max_tokens === 1) return {}; if (!q.opensky_decision) return reply({}); const c = context(q); box.asked.push(c); box.temps.push(q.temperature); return reply(box.say(c, box.asked.length)); } });
    e.box = box;
  }
  Object.assign(e.box, { say, asked, temps });
  const b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "p" }, ...past, { role: "user", content: [{ type: "text", text: goal }, ...(view.rows ? [list(view.rows)] : []), pic(goal + 0)] }] };
  const sent = []; let answer = "";
  for (let k = 0; k < most; k++) {
    const m = (await e.chat(b)).choices[0].message;
    if (!m.tool_calls) { answer = m.content; break; }
    const steps = JSON.parse(m.tool_calls[0].function.arguments).steps; if (steps[0].action !== "wait") sent.push(steps);
    const said = d.run(steps); view = d.picture(); e.box.view = view;
    b.messages.at(-1).content.splice(1);
    b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: said }, { role: "user", content: [{ type: "text", text: "u" }, ...(view.rows ? [list(view.rows)] : []), pic(goal + k + 1)] });
  }
  return { e, sent, answer, asked, temps, meters, d, past: [...past, { role: "user", content: goal }, { role: "assistant", content: answer }] };
}

test("the model hears which window is in front and what lies behind", async () => {
  const r = await play({ goal: "신청서 보기 눌러 줘", say: (c) => (c.untrustedWindows.front.startsWith("2") ? { action: "window", id: 1, do: "front", effect: "none" } : c.sent.length > 1 ? { action: "result", text: "신청서를 열었습니다." } : press) });
  assert.match(r.asked[0].untrustedWindows.front, /^2 "작업 창" \(WindowsTerminal\)/); assert.match(r.asked[0].untrustedWindows.others[0], /^1 "나눔 장터 - Chrome" \(chrome, covered\)/);
  assert.deepEqual(r.sent.map((s) => s[0].text || s[0].action), ["window 1 front", "click"]); assert.equal(r.d.s.pressed, 1); assert.match(r.answer, /신청서를 열었습니다/); r.e.close();
});
test("a model that insists on the covered button gets the way cleared, and the same press then counts", async () => {
  const meters = [];
  const r = await play({ goal: "신청서 보기 눌러 줘", meters, say: (c) => (c.sent.filter((s) => s.action === "click").length > 1 ? { action: "result", text: "신청서를 열었습니다." } : press) });
  assert.equal(r.d.s.wrong, 1, "the covering window is pressed once at most"); assert.equal(r.d.s.pressed, 1); assert(r.sent.some((s) => s[0].text === "window 1 front"));
  assert(meters.some((m) => m.cleared)); assert.match(r.answer, /신청서를 열었습니다/); r.e.close();
});
test("why it did not work is said: what lies at that very point, and what is behind it", async () => {
  const r = await play({ goal: "신청서 보기 눌러 줘", most: 2, say: () => press });
  const told = r.asked.find((c) => c.atThatPoint); assert.match(told.atThatPoint, /visible window is 2 "작업 창"\. Behind it there: 1 "나눔 장터 - Chrome"/);
  r.e.close();
});
test("after two refusals other ideas get a chance, not the same one a third time", async () => {
  const rows = [{ ...film }]; const d = desk({ rows, words: { 1: "나눔 장터\n신청서 보기" } }); d.run = (s) => (s[0].action === "wait" ? "Waited." : NEAR);
  const r = await play({ goal: "신청서 보기 눌러 줘", d, most: 3, say: () => press });
  assert.equal(r.temps[0], 0); assert(r.temps.some((t) => t > 0)); assert(r.asked.some((c) => /most likely cause/.test(c.now || ""))); r.e.close();
});
test("a window that comes in front during the work is told, with the way back", async () => {
  const d = desk({ rows: [film] }); let first = true;
  d.run = (steps) => { if (first) { first = false; d.s.rows.unshift({ ...term }); return OK; } const w = openWindows.parse(steps[0].text || ""); if (w) d.s.rows.reverse(); return OK; };
  const r = await play({ goal: "신청서 보기 누르고 이름 칸 찾아 줘", d, most: 3, say: (c) => (c.inTheWay ? { action: "window", id: 1, do: "front", effect: "none" } : c.sent.length > 1 ? { action: "result", text: "이름 칸이 보입니다." } : press) });
  assert.match(r.asked[1].inTheWay, /Window 2 "작업 창" lies in front of window 1/); assert.equal(r.sent[1][0].text, "window 1 front"); assert(!r.asked.at(-1).inTheWay); r.e.close();
});
test("a program that is open already is brought forward instead of opened again", async () => {
  const memo = { id: 4, app: "notepad", title: "장보기 - 메모장", box: half }, d = desk({ rows: [memo, film], words: { 1: "나눔 장터", 4: "장보기" } });
  const run = d.run; d.run = (s) => { if (s[0].text === "메모장") return OK; return run(s); }; let k = 0;
  const r = await play({ goal: "메모장에 적힌 것 알려 줘", d, most: 5, say: (c) => { k++; if (k === 1) return { action: "open", text: "메모장", effect: "none" }; if (k === 2) return { action: "window", id: 1, do: "front", effect: "none" }; if (c.alreadyOpen) return { action: "window", id: 4, do: "front", effect: "none" }; return c.sent.length > 2 ? { action: "result", text: "장보기가 적혀 있습니다." } : { action: "open", text: "메모장", effect: "none" }; } });
  assert(r.asked.some((c) => /window 4 "장보기 - 메모장"/.test(c.alreadyOpen || ""))); assert.deepEqual(r.sent.map((s) => s[0].text), ["메모장", "window 1 front", "window 4 front"]); r.e.close();
});
test("a question of the same program is part of the work and no obstacle", () => {
  const p = { windows: [{ id: 3, app: "chrome", title: "저장할까요", box: half }, film], sent: [{ action: "click", win: 1 }], context: {} };
  windows.note(p); assert(!p.cover); assert(!p.context.inTheWay);
});
test("windows that cannot be used are refused with a reason, a window for commands never comes forward", () => {
  const p = { windows: [film, term, { id: 4, app: "notepad", title: "메모", min: true }], sent: [] };
  assert.equal(windows.refuse(p, { id: 9, do: "front" }), "no_window"); assert.equal(windows.refuse(p, { id: 2, do: "front" }), "console"); assert.equal(windows.refuse(p, { id: 2, do: "away" }), "");
  assert.equal(windows.refuse(p, { id: 1, do: "front" }), "in_front"); assert.equal(windows.refuse(p, { id: 4, do: "front" }), ""); assert.equal(windows.refuse(p, { id: 4, do: "away" }), "in_front");
  const top = { id: 5, app: "player", title: "작은 화면", box: half, onTop: true }, q = { windows: [top, film], sent: [{ action: "click", win: 1, x: 600, y: 500 }], context: {} }, calm = { ...q, sent: [{ action: "click", win: 1, x: 100, y: 100 }], context: {} };
  windows.note(calm); assert(!calm.cover, "a small window beside the work");
  windows.note(q); assert.match(q.context.inTheWay, /"id":5,"do":"away"/); assert.deepEqual(windows.wayOut(q, press), { id: 5, do: "away" });
});
test("only harmless keys and whole window steps can be sent", () => {
  assert.deepEqual(parse('{"action":"key","text":"Esc","effect":"none"}').steps, [{ action: "press", text: "escape", effect: "none" }]);
  assert.deepEqual(parse('{"action":"key","text":"page down","effect":"none"}').steps[0].text, "pagedown"); assert.equal(parse('{"action":"key","text":"back","effect":"none"}').steps[0].text, "alt+left");
  for (const text of ["enter", "delete", "alt+f4", "ctrl+w", "constructor"]) assert.throws(() => parse(JSON.stringify({ action: "key", text, effect: "none" })));
  for (const bad of [{ id: 0, do: "front" }, { id: 1, do: "close" }, { id: "1", do: "front" }, { id: 1, do: "front", x: 4 }]) assert.throws(() => parse(JSON.stringify({ action: "window", effect: "none", ...bad })));
  validateModel(parse('{"action":"key","text":"esc","effect":"none"}').steps);
});

const bar = (y = 55) => ({ action: "fill", x: 400, y, text: "선풍기", submit: true, effect: "none", label: "주소창" });
const own = { action: "fill", x: 600, y: 160, text: "선풍기", submit: true, effect: "none", label: "사이트 검색" };
const site = () => { const d = desk({ rows: [film], words: { 1: "나눔 장터\n사이트 검색" } }); d.run = () => OK; return d; };
const opened = (e, past) => play({ goal: "나눔 장터 사이트 들어가 줘", d: site(), e, past, say: () => ({ action: "result", text: "나눔 장터를 열었습니다." }) });
test("a search right after opening a site is told to go on in that site", async () => {
  const a = await opened(); const b = await play({ goal: "선풍기 검색해 줘", d: site(), e: a.e, past: a.past, most: 2, say: (c, n) => (n === 1 ? bar() : own) });
  assert.match(b.asked[0].goesOnFrom.place, /window 1 "나눔 장터 - Chrome", in front now/); assert.equal(b.asked[0].goesOnFrom.requestBefore, "나눔 장터 사이트 들어가 줘");
  assert.match(b.asked[1].refused[0].why, /address bar searches the whole web/); assert.equal(b.sent[0][0].y, 160); a.e.close();
});
test("said twice, the address bar is allowed: that site may have no search of its own", async () => {
  const a = await opened(); const b = await play({ goal: "선풍기 검색해 줘", d: site(), e: a.e, past: a.past, most: 1, say: () => bar() }); assert.equal(b.sent[0][0].y, 55); assert.equal(b.asked.length, 2); a.e.close();
});
for (const goal of ["인터넷에서 선풍기 검색해 줘", "가나다마켓에서 선풍기 검색해 줘", "새 탭 열고 선풍기 검색해 줘"])
  test("a request that names another place is not held back: " + goal, async () => { const a = await opened(); const b = await play({ goal, d: site(), e: a.e, past: a.past, most: 1, say: () => bar() }); assert.equal(b.asked.length, 1); a.e.close(); });
test("words that point back at the open page name no other place", () => {
  for (const goal of ["여기에서 선풍기 검색해 줘", "그 사이트에서 선풍기 찾아 줘", "선풍기 검색해 줘", "선풍기 가격순으로 찾아 줘"]) assert.equal(windows.namesPlace(goal), false, goal);
  for (const goal of ["네이버에서 찾아 줘", "설정으로 가서 찾아 줘", "웹에서 찾아 줘"]) assert.equal(windows.namesPlace(goal), true, goal);
});
test("the place is forgotten when its window is closed, after half an hour, and on request", () => {
  let now = 1000; const s = windows.places(() => now); const look = (chain, rows, goal = "나눔 장터 들어가 줘") => { const p = { chain, windows: rows, sent: [], context: { goal } }; s.see(p); return p; };
  look("a", [film]); assert(look("b", [film]).context.goesOnFrom); assert(!look("c", [term]).context.goesOnFrom, "closed");
  look("d", [film]); now += 1900000; assert(!look("e", [film]).context.goesOnFrom, "too long ago"); s.forget(); assert(!look("f", [film]).context.goesOnFrom);
  const behind = (look("g", [film]), look("h", [term, film])); assert.match(behind.context.goesOnFrom.place, /behind another window now/);
});
test("window titles are never written to the memory file or the counters", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "win-")), file = path.join(dir, "mind.json"), meters = [];
  const r = await play({ goal: "신청서 보기 눌러 줘", meters, remember: { file, idle: 1e8, soon: 1e8 }, say: (c) => (c.untrustedWindows.front.startsWith("2") ? { action: "window", id: 1, do: "front", effect: "none" } : c.sent.length > 1 ? { action: "result", text: "신청서를 열었습니다." } : press) });
  r.e.close(); const kept = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""; assert(kept.includes("신청서")); for (const t of ["작업 창", "- Chrome", "WindowsTerminal"]) assert(!kept.includes(t) && !JSON.stringify(meters).includes(t), t);
  fs.rmSync(dir, { recursive: true });
});
test("without a list of windows, or with a broken one, a task runs as before", async () => {
  const d = site(); const was = d.picture; d.picture = () => ({ ...was(), rows: undefined });
  const r = await play({ goal: "신청서 보기 눌러 줘", d, say: (c) => (c.sent.length ? { action: "result", text: "신청서를 열었습니다." } : press) }); assert.match(r.answer, /열었습니다/); assert(!r.asked[0].untrustedWindows); r.e.close();
  for (const text of [windows.MARK + "{", windows.MARK + '{"a":1}', windows.MARK + '[{"id":"x"}]', windows.MARK + "9".repeat(7000)]) assert.deepEqual(windows.parse([{ type: "text", text }]), []);
});

function fake(over = {}) {
  const log = [], w = (id, o = {}) => ({ id, kind: "Chrome_WidgetWin_1", style: 0, title: "창 " + id, pid: 10 + id, app: "app" + id, frame: { x: 0, y: 0, width: 1000, height: 1000 }, buttons: 0x20000, ...o });
  const all = over.all?.(w) || [w(1), w(2)]; let active = null;
  return { log, all, api: { key: (x) => String(x.id), top: () => all[0] || null, below: (x) => all[all.indexOf(x) + 1] || null, exists: (x) => all.includes(x), visible: (x) => !x.hidden, cloaked: (x) => !!x.cloaked, kind: (x) => x.kind, style: (x) => x.style, buttons: (x) => x.buttons, title: (x) => x.title, owner: (x) => x.pid, program: (pid) => all.find((x) => x.pid === pid)?.app || "", minimized: (x) => !!x.min, frame: (x) => x.frame, active: () => active, focus: (x) => { log.push(["focus", x.id]); if (!over.refuses) active = x; }, show: (x, n) => log.push(["show", x.id, n]), raise: (x, n) => log.push(["raise", x.id, n]) } };
}
const area = { x: 0, y: 0, width: 2000, height: 1000 };
test("only windows people can use are listed, the front one first", () => {
  const f = fake({ all: (w) => [w(1, { kind: "Shell_TrayWnd" }), w(2, { cloaked: true }), w(3, { style: 0x80 }), w(4, { pid: 99 }), w(5, { title: "" }), w(6, { app: "WindowsTerminal", title: "작업\u202e\n창" }), w(7, { min: true }), w(8, { style: 8, frame: { x: 1500, y: 0, width: 900, height: 500 } }), w(9, { frame: { x: 2100, y: 0, width: 500, height: 500 } }), w(10, { hidden: true })] });
  const rows = openWindows.openWindows(f.api, 99).list(area);
  assert.deepEqual(rows.map((r) => r.app), ["WindowsTerminal", "app7", "app8", "app9"]); assert.equal(rows[0].console, true); assert.equal(rows[0].title, "작업  창"); assert.equal(rows[1].min, true); assert.deepEqual(rows[2].box, [750, 0, 1000, 500]); assert.equal(rows[2].onTop, true); assert.equal(rows[3].other, true);
});
test("a window comes forward even when Windows keeps the keyboard from us, and stepping aside closes nothing", async () => {
  const f = fake({ refuses: true, all: (w) => [w(1), w(2, { min: true }), w(3, { buttons: 0 })] }), o = openWindows.openWindows(f.api, 99); o.list(area);
  await o.run({ id: 2, to: "front" }); assert.deepEqual(f.log, [["show", 2, 9], ["focus", 2], ["raise", 2, -1], ["raise", 2, -2]]); f.log.length = 0;
  await o.run({ id: 1, to: "away" }); await o.run({ id: 3, to: "away" }); assert.deepEqual(f.log, [["show", 1, 6], ["raise", 3, 1]]);
  const g = fake(); const p = openWindows.openWindows(g.api, 99); p.list(area); await p.run({ id: 2, to: "front" }); assert.deepEqual(g.log, [["focus", 2]]); g.all.length = 0; await assert.rejects(p.run({ id: 2, to: "front" }), /gone/);
});
test("the app takes only a window step for a window that is there, and tells nobody outside this computer", () => {
  const f = fake({ all: (w) => [w(1), w(2, { app: "cmd" })] }), o = openWindows.openWindows(f.api, 99); o.list(area); openWindows.use(o);
  const step = (text) => [{ action: "open", text, effect: "none" }];
  try { validateModel(step("window 1 front")); validateModel(step("window 2 away")); for (const t of ["window 2 front", "window 7 away", "window 1 close"]) assert.throws(() => validateModel(step(t))); } finally { openWindows.use(undefined); }
  assert(openWindows.local("http://127.0.0.1:18087/v1")); for (const a of ["https://ai-gateway.vercel.sh/v1", "http://127.0.0.1.example.com/v1", "http://192.168.0.4/v1", "", undefined]) assert(!openWindows.local(a));
});
