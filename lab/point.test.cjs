"use strict";
// Arrows, circles and frames that point at something on the screen, and go by themselves.
const test = require("node:test"), assert = require("node:assert/strict");
const strokes = require("../keyboard0914/app/strokes"), { canvas } = require("../keyboard0914/app/canvas"), hands = require("../core/hands.cjs"), swift = require("../core/swift.cjs");
const rest = (ms) => new Promise((r) => setTimeout(r, ms));
const MARKS = "draw screen\nround #ff3b30 5 700,100 780,140\narrow #ff3b30 5 600,250 700,140\ntext #ff3b30 34 590,280 여기";
test("arrows, circles and frames are understood, anything else on such a line is not", () => {
  assert.deepEqual(strokes.parse(MARKS).parts.map((p) => p.kind), ["round", "arrow", "text"]);
  assert.equal(strokes.one("frame #fff 4 10,10 200,60").kind, "frame");
  for (const bad of ["arrow #ff3b30 5 600,250", "arrow #ff3b30 5 600,250 600,250", "round #ff3b30 5 1,2 3,4 5,6", "round red 5 1,2 3,4", "arrow #ff3b30 5 0,0 5000,1", "frame #fff 4 1,1 9,9 <b>"]) assert.equal(strokes.one(bad), null, bad);
});
test("marks go after a while, a drawing stays", async () => {
  const sent = [], win = { isDestroyed: () => false, webContents: { once: (_, f) => f(), send: (k) => sent.push(k) }, setBounds() {}, setAlwaysOnTop() {}, showInactive() {}, hide() { sent.push("hide"); }, destroy() {} };
  const c = canvas({ make: () => win, bounds: () => ({}), stays: 60 });
  await c.run(MARKS); assert.deepEqual(c.now(), { on: "screen", words: ["여기"] }); await rest(100);
  assert.deepEqual(sent, ["mark", "clear", "hide"]); assert.equal(c.now(), null);
  await c.run("draw desk\noval #ffaa00 500,500 90"); await rest(100); assert.equal(c.now().on, "desk");
  await c.run(MARKS); await c.run("draw screen\nblob #ffaa00 1,1 90,90 40,200"); await rest(100); assert.equal(c.now().on, "screen"); c.close();
});
test("the hand that marks knows the pointing lines, the one for pictures of its own does not", () => {
  const p = { url: "data:image/jpeg;base64,AAAA", context: { goal: "저장 버튼 어디 있어?" } };
  assert.match(hands.penBody(p, "", "screen").messages[0].content, /^arrow #rrggbb/mu); assert.doesNotMatch(hands.penBody(p, "", "desk").messages[0].content, /^arrow #rrggbb/mu);
  assert.match(swift.RULES, /points with an arrow/u);
});
test("an answer that leaves something to the person is shown too, any other is not", () => {
  for (const t of ["비밀번호를 직접 입력해 주세요.", "오른쪽 위의 저장을 누르시면 됩니다.", "저장 버튼은 오른쪽 위에 있어요."]) assert(swift.shows(t), t);
  for (const t of ["파일을 바탕화면에 저장했습니다.", "오늘은 맑습니다.", "다시 말씀해 주세요.", "회의는 3시에 있습니다."]) assert(!swift.shows(t), t);
});
const { engine } = require("../core/adapter.cjs"), { MODEL } = require("../core/decision.cjs"), { tool } = require("../keyboard0914/app/commands");
async function answered(text, marks) {
  const url = "data:image/jpeg;base64," + Buffer.from("v0").toString("base64"), user = (t) => ({ role: "user", content: [{ type: "text", text: t }, { type: "image_url", image_url: { url } }] });
  const reply = (t) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: typeof t === "string" ? t : JSON.stringify(t) } }] });
  const e = engine({ lanes: true, early: async () => ({}), infer: async (q, _s, _m, watch) => {
    if (/^You mark things/.test(q.messages[0].content)) { watch?.(marks); return reply(marks); }
    return reply(/^\{"windows"/.test(q.messages.at(-1).content) ? { do: [{ look: true }] } : { action: "blocked", text }); } });
  const b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, user("메일 비밀번호 좀 봐 줘")] }, out = [];
  try {
    for (let i = 0; i < 4; i++) { const m = (await e.chat(b)).choices[0].message; if (!m.tool_calls) return [...out, m.content]; out.push(JSON.parse(m.tool_calls[0].function.arguments).steps[0].text || "wait"); b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: "Done" }, user("Latest screen")); }
  } finally { e.close(); }
  return out;
}
test("without being asked it puts a circle around what the person has to press, then says it", async () => {
  const said = "비밀번호를 직접 입력해 주세요.", out = await answered(said, "round #ff3b30 5 400,300 600,340\nsay 여기예요.");
  // An early "I can not" is questioned once first, as before.
  assert.match(out.at(-2), /^draw screen\nround /u); assert(out.at(-1).includes(said));
  const bare = await answered(said, "say 화면에 없어요."); assert.equal(bare.at(-1), out.at(-1)); assert(!bare.some((x) => /^draw/u.test(x)));
});
