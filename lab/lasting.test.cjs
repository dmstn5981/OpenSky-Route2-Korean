"use strict";
// What was said about time holds, and a question that is too long never ends a task.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { engine } = require("../core/adapter.cjs"), { MODEL, Fault, shorter, requestFor } = require("../core/decision.cjs"), figures = require("../core/figures.cjs"), { tool } = require("../keyboard0914/app/commands");
const { passing, message } = require("../core/asks.cjs"), { MARK } = require("../core/windows.cjs");
const url = "data:image/jpeg;base64," + Buffer.from("v0").toString("base64"), rest = (ms) => new Promise((r) => setTimeout(r, ms));
const reply = (t) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: typeof t === "string" ? t : JSON.stringify(t) } }] });
const user = (goal, win) => ({ role: "user", content: [{ type: "text", text: goal }, { type: "image_url", image_url: { url } }, ...(win ? [{ type: "text", text: MARK + JSON.stringify(win) }] : [])] });
const ask = (goal, win) => ({ model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, user(goal, win)] });
const stepsOf = (r) => { const c = r.choices[0].message.tool_calls?.[0]; return c && JSON.parse(c.function.arguments).steps; };
test("a length of time is read from the words, a point in time or a rhythm is not", () => {
  const ms = (t) => figures.span(t)?.ms;
  assert.deepEqual(["1분 동안 만들어", "삼십 초간 그려", "한 시간 반 동안", "for 2 minutes"].map(ms), [60000, 30000, 5400000, 120000]);
  assert.deepEqual(["3일 동안", "1분 뒤에", "두 분 간격으로", "5분 타이머 맞춰", "로봇 만들어"].map(ms), [undefined, undefined, undefined, undefined, undefined]);
});
test("a question always gets short enough, and the goal stays whole", () => {
  const goal = "게임의 바탕화면 바로가기 만들어 줘", files = Array.from({ length: 400 }, (_, i) => ["파일 " + i, i, i]);
  let b = requestFor({ url, sent: [], context: { goal, memory: "기억 ".repeat(200), rowsA: files, rowsB: files, small: Object.fromEntries(Array.from({ length: 60 }, (_, i) => ["k" + i, "짧은 글 ".repeat(12)])) } }, "low");
  const size = (x) => JSON.stringify(x.messages.slice(1)).length, first = size(b);
  for (let i = 0; i < 7; i++) b = shorter(b, 3000 * (1 + i / 2)) || b;
  assert(size(b) < first / 8, size(b) + " of " + first);
  assert(JSON.stringify(b.messages).includes(goal)); assert(JSON.stringify(b.messages).includes("image_url"));
});
test("the words lane's question can be shortened too", () => {
  const b = { messages: [{ role: "system", content: "x" }, { role: "user", content: JSON.stringify({ windows: [], before: Array.from({ length: 80 }, () => "긴 이야기 ".repeat(8)), said: "네" }) }] };
  const c = JSON.parse(shorter(b, 1500).messages[1].content);
  assert.equal(c.said, "네"); assert(c.before === undefined || c.before.length < 80);
});
test("too long for good: the task looks again instead of ending, and names the real reason", async () => {
  assert(passing.has("long")); assert.match(message("long"), /너무 많아/u);
  const e = engine({ lanes: false, infer: async () => { throw Object.assign(new Fault("long"), { over: 500 }); } });
  const r = await e.chat(ask("파일을 찾아 줘")); e.close();
  assert.equal(stepsOf(r)?.[0].action, "wait");
});
async function build(goal, answers) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scene-")), was = process.env.OPENSKY_SCENE;
  process.env.OPENSKY_SCENE = dir;
  const alive = () => fs.writeFileSync(path.join(dir, "state.json"), JSON.stringify({ at: Date.now() / 1000, view: "front", bodies: [["Cube", 0, 0, 0, 2, 2, 2]] })); alive();
  const beat = setInterval(alive, 300), rounds = [];
  const e = engine({ lanes: true, early: async () => ({}), infer: async (req, signal, _, watch) => {
    const body = req.messages.at(-1).content;
    if (/^\{"windows"/.test(body)) return reply({ do: [{ build: "로봇" }] });
    if (typeof body === "string") { const n = rounds.push(JSON.parse(body)); await rest(20); const t = answers(n); watch?.(t); return reply(t); }
    return reply({ action: "wait", effect: "none" }); } });
  const win = [{ id: 6, app: "blender", title: "(Unsaved) - Blender 5.2.1", box: [0, 0, 1000, 1000] }], b = ask(goal, win), from = Date.now(), sent = [];
  try {
    for (let i = 0; i < 40; i++) {
      const r = await e.chat(b), m = r.choices[0].message;
      if (!m.tool_calls) return { said: m.content, ms: Date.now() - from, rounds, sent };
      sent.push(stepsOf(r)[0]);
      b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: "Done" }, user("Latest screen", win));
    }
    return { said: "", ms: Date.now() - from, rounds, sent };
  } finally { e.close(); clearInterval(beat); if (was === undefined) delete process.env.OPENSKY_SCENE; else process.env.OPENSKY_SCENE = was; fs.rmSync(dir, { recursive: true, force: true }); }
}
const part = (n) => `ball robot.p${n} #0099ff 0,0,${n} 1,1,1\nsay 로봇을 만들었습니다.`;
test("told to build for a while, it goes on until the time is over and then says so", async () => {
  const r = await build("블렌더로 로봇 6초 동안 만들어 줘", part);
  assert(r.ms >= 5500 && r.ms < 11000, r.ms + " ms"); assert(r.rounds.length >= 3, r.rounds.length + " rounds");
  assert.match(r.said, /6초 동안/u); assert(r.rounds[1].secondsLeft > 0 && r.rounds[1].goOn);
});
test("without a time it ends when the work is done, as before", async () => {
  const r = await build("블렌더로 로봇 만들어 줘", part);
  assert.equal(r.rounds.length, 1); assert(r.ms < 3000); assert.doesNotMatch(r.said, /동안/u);
});
test("a hand without further ideas stops, and says that it stopped early", async () => {
  const r = await build("블렌더로 로봇 20초 동안 만들어 줘", () => part(1));
  assert(r.ms < 15000, r.ms + " ms"); assert.match(r.said, /못해|멈췄/u);
});
