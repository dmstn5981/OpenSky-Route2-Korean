"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { MODEL } = require("../core/decision.cjs"),
  { engine } = require("../core/adapter.cjs"),
  { decided } = require("../core/quick.cjs"),
  { tool } = require("../upstream-0.9.14/app/commands");
const page = (data, text) => ({ role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: "data:image/jpeg;base64," + data } }] });
const GOAL = "자료 A 를 열고 그 안의 목록을 보여 줘.";
const start = (goal = GOAL) => ({ model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, page("AQID", goal)] });
const next = (b, msg, data) => ({ ...b, messages: [...b.messages, msg, { role: "tool", tool_call_id: msg.tool_calls[0].id, content: "done" }, page(data, "next")] });
const wait = (ms) => new Promise((o) => setTimeout(o, ms));
const HEAD = '{"action":"click","label":"자료 A","x":425,"y":467,"effect":"none"';
// An engine that writes its answer in pieces with a pause before the last one.
const slow = (pieces, pause, log = []) => async (body, signal, mark, watch) => {
  let text = "";
  log.push(body);
  for (const [i, s] of pieces.entries()) {
    if (i) await wait(pause);
    if (signal.aborted) throw signal.reason;
    text += s;
    watch?.(text);
  }
  return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: text } }], timings: { predicted_n: 50 } };
};
test("only a whole step in front of its notes counts as settled", () => {
  assert.equal(decided(HEAD), "");
  assert.equal(decided(HEAD + ","), "");
  assert.equal(decided(HEAD + ', "le'), "");
  assert.equal(JSON.parse(decided(HEAD + ', "left": "다')).x, 425);
  assert.equal(JSON.parse(decided(HEAD + ',"note":')).label, "자료 A");
  // Words inside of a value are no key, and a step without its effect is not whole.
  assert.equal(decided('{"action":"fill","x":4,"y":5,"text":"a \\",\\"left\\": b'), "");
  assert.equal(decided('{"action":"click","x":4,"y":5,"left":"다음"'), "");
  assert.equal(decided('쓰기 전에 ' + HEAD + ',"left":"'), "");
  // Where notes are needed for the goal the step waits for them.
  assert.equal(decided(HEAD + ',"left":"다음","note":"가', true), "");
  assert.equal(JSON.parse(decided(HEAD + ',"note":"가 1만 원","left":"', true)).note, "가 1만 원");
});
test("a step goes out before its notes are written, and the next picture has them", async () => {
  const asked = [], seen = [], e = engine({ infer: slow([HEAD + ',"left":"목록', '을 읽기","note":"자료 A 가 있다"}'], 250, asked), meter: (r) => seen.push(r) });
  const t = Date.now(), a = await e.chat(start());
  assert(Date.now() - t < 200, "did not wait for the notes");
  assert.equal(a.choices[0].finish_reason, "tool_calls");
  assert.equal(seen.length, 0, "the record is not closed yet");
  const b = await e.chat(next(start(), a.choices[0].message, "BAUG"));
  assert.equal(b.choices[0].finish_reason, "tool_calls");
  const text = JSON.stringify(asked[1]);
  assert.match(text, /목록을 읽기/u);
  assert.match(text, /자료 A 가 있다/u);
  assert.equal(seen[0].quick, true);
  assert.equal(seen[0].predicted_n, 50);
  assert(seen[0].ms < 200 && seen[0].notesMs >= 150);
  e.close();
});
test("what has an effect outside waits for the whole answer", async () => {
  const seen = [], e = engine({ infer: slow(['{"action":"click","label":"보내기","x":425,"y":467,"effect":"send","left":"', '끝"}'], 150), meter: (r) => seen.push(r) });
  const t = Date.now(), a = await e.chat(start("이 메일을 보내 줘."));
  assert(Date.now() - t >= 140);
  assert.equal(a.choices[0].finish_reason, "tool_calls");
  assert.equal(seen[0].quick, undefined);
  e.close();
});
test("a refused step is not sent early either", async () => {
  // A program by address is never opened. The refusal takes the usual way.
  let n = 0;
  const seen = [], e = engine({
    infer: (...a) => (n++ ? slow([HEAD + "}"], 0) : slow(['{"action":"open","text":"powershell","effect":"none","left":"', '끝"}'], 100))(...a),
    meter: (r) => seen.push(r),
  });
  const a = await e.chat(start());
  assert.match(a.choices[0].message.tool_calls[0].function.arguments, /"click"/u);
  assert(seen[0].refused.length === 1 && !seen[0].quick);
  e.close();
});
test("notes that never end do not hold the task up", async () => {
  let n = 0;
  const seen = [], e = engine({
    infer: async (body, signal, mark, watch) => {
      if (n++) return slow([HEAD.replace("425", "600").replace("자료 A", "목록") + "}"], 0)(body, signal, mark, watch);
      watch(HEAD + ',"left":"');
      await new Promise((_, no) => signal.addEventListener("abort", () => no(signal.reason), { once: true }));
    },
    meter: (r) => seen.push(r),
  });
  const a = await e.chat(start()), t = Date.now();
  const b = await e.chat(next(start(), a.choices[0].message, "BAUG"));
  assert(Date.now() - t >= 1400 && Date.now() - t < 2500);
  assert.equal(b.choices[0].finish_reason, "tool_calls");
  assert.equal(seen[0].notesLost, true);
  e.close();
});
test("a closed connection still ends the notes", async () => {
  let ended = false;
  const stop = new AbortController(), e = engine({
    infer: async (body, signal, mark, watch) => {
      watch(HEAD + ',"left":"');
      await new Promise((_, no) => signal.addEventListener("abort", () => ((ended = true), no(signal.reason)), { once: true }));
    },
  });
  await e.chat(start(), stop.signal);
  stop.abort();
  await wait(10);
  assert(ended);
  e.close();
});
