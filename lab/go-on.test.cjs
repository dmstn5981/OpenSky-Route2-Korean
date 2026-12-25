"use strict";
// The private copy of the app goes on by itself. No model, microphone or
// screen: replies, pictures, sound blocks and the driver are made here.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { CustomGateway } = require("../keyboard0914/app/vercel.js");
const { scrollCheck } = require("../keyboard0914/app/controls/outcome.js");
const { Guard } = require("../keyboard0914/app/controls/guard.js");
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
function app({ replies, act, heard = () => "", think = 0 }) {
  const log = { acts: [], answers: [], failures: [], cancels: 0, tools: [], partial: [] };
  let n = 0, shots = 0, busy = false;
  const g = new CustomGateway("", {
    model: "m", baseUrl: "http://127.0.0.1:18087/v1", language: "ko", preferences: "",
    status() { busy = true; }, arm() {}, prepare() {}, working: () => busy,
    cancel: () => log.cancels++,
    partial: (t) => log.partial.push(t),
    workflow: (t) => void (t === "중지" && (log.stopped = true)),
    frame: async () => "data:image/jpeg;base64," + Buffer.from("shot" + shots++).toString("base64"),
    // Like execute() in main.js: no step starts while it isn't clear what was heard.
    act: async (steps) => { while (g.speech.unclear) await wait(5); if (g.turn.signal.aborted) throw Error("Cancelled"); log.acts.push(steps); return act ? act(log.acts.length) : "The screen changed."; },
    goOn: (e) => Guard.prototype.goOn.call({ signal: null }, e, false),
    done: (t) => { busy = false; log.answers.push(t); }, error: (t) => { busy = false; log.failures.push(t); },
  }, async (url, opt) => {
    if (/inference/.test(url)) { log.heard = (log.heard ?? 0) + 1; return Response.json({ text: heard(log.heard) }); }
    const messages = JSON.parse(opt.body).messages;
    log.tools.push(messages.filter((m) => m.role === "tool").at(-1)?.content);
    if (think) await wait(think);
    opt.signal.throwIfAborted();
    const r = replies[Math.min(n++, replies.length - 1)];
    return Response.json({ choices: [{ index: 0, finish_reason: typeof r === "string" ? "stop" : "tool_calls", message: typeof r === "string"
      ? { role: "assistant", content: r }
      : { role: "assistant", content: null, tool_calls: [{ id: "c" + n, type: "function", function: { name: "desktop", arguments: JSON.stringify({ steps: [r] }) } }] } }] });
  });
  const block = (loud) => { const b = Buffer.alloc(640); if (loud) for (let i = 0; i < 640; i += 2) b.writeInt16LE((i % 80 < 40 ? 1 : -1) * 4000, i); return b; };
  const sound = async (loud, quiet = 75) => { for (let i = 0; i < loud + quiet; i++) { g.audio(block(i < loud)); if (i % 12 === 0) await wait(1); } };
  return { g, log, sound };
}
const click = { action: "click", x: 300, y: 300, effect: "none" };
test("a page that moved on under an input leads to a new look, not to the end", async () => {
  const { g, log } = app({ replies: [click, click, "열었습니다."], act: (n) => { if (n === 1) throw Error("Paused · The target changed. Ask again."); return "The screen changed."; } });
  await g.ask("목록을 열어 줘"); g.close();
  assert.equal(log.acts.length, 2); assert.deepEqual(log.failures, []); assert.deepEqual(log.answers, ["열었습니다."]);
  assert.match(log.tools[1], /^Input was withheld\. Nothing ran/);
});
test("the person's own keys and clicks hold an input back, and the task goes on", async () => {
  const { g, log } = app({ replies: [click, click, "열었습니다."], act: (n) => { if (n === 1) throw Error("Paused · You took control"); return "The screen changed."; } });
  let waits = 0; g.handsFree = async () => { waits++; return false; };
  await g.ask("목록을 열어 줘"); g.close();
  assert(waits >= 3); assert.equal(log.acts.length, 2); assert.deepEqual(log.failures, []); assert.deepEqual(log.answers, ["열었습니다."]);
});
test("after a longer wait the model looks again before anything is sent", async () => {
  const { g, log } = app({ replies: [click, click, "열었습니다."] });
  let n = 0; g.handsFree = async () => ++n === 1;
  await g.ask("목록을 열어 줘"); g.close();
  assert.equal(log.acts.length, 1); assert.match(log.tools[1], /^Input was withheld\. Nothing ran/); assert.deepEqual(log.answers, ["열었습니다."]);
});
test("an error ends the request, and listening goes on", async () => {
  const { g, log } = app({ replies: [click], act: () => { throw Error("Unsupported shortcut"); } });
  const rested = []; g.rest = (m) => { rested.push(m); g.interrupt(); return true; };
  await g.ask("목록을 열어 줘");
  assert.deepEqual(rested, ["Unsupported shortcut"]); assert.equal(g.closed, undefined); assert.deepEqual(log.failures, []); g.close();
});
test("a cancelled question still ends the task", async () => {
  for (const stop of ["Action cancelled"]) {
    const { g, log } = app({ replies: [click], act: () => { throw Error(stop); } });
    await g.ask("목록을 열어 줘");
    assert.equal(log.acts.length, 1); assert.deepEqual(log.failures, [stop]);
  }
});
test("a noise without words only delays the next input", async () => {
  const { g, log, sound } = app({ replies: [click, "열었습니다."], think: 60 });
  const done = g.ask("목록을 열어 줘"); await wait(20); await sound(9); await done; g.close();
  assert.equal(log.acts.length, 1); assert.equal(log.cancels, 0);
  assert.deepEqual(log.answers, ["열었습니다."]); assert.deepEqual(log.failures, []);
});
test("a video that goes on holds a task once, not at every step", async () => {
  const { g, log, sound } = app({ replies: [click, { ...click, x: 500 }, { ...click, x: 700 }, "열었습니다."], think: 30 });
  const at = Date.now(), done = g.ask("목록을 열어 줘"); await wait(10); await sound(20, 0); await done; g.close();
  assert(Date.now() - at < 4500); assert.equal(log.acts.length, 3); assert.deepEqual(log.answers, ["열었습니다."]);
});
test("words take over a running task", async () => {
  const { g, log, sound } = app({ replies: [click, "두 번째 요청을 했습니다."], think: 150, heard: () => "두 번째 메뉴를 열어 줘" });
  const first = g.ask("목록을 열어 줘"); await wait(20); await sound(30); await first;
  for (let i = 0; i < 60 && !log.answers.length; i++) await wait(20);
  g.close(); assert(log.cancels >= 1); assert.equal(log.answers.length, 1); assert.deepEqual(log.failures, []);
});
test("the word for stop works before the end of the clip", async () => {
  const { g, log, sound } = app({ replies: [click], think: 400, heard: () => "중지" });
  void g.ask("목록을 열어 줘"); await wait(20);
  await sound(34, 0); await wait(40);
  assert(log.cancels >= 1, "the task stops while the word is still being said");
  await sound(0); await wait(60); g.close();
  assert.equal(log.stopped, true); assert.equal(log.acts.length, 0);
});
test("a sound that could not be read is listened to once more, and the task goes on", async () => {
  const broken = () => { throw Error("no answer from speech recognition"); };
  const { g, log, sound } = app({ replies: [click, "열었습니다."], think: 150, heard: broken });
  const done = g.ask("목록을 열어 줘"); await wait(20); await sound(9); await done; g.close();
  assert.equal(log.cancels, 0); assert.equal(log.acts.length, 1); assert(log.heard >= 2);
  assert.deepEqual(log.answers, ["열었습니다."]); assert.deepEqual(log.failures, []);
});
test("words that were only understood at the second try still take over", async () => {
  let n = 0;
  const { g, log, sound } = app({ replies: [click, "두 번째 요청을 했습니다."], think: 200, heard: () => { if (++n < 3) throw Error("busy"); return "두 번째 메뉴를 열어 줘"; } });
  void g.ask("목록을 열어 줘"); await wait(20); await sound(9);
  for (let i = 0; i < 60 && !log.answers.length; i++) await wait(20);
  g.close(); assert(log.cancels >= 1); assert.deepEqual(log.failures, []); assert.equal(log.answers.length, 1);
});
test("the app asks whether a sound was speech before every step", () => {
  const main = require("node:fs").readFileSync(require("node:path").join(__dirname, "../keyboard0914/app/main.js"), "utf8");
  assert.match(main, /for \(const \[index, step\] of steps\.entries\(\)\) \{\s+Object\.assign\(progress, \{ index, result \}\);\s+await soundsClear\(signal\);/);
  assert.match(main, /while \(live\?\.speech\?\.unclear\)/); assert.match(main, /working: \(\) => busy,/);
});
test("what the guard passes on is short and only for a moved page or a repeat", () => {
  const on = (m, sent) => Guard.prototype.goOn.call({ signal: null }, Error(m), sent);
  assert.match(on("Paused · That action had no visible effect."), /withheld\. Nothing ran/);
  assert.match(on("Paused · The target changed. Ask again.", true), /Remaining actions were skipped/);
  for (const m of ["Paused · You took control", "Display changed. Ask again.", "Windows could not move the pointer."]) assert.match(on(m), /withheld\. Nothing ran/);
  assert.doesNotMatch(on("Paused · Couldn’t confirm this button. No second click was sent."), /withheld/);
  for (const m of ["Action cancelled", "Cancelled", "Pointer outside the shared display."]) assert.equal(on(m), "");
});
test("scrolling is seen beside an empty middle, and a still page is not taken for it", () => {
  const W = 500, H = 300;
  const draw = (up) => { const b = Buffer.alloc(W * H * 4, 255); for (let y = 0; y < H; y++) for (let x = 40; x < 200; x++) { const row = y + up, on = ((row * 7919 + (x >> 2) * 104729) >> 3) % 5 < 2 && row % 14 < 9; if (on) b.fill(20, (y * W + x) * 4, (y * W + x) * 4 + 3); } return b; };
  const pics = { a: draw(0), b: draw(46) };
  const check = scrollCheck({ createFromDataURL: (k) => ({ isEmpty: () => false, getSize: () => ({ width: W, height: H }), toBitmap: () => pics[k[0]] }) });
  assert.equal(check("a1", "b1", { x: 500, y: 500, dy: 300 }), true);
  assert.equal(check("a1", "a2", { x: 500, y: 500, dy: 300 }), false);
});
test("a request replaced by new words stays known, so \"not that one\" makes sense", async () => {
  const { g, log } = app({ replies: ["첫 답", "둘째 답"], think: 40 });
  const first = g.ask("파란 버튼을 눌러 줘"); await wait(10); g.interrupt(); await first;
  assert.equal(g.history.at(-2).content, "파란 버튼을 눌러 줘");
  assert.match(g.history.at(-1).content, /interrupted this before it was finished/);
  await g.ask("아니 그거 말고 초록 버튼"); g.close();
  assert.deepEqual(log.failures, []); assert.equal(log.answers.length, 1);
});
