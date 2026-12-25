"use strict";
// Work goes on until it is done: missing facts, misheard names, programs, long
// tasks and a microphone that stays on. No model, screen, microphone or input.
const { test } = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), { EventEmitter } = require("node:events");
const { engine } = require("../core/adapter.cjs");
const { MODEL, parse, requestFor, fromHistory, deliver } = require("../core/decision.cjs");
const { misheard } = require("../core/names.cjs"), { computer } = require("../core/computer.cjs");
const { MOST, LAST_INPUT, tooEarly } = require("../core/finish.cjs"), { aim } = require("../core/aim.cjs");
const { checks, same } = require("./same.cjs");
const startApps = require("../keyboard0914/app/start-apps"), commands = require("../keyboard0914/app/commands");
const { Guard } = require("../keyboard0914/app/controls/guard"), { CustomGateway } = require("../keyboard0914/app/vercel");
const { tool } = require("../upstream-0.9.14/app/commands");
const reply = (o) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(o) } }] });
const picture = (n) => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + Buffer.from("v" + n).toString("base64") } });
const ask = (goal) => ({ model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, { role: "user", content: [{ type: "text", text: goal }, picture(0)] }] });
const next = (b, m, n, feedback = "The screen changed. Check the result in the new image before continuing.") => {
  b.messages.at(-1).content.splice(1);
  b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: feedback }, { role: "user", content: [{ type: "text", text: "Updated screen after your actions." }, picture(n)] });
};
const steps = (m) => m.tool_calls && JSON.parse(m.tool_calls[0].function.arguments).steps;
const texts = (req) => req.messages[1].content.filter((c) => c.type === "text").map((c) => c.text);

test("a finished answer comes back once, and a missing part is done instead of reported", async () => {
  const say = [{ action: "click", label: "글", x: 300, y: 300, effect: "none" }, { action: "result", text: "필요 사양은 메모리 24GB입니다." }];
  const after = [{ action: "open", text: "설정", effect: "none" }];
  let asked = 0;
  const e = engine({ effort: "medium", infer: async (req) => (checks(req) ? (asked++, reply(after[0])) : reply(say.shift())) });
  const b = ask("이 프로그램이 내 컴퓨터에서 돌아가는지 봐 줘");
  const one = (await e.chat(b)).choices[0].message; next(b, one, 1);
  const two = (await e.chat(b)).choices[0].message; e.close();
  assert.equal(asked, 1); assert.deepEqual(steps(two), [{ action: "open", text: "설정", effect: "none" }]);
});
test("if nothing is missing the answer stays word for word, also when the check itself fails", async () => {
  for (const second of [() => reply(same), () => { throw Error("busy"); }, () => reply("그냥 글")]) {
    const e = engine({ effort: "medium", infer: async (req) => (checks(req) ? second() : reply({ action: "result", text: "15:18에 출발합니다." })) });
    const r = await e.chat(ask("다음 기차 시간 알려 줘")); e.close();
    assert.equal(r.choices[0].message.content, "15:18에 출발합니다.");
  }
});
test("an answer that calls a value unknown is sent on", () => {
  const p = { context: { goal: "이 게임이 내 컴퓨터에서 돌아가는지 봐 줘" }, sent: [{ action: "click", feedbackInfo: {} }], actions: ["click"] };
  for (const text of ["사양이 화면에 보이지 않아 실행 가능 여부를 확정할 수 없습니다.", "그래픽 카드를 알 수 없습니다.", "가능한지 판단할 수 없습니다."])
    assert.equal(tooEarly(p, { a: "result", text }), "not_it", text);
  assert.equal(tooEarly({ ...p, asked: [{ code: "check" }] }, { a: "result", text: "그래픽 메모리가 모자라 실행할 수 없습니다." }), "");
});
test("a task may take many more steps than before, and its record stays short", () => {
  const b = ask("목록을 끝까지 보고 정리해 줘"), memo = new Map();
  for (let i = 0; i < LAST_INPUT; i++) {
    const p = fromHistory(b, (id) => memo.get(id));
    next(b, deliver(p, parse(JSON.stringify({ action: "click", label: "항목 " + i, x: 60 + 15 * i, y: 100 + 10 * i, effect: "none", note: "값 " + i })), (id, m) => memo.set(id, m)), i + 1);
  }
  const p = fromHistory(b, (id) => memo.get(id));
  assert.equal(MOST, 60); assert.equal(p.sent.length, 59); assert.equal(p.context.sent.length, 16); assert.equal(p.context.earlierSteps, 43);
  assert.match(p.context.earlierNotes.at(-1), /값 42/); assert.equal(p.context.earlierNotes.length, 12);
  assert(JSON.stringify(p.context).length < 7000, String(JSON.stringify(p.context).length));
});
test("facts about this PC stand with the rules, the same at every step, and are not repeated behind the picture", async () => {
  const seen = [], say = [{ action: "scroll", x: 500, y: 500, dy: 300, effect: "none" }, { action: "result", text: "32GB입니다." }];
  const e = engine({ effort: "medium", computer: "RAM 32 GB; GPU 시험 카드 8 GB VRAM", infer: async (req) => (checks(req) ? reply(same) : (seen.push(req), reply(say.shift()))) });
  const b = ask("메모리가 몇 기가인지 알려 줘"); next(b, (await e.chat(b)).choices[0].message, 1); await e.chat(b); e.close();
  assert(seen.length >= 2);
  for (const r of seen) { assert.match(r.messages[0].content, /시험 카드/); assert.equal(r.messages[1].content[0].type, "image_url"); assert.doesNotMatch(JSON.stringify(r.messages[1].content.filter((c) => c.type === "text")), /시험 카드/); }
  assert.equal(seen[0].messages[0].content, seen[1].messages[0].content);
  const text = computer({ run: () => "Card X, 16303\n" }); assert.match(text, /Card X 16 GB VRAM/); assert.match(text, /RAM \d+ GB/);
  assert.doesNotMatch(computer({ run: () => { throw Error("none"); } }), /GPU/);
});
test("a misheard name is matched with what is known or on the screen, a word heard right is not", () => {
  const hint = (g, n = [], l = []) => misheard(g, n, l).map((h) => h.maybe);
  assert.deepEqual(hint("달빅 공방 채널 들어가 줘", ["달빛공방"]), ["달빛공방"]);
  assert.deepEqual(hint("달빅 공방 채널 들어가 줘", [], ["달빛공방", "공방 구경 다녀온 날"]), ["달빛공방"]);
  assert.deepEqual(hint("한울 상자 메일 찾아 줘", ["한울상사"]), ["한울상사"]);
  for (const [g, n, l] of [["달빛 공방 채널 들어가 줘", ["달빛공방"], []], ["무선 키보드 중에서 제일 싼 걸", [], ["유선 키보드", "무선 키보드"]], ["지하 주차장 공사가 언제 끝나는지", [], ["지하주차장 방수 공사", "지상 주차장 바닥 도색 공사"]], ["메모장 열어 줘", ["달빛공방"], ["파일 편집 보기"]]])
    assert.deepEqual(hint(g, n, l), [], g);
});
test("the hint reaches the model and stays for the whole task", async () => {
  const seen = [], say = [{ action: "click", label: "검색", x: 300, y: 30, effect: "none" }, { action: "wait", effect: "none" }];
  let k = 0;
  const e = engine({ effort: "medium", look: () => ({ grid: Promise.resolve(null), text: Promise.resolve(k++ ? { words: "빈 페이지", focus: "빈 페이지", targets: [], rows: [] } : { words: "달빛공방 인기 구독", focus: "달빛공방 인기 구독", targets: [["달빛공방", 60, 200, 40, 14]], rows: [] }) }),
    infer: async (req) => { seen.push(texts(req).at(-1)); return reply(say.shift()); } });
  const b = ask("달빅 공방 채널 들어가 줘"); next(b, (await e.chat(b)).choices[0].message, 1); await e.chat(b); e.close();
  if (/"heard"/.test(seen[0])) assert.match(seen[1], /"maybe":"달빛공방"/);
  assert.equal(misheard("달빅 공방 채널", [], ["달빛공방"]).length, 1);
});
test("programs come from the Start menu only, under their own name and without anything added", async () => {
  const rows = [["설정", "a.settings"], ["작업 관리자", "a.task"], ["Windows PowerShell", "a.ps"], ["명령 프롬프트", "a.cmd"], ["레지스트리 편집기", "a.reg"], ["도움말", "https://x.example/"], ["메모장", "a.note"], ["그림판", "a.paint"], ["앱 제거", "a.un"], ["Google Chrome", "Chrome"]].map(([Name, AppID]) => ({ Name, AppID }));
  const list = startApps.accept(rows); startApps.use(list);
  assert.deepEqual(list.map((a) => a.name), ["설정", "작업 관리자", "메모장", "그림판", "Google Chrome"]);
  assert.equal(startApps.find("작업관리자").name, "작업 관리자"); assert.equal(startApps.find("chrome").name, "Google Chrome"); assert.equal(startApps.find("명령 프롬프트"), null);
  assert.equal(startApps.similar("작업 관리")[0], "작업 관리자");
  const ran = [], child = new EventEmitter(); child.unref = () => {};
  const p = startApps.launch("설정", (...a) => (ran.push(a), setImmediate(() => child.emit("spawn")), child)); await p;
  assert.match(ran[0][0], /explorer\.exe$/i); assert.deepEqual(ran[0][1], ["shell:AppsFolder\\a.settings"]); assert.equal(ran[0][2].shell, false);
  await assert.rejects(startApps.launch("cmd"), /Unsupported app/);
  const step = [{ action: "open", text: "작업관리자", effect: "none" }]; commands.validateModel(step); assert.equal(step[0].text, "작업 관리자");
  assert.throws(() => commands.validateModel([{ action: "open", text: "명령 프롬프트", effect: "none" }]), commands.UnsupportedCommand);
});
test("a program that is not there is told to the model with names that exist, and the task goes on", async () => {
  startApps.use(startApps.accept([{ Name: "작업 관리자", AppID: "a.task" }]));
  const guard = new Guard({ front: () => null, bounds: () => null, clicks: () => 0, strokes: () => 0, reviewMode: () => "matters", access: { close() {} } });
  const calls = [], acts = [], errors = [], done = [], call = (text) => ({ role: "assistant", content: null, tool_calls: [{ id: "c-" + text, type: "function", function: { name: "desktop", arguments: JSON.stringify({ steps: [{ action: "open", text, effect: "none" }] }) } }] });
  const say = [call("작업 감시자"), call("작업 관리자"), { role: "assistant", content: "열었습니다." }];
  const g = new CustomGateway("", { model: "m", baseUrl: "http://127.0.0.1:1/v1", language: "ko", preferences: "", status() {}, arm() {}, cancel() {}, frame: async () => picture(calls.length).image_url.url,
    act: async (s) => { commands.validateModel(s); acts.push(s[0].text); return "Executed"; }, goOn: (e, s) => guard.goOn(e, false, startApps.similar(s[0].text)), done: (t) => done.push(t), error: (e) => errors.push(e) },
    async (_, o) => { const body = JSON.parse(o.body); calls.push(body.messages.filter((m) => m.role === "tool").at(-1)?.content); const message = say.shift(); return Response.json({ id: "x", object: "chat.completion", created: 1, model: "m", choices: [{ index: 0, finish_reason: message.tool_calls ? "tool_calls" : "stop", message }] }); });
  await g.ask("작업 관리자 열어 줘"); g.close();
  assert.deepEqual(errors, []); assert.deepEqual(acts, ["작업 관리자"]); assert.deepEqual(done, ["열었습니다."]);
  assert.match(JSON.stringify(calls[1]), /no program of that name.*작업 관리자/);
});
test("the same program is not opened over and over", () => {
  const p = (sent) => ({ context: { goal: "계산해 줘" }, frame: "f", actions: ["open", "click"], sent, ids: [] });
  const open = (more = {}) => parse(JSON.stringify({ action: "open", text: "계산기", effect: "none", ...more }));
  const before = { action: "open", text: "계산기", effect: "none", feedback: "The screen changed.", feedbackInfo: {}, frame: "e" };
  assert.throws(() => deliver(p([before]), open(), () => {}), /opened/);
  assert.throws(() => deliver(p([{ ...before, feedback: "Input was withheld. Nothing ran, because the Start menu has no program of that name.", feedbackInfo: { withheld: true } }]), open({ again: true }), () => {}), /no_program/);
  assert(deliver(p([before]), open({ again: true }), () => {}).tool_calls);
});
test("a row whose name was misread is still told from the row the point stands in", () => {
  const line = (v, x, y, w) => ({ v, x, y, w, h: 14, words: [] });
  const items = [line("새 소식 알림", 193, 168, 40), line("5!글 알림", 188, 215, 32), line("일렁 소리", 188, 263, 32), line("진동", 179, 310, 14), line("방해 금지 시간", 198, 357, 50), line("켜침", 739, 215, 15), line("켜장", 739, 263, 15), line("꺼짐", 739, 357, 15)];
  const go = (row, y, label = "켜짐") => aim({ items, context: {} }, { label, row, x: 739, y }, "click");
  assert.match(go("알림 소리", 357).off, /방해 금지 시간.*일렁 소리" was read at y 263/); assert.deepEqual(go("댓글 알림", 357), { x: 739, y: 215 });
  assert.equal(go("알림 소리", 263), null); assert.equal(go("댓글 알림", 215), null); assert.equal(go("전혀 다른 이름", 357, "꺼짐"), null);
});
// The app's own lines, run with a pretended bar, clock and shortcut table.
const source = fs.readFileSync(path.join(__dirname, "../keyboard0914/app/main.js"), "utf8");
const between = (a, b) => { const i = source.indexOf(a), j = source.indexOf(b, i); assert(i >= 0 && j > i, a); return source.slice(i, j); };
function listening() {
  const c = { timers: [], sent: [], keys: new Map(), notes: [], stops: 0 };
  const box = vm.createContext({ Math, Date, clearTimeout() {}, setTimeout: (f, ms) => (c.timers.push([f, ms]), { unref() {} }), voice: false, busy: false, lesson: false, config: { voice: true }, reviewing: () => false, live: { speech: { recognize() {} } }, numbers: { active: false, clear() {} }, bar: { isDestroyed: () => false, hide() { c.hidden = true; } }, ui: (n) => c.sent.push(n), tr: (s) => s, end: (_, t) => c.notes.push(t), rest: () => { box.busy = false; vm.runInContext("letEscapeGo()", box); return true; }, stop: () => { c.stops++; box.voice = false; }, escapeTime: 0, escapeTimer: 0,
    globalShortcut: { isRegistered: (k) => c.keys.has(k), register: (k, f) => c.keys.set(k, f), unregister: (k) => c.keys.delete(k) } });
  vm.runInContext(between("let wants = false,", "let requestId = 0;") + between("const openMic = ", "function clearOverlay()"), box);
  return { c, box, run: (s) => vm.runInContext(s, box) };
}
test("listening is taken up again without end, not only six times", () => {
  const { c, box, run } = listening(); run("wants = true; keepListening()");
  for (let i = 0; i < 40; i++) { const [f, ms] = c.timers.shift(); assert(ms <= 15000); f(); }
  assert.equal(c.sent.filter((n) => n === "relisten").length, 40);
  box.voice = true; c.timers.shift()[0](); assert.equal(c.timers.length, 0);
});
test("Esc in another program does not turn the microphone off, during a task it stops the task only", () => {
  const { c, box, run } = listening(); box.voice = true; run("wants = true; letEscapeGo()");
  assert.equal(c.keys.has("Escape"), false, "while it only listens the key is free");
  box.busy = true; run("watchEscape()"); c.keys.get("Escape")();
  assert.equal(c.stops, 0); assert.equal(box.voice, true); assert.equal(run("wants"), true); assert.equal(c.keys.has("Escape"), false); assert.equal(c.hidden, undefined);
});
test("after opening a program the app waits for its window, a slow one too, but not for ever", async () => {
  const lines = between("      const from = frontNow();", "      returned = null;\n      if (expected) {").replace(/returned = null;/g, "");
  const run = async (appears) => {
    let now = 0; const opened = [];
    const box = vm.createContext({ s: { text: "설정" }, startApps: { has: () => true }, signal: { throwIfAborted() {} }, frontNow: () => (now >= appears ? 7 : 3), delay: async (ms) => { now += ms; }, openProgram: async (n) => { opened.push(n); } });
    await vm.runInContext("(async () => {" + between("const sameWindow = ", "async function openProgram(") + lines + "})()", box);
    assert.deepEqual(opened, ["설정"]); return now;
  };
  const slow = await run(1300), never = await run(1e9), quick = await run(1);
  assert(slow >= 1300 && slow < 1500, String(slow)); assert.equal(never, 4000); assert(quick <= 160);
});
test("a point just beside badly read words goes onto them, but never onto another number or a lookalike", () => {
  const line = (v, x, y, w = 40) => ({ v, x, y, w, h: 14, words: [] });
  const go = (items, label, x, y) => aim({ items, context: {} }, { label, x, y }, "click");
  const page = [line("X 여 보 7", 192, 667), line("유심을 새터", 192, 704), line("단서 이욕", 188, 740)];
  assert.deepEqual(go(page, "유실물 센터", 190, 720), { x: 192, y: 704 });
  assert.equal(go(page, "유실물 센터", 500, 720), null, "too far away");
  const results = [line("1 건을 찾았습니다.", 202, 156, 90), line("버거 10 9.\\釜率k 1§기가에서 주!전 재 짬습니다", 252, 199, 180)];
  assert.deepEqual(go(results, "번개 3.0 압축판 16기가에서 직접 재 봤습니다", 251, 162), { x: 252, y: 199 });
  assert.equal(go(results, "번개 후기", 251, 162), null, "a short name is not sure enough over other words");
  assert.equal(go([line("8월 정기 보고서", 192, 704)], "3월 정기 보고서", 190, 720), null);
  assert.equal(go([line("유심을 새터", 192, 704), line("유심을 새타", 192, 740)], "유실물 센터", 190, 722), null);
});
test("going round between screens already seen is noticed, walking a list is not", () => {
  const { circling, history, refuse, annotate } = require("../core/progress.cjs");
  const view = (n) => {
    const g = Buffer.alloc(2 + 180 * 101, 200);
    g[0] = 180;
    g[1] = 101;
    for (let i = 0; i < 3000; i++) g[2 + ((i * 7 + n * 4001) % 18180)] = 90;
    return { frame: "v" + n, grid: g, words: "" };
  };
  const walk = (views, more = {}) => {
    const names = views.map(String);
    return {
      ...view(views.at(-1)),
      detail: null,
      asked: [],
      context: { goal: "영상 틀어 줘", sent: views.slice(1).map(() => ({})) },
      sent: views.slice(0, -1).map((v, i) => ({
        ...view(v), action: "click", effect: "none", label: names[v] + ">" + views[i + 1], x: 100 + views[i + 1] * 150, y: 100 + v * 150,
        feedbackInfo: { confirmed: true },
      })),
      ...more,
    };
  };
  const n = (views) => circling(history(walk(views)));
  assert.equal(n([0, 1, 0, 2, 0, 3, 0]), 1, "a list, one entry after the other");
  assert.equal(n([0, 1, 2, 3]), 0);
  assert.equal(n([0, 1, 0, 2, 0, 1, 0]), 3);
  const p = walk([0, 1, 0, 2, 0, 1, 0]),
    again = { a: "click", summary: { action: "click", effect: "none", label: "0>1", x: 250, y: 100, again: true } };
  p.sent[4].again = true;
  assert.equal(refuse(p, again), "circling");
  annotate(p);
  assert(p.context.circling);
  assert.equal(refuse(p, { a: "click", summary: { ...again.summary, label: "새 메뉴", x: 700, y: 800 } }), "");
  p.asked.push({ code: "circling", tried: again.summary });
  assert.equal(refuse(p, again), "", "the only way out stays open");
});
test("after a search that did not help, other words are offered and not the same box again", () => {
  const { untried } = require("../core/finish.cjs");
  const p = { sent: [{ action: "fill", text: "달빅 공방", x: 500, y: 30, feedbackInfo: {} }], context: {} };
  assert.match(untried(p).join("|"), /one single word alone: "달빅", "공방"/);
  p.sent.push({ action: "fill", text: "달빅", x: 500, y: 30, feedbackInfo: {} }, { action: "fill", text: "공방", x: 500, y: 30, feedbackInfo: {} });
  assert.match(untried(p).join("|"), /other words than "달빅 공방", "달빅", "공방"/);
  assert.match(untried({ sent: [], context: {} }).join("|"), /visible search/);
});
test("a page that says the search found nothing brings the next words at once", () => {
  const { emptySearch } = require("../core/finish.cjs");
  const at = (text, more = {}) => ({
    frame: "b", items: [{ v: text }], context: {},
    sent: [{ frame: "a", action: "fill", text: "달빅 공방", submit: true, x: 500, y: 30, feedbackInfo: { confirmed: true }, ...more }],
  });
  for (const v of ["검색 결과가 없습니다.", "찾을 수 없습니다", "일치하는 항목이 없습니다", "No results found"])
    assert.match(emptySearch(at(v)), /"달빅", "공방"/, v);
  assert.equal(emptySearch(at("3건을 찾았습니다.")), "");
  assert.equal(emptySearch(at("검색 결과가 없습니다.", { action: "click", label: "메뉴" })), "", "not after a click");
});
test("a plus or minus sign is only pressed in the row that was named", () => {
  const line = (v, x, y, w, h = 14) => ({ v, x, y, w, h, words: [] });
  const cart = [line("담은 상품 3개", 195, 155, 48), line("도자기 접시 세트", 201, 204, 60), line("두꺼비 머그컵", 196, 251, 49), line("나무 컵 받침", 193, 298, 43), line("7,500원", 661, 251, 24)];
  const go = (row, y, items = cart) => aim({ items, context: {} }, { label: "+", row, x: 743, y }, "click");
  assert.match(go("두꺼비 머그컵", 218).off, /도자기 접시 세트/);
  assert.match(go("두꺼비 머그컵", 298).off, /나무 컵 받침/);
  for (const y of [240, 250, 262]) assert.equal(go("두꺼비 머그컵", y), null, String(y));
  assert.equal(go("", 218), null, "no row was named");
  // A second line under the title is part of the same row.
  const two = [line("두꺼비 머그컵", 196, 251, 49), line("흰색, 350ml", 193, 272, 40), line("도자기 접시 세트", 201, 330, 60)];
  assert.equal(go("두꺼비 머그컵", 272, two), null);
});
test("after a press that did nothing, the point goes level with the named row, and never before", () => {
  const line = (v, x, y, w, h = 14) => ({ v, x, y, w, h, words: [] });
  const items = [line("도자기 접시 세트", 201, 204, 60), line("두꺼비 머그컵", 196, 251, 49), line("나무 컵 받침", 193, 298, 43)];
  const press = { action: "click", label: "+", row: "두꺼비 머그컵", x: 739, y: 230, effect: "none" };
  const p = (sent) => ({ items, context: {}, frame: "a", words: "", sent });
  assert.equal(aim(p([]), press, "click"), null, "between two rows, nearer to the named one");
  const missed = { ...press, frame: "a", words: "", feedbackInfo: { uncertain: true } };
  assert.deepEqual(aim(p([missed]), { ...press, x: 743 }, "click"), { x: 743, y: 251 });
  const worked = { ...press, frame: "b", words: "", feedbackInfo: { confirmed: true } };
  assert.equal(aim(p([worked]), press, "click"), null, "it worked there");
  assert.equal(aim(p([{ ...missed, row: "나무 컵 받침" }]), press, "click"), null, "another row was missed");
});
test("the way back to the named row is known when the point is in another one", () => {
  const line = (v, x, y, w, h = 14) => ({ v, x, y, w, h, words: [] });
  const items = [line("새 글 알림", 190, 200, 50), line("알림 소리", 187, 290, 44), line("소리로 알려 줍니다", 205, 308, 80), line("조용한 시간", 190, 357, 50)];
  const got = aim({ items, context: {} }, { label: "켜짐", row: "알림 소리", x: 739, y: 357 }, "click");
  assert.match(got.off, /조용한 시간/);
  assert.deepEqual(got.level, { x: 739, y: 299 });
});
test("a model that insists on the named row presses in that row, not at its stray point", async () => {
  const { engine } = require("../core/adapter.cjs"), { MODEL } = require("../core/decision.cjs"),
    { tool } = require("../upstream-0.9.14/app/commands");
  const line = (v, x, y, w, h = 14) => ({ v, x, y, w, h, words: [] });
  const items = [line("새 글 알림", 190, 200, 50), line("알림 소리", 187, 290, 44), line("조용한 시간", 190, 357, 50)];
  const say = JSON.stringify({ action: "click", row: "알림 소리", label: "켜짐", x: 739, y: 357, effect: "none" });
  let calls = 0;
  const e = engine({
    effort: "medium",
    look: () => ({ grid: Promise.resolve(null), text: Promise.resolve({ words: items.map((o) => o.v).join("\n"), focus: "", targets: [], rows: [], items }) }),
    infer: async () => (calls++, { choices: [{ finish_reason: "stop", message: { role: "assistant", content: say } }] }),
  });
  try {
    const r = await e.chat({
      model: MODEL, tools: [{ type: "function", function: tool }],
      messages: [{ role: "user", content: [{ type: "text", text: "알림 소리 꺼 줘" }, { type: "image_url", image_url: { url: "data:image/jpeg;base64,AQID" } }] }],
    });
    const { steps } = JSON.parse(r.choices[0].message.tool_calls[0].function.arguments);
    assert.equal(calls, 2, "asked once");
    assert.deepEqual([steps[0].x, steps[0].y], [739, 290]);
  } finally { e.close(); }
});
test("a doubtful name is settled in the check, and the facts from earlier pages stay", async () => {
  const draft = "주문은 12월 24일에 도착합니다. 채널 이름: 달빛고방", page = { words: "달빛공방 인기 구독", focus: "달빛공방 인기 구독", targets: [], rows: [] };
  for (const [last, want] of [[same, draft], ["{깨진 답", draft], [{ action: "result", text: draft.replace("고방", "공방") }, draft.replace("고방", "공방")]]) {
    let told;
    const e = engine({ effort: "medium", look: () => ({ grid: Promise.resolve(null), text: Promise.resolve(page) }),
      infer: async (req) => { if (!checks(req)) return reply({ action: "result", text: draft }); told = texts(req).at(-1); return typeof last === "string" ? { choices: [{ finish_reason: "stop", message: { role: "assistant", content: last } }] } : reply(last); } });
    const one = (await e.chat(ask("내 주문이 언제 오는지 보고 채널 이름도 알려 줘"))).choices[0].message; e.close();
    assert.equal(one.tool_calls, undefined); assert.match(told, /"pairs":\[\["달빛고방","달빛공방"\]\]/); assert.equal(one.content, want);
  }
});
test("when the check only leads back over steps that are done, the answer stands", async () => {
  const click = { action: "click", label: "글", x: 300, y: 300, effect: "none" };
  let answered = 0;
  const e = engine({ effort: "medium", infer: async () => reply(answered++ === 1 ? { action: "result", text: "둘 다 껐습니다." } : click) });
  const b = ask("알림 소리하고 자동 재생을 꺼 줘");
  const one = (await e.chat(b)).choices[0].message; assert(steps(one)); next(b, one, 1);
  let last = (await e.chat(b)).choices[0].message, looks = 0;
  while (steps(last)) { assert.equal(steps(last)[0].action, "wait"); assert(++looks < 3); next(b, last, 2 + looks, "Waited"); last = (await e.chat(b)).choices[0].message; }
  e.close(); assert.equal(last.content, "둘 다 껐습니다.");
});
