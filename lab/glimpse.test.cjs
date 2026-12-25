"use strict";
// The next picture is read while the app still watches the screen.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { MODEL } = require("../core/decision.cjs"),
  { engine } = require("../core/adapter.cjs"),
  { tool } = require("../upstream-0.9.14/app/commands");
const url = (data) => "data:image/jpeg;base64," + data;
const page = (data, text) => ({ role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: url(data) } }] });
const start = (goal = "자료 A 를 열고 그 안의 목록을 보여 줘.") => ({ model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, page("AQID", goal)] });
const next = (b, msg, data) => ({ ...b, messages: [...b.messages, msg, { role: "tool", tool_call_id: msg.tool_calls[0].id, content: "done" }, page(data, "next")] });
const wait = (ms) => new Promise((o) => setTimeout(o, ms));
const CLICK = '{"action":"click","label":"자료 A","x":425,"y":467,"effect":"none","left":"다음"}',
  DONE = '{"action":"result","text":"목록은 가, 나, 다입니다."}';
function world(answers = [CLICK, DONE], ms = 40) {
  const early = [], meter = [];
  let n = 0;
  const e = engine({
    infer: async () => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: answers[n++] } }], timings: { predicted_n: 9 } }),
    early: async (body, signal) => {
      const one = { shot: body.messages[1].content.find((c) => c.type === "image_url")?.image_url.url, at: Date.now() };
      early.push(one);
      try {
        await wait(ms);
        signal.throwIfAborted();
        one.whole = true;
      } catch (x) {
        one.stopped = true;
        throw x;
      }
      return { timings: { prompt_n: 5, cache_n: 1, prompt_ms: ms } };
    },
    meter: (r) => meter.push(r),
    keeps: true,
  });
  return { e, early, meter };
}
test("the picture that was announced is read once", async () => {
  const { e, early, meter } = world(), a = await e.chat(start());
  assert.equal(e.glimpse(url("BAUG")), true);
  assert.equal(e.glimpse(url("BAUG")), true);
  await wait(15);
  await e.chat(next(start(), a.choices[0].message, "BAUG"));
  assert.deepEqual(early.map((x) => x.shot), [url("AQID"), url("BAUG")]);
  assert(meter[1].glimpsed >= 10 && meter[1].early);
  e.close();
});
test("another picture than announced is read itself, and the wrong one is dropped", async () => {
  const { e, early, meter } = world(), a = await e.chat(start());
  e.glimpse(url("BAUG"));
  await wait(5);
  await e.chat(next(start(), a.choices[0].message, "BBBB"));
  await wait(50);
  assert.deepEqual(early.map((x) => x.shot), [url("AQID"), url("BAUG"), url("BBBB")]);
  assert(early[1].stopped && early[2].whole && meter[1].glimpsed === undefined);
  e.close();
});
test("a newer announcement replaces the older one", async () => {
  const { e, early } = world(), a = await e.chat(start());
  e.glimpse(url("BAUG"));
  await wait(5);
  e.glimpse(url("BBBB"));
  await e.chat(next(start(), a.choices[0].message, "BBBB"));
  assert.deepEqual(early.map((x) => x.shot), [url("AQID"), url("BAUG"), url("BBBB")]);
  assert(early[1].stopped);
  e.close();
});
test("nothing is read ahead without a step before it, after an answer or while a question runs", async () => {
  const { e, early } = world();
  assert.equal(e.glimpse(url("BAUG")), false);
  const first = e.chat(start());
  await wait(5);
  assert.equal(e.glimpse(url("BAUG")), false);
  const a = await first;
  await e.chat(next(start(), a.choices[0].message, "BBBB"));
  assert.equal(e.glimpse(url("BAUG")), false);
  assert.equal(early.length, 2);
  e.close();
});
test("only a picture is taken", async () => {
  const { e, early } = world();
  await e.chat(start());
  for (const bad of [undefined, 5, "", "http://127.0.0.1/a.jpg", "data:text/html;base64,AAAA", url("A".repeat(2600000))]) assert.equal(e.glimpse(bad), false);
  assert.equal(early.length, 1);
  e.close();
});
test("a reading that failed is done again with the question", async () => {
  const { e, early, meter } = world(), a = await e.chat(start());
  let fail = true;
  e.glimpse(url("BAUG"));
  e.hear();
  assert(fail);
  await e.chat(next(start(), a.choices[0].message, "BAUG"));
  assert.equal(early.filter((x) => x.whole).length, 2);
  assert(meter[1].early);
  e.close();
});
const { Guard } = require("../keyboard0914/app/controls/guard");
// Plays pictures into the app's own wait after an input and lists which were announced, and before which read.
async function watch(frames, step, more, matches = (a, b) => a === b) {
  let n = 0;
  const told = [];
  const g = new Guard({
    access: { close() {}, run: async () => true, focus: async () => ({ window: "w", frame: { x: 0, y: 0, width: 1000, height: 1000 }, field: null }) },
    inFront: () => "w", clicks: () => 0, strokes: () => 0, front: () => ({ id: "w" }), bounds: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
    patchMatches: matches, read: async () => frames[Math.min(n++, frames.length - 1)], delay: async () => {}, reviewMode: () => "matters", approve: async () => true,
    glimpse: (frame) => told.push([frame, n]),
  });
  await g.observe("before");
  await g.after(step, more, { arrived: true, settle: true, hand: { ...g.hands(), own: {} } });
  return { told, reads: n };
}
const CLICKED = { action: "click", x: 400, y: 500, effect: "none" };
test("a settled picture is announced once, before the last look at the screen", async () => {
  const { told, reads } = await watch(["a", "b", "c", "c", "c"], CLICKED);
  assert.deepEqual(told.map((x) => x[0]), ["c"]);
  assert(told[0][1] < reads, `${told[0][1]} of ${reads}`);
});
test("a picture that changes after its announcement is announced again as it ends", async () => {
  const { told } = await watch(["a", "a", "b", "b", "b"], CLICKED);
  assert.deepEqual(told.map((x) => x[0]), ["a", "b"]);
});
test("a screen that never stands still is announced only at the end", async () => {
  let k = 0;
  const { told } = await watch(Array.from({ length: 30 }, () => "f" + k++), CLICKED, undefined, (a, b) => a === b || (a !== "before" && b !== "before"));
  assert.equal(told.length, 1);
});
test("the known picture is not announced, nor one between two steps of one answer", async () => {
  assert.deepEqual((await watch(["before"], CLICKED)).told, []);
  assert.deepEqual((await watch(["a", "a", "a", "a"], CLICKED, { action: "type", text: "말", effect: "none" })).told, []);
});
test("typing announces its picture too", async () => {
  const { told } = await watch(["a", "a", "a"], { action: "type", text: "말", effect: "none" });
  assert.deepEqual(told.map((x) => x[0]), ["a"]);
});
// As the app sends it, with close-ups offered.
const { modelTool } = require("../keyboard0914/app/commands");
const asks = (goal) => ({ ...start(goal), tools: [{ type: "function", function: modelTool({}, "zoom") }] });
// While somebody is still speaking. The strength of thought stands in front of the picture, and it follows from the words.
function speech(answers, ms = 40) {
  const w = world(answers, ms), bodies = [];
  const e = engine({
    infer: async () => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: answers.shift() } }], timings: { predicted_n: 9 } }),
    early: async (body, signal) => {
      const one = { shot: body.messages[1].content.find((c) => c.type === "image_url")?.image_url.url, strength: body.reasoning_effort };
      if (one.shot) bodies.push(one);
      await wait(ms);
      if (signal.aborted) one.stopped = true;
      signal.throwIfAborted();
      return { timings: { prompt_n: 5, cache_n: 1, prompt_ms: ms } };
    },
    meter: (r) => w.meter.push(r),
    effort: "medium",
    keeps: true,
  });
  return { e, bodies, meter: w.meter };
}
test("the screen is read once while somebody is still speaking", async () => {
  const { e, bodies, meter } = speech([DONE]);
  assert.equal(e.glimpse(url("AQID"), true), true);
  e.hear();
  e.heard("지금 창이");
  await wait(10);
  e.hear();
  e.heard("지금 창이 뭐야?");
  await e.chat(asks("지금 창이 뭐야?"));
  assert.deepEqual(bodies.map((b) => b.shot), [url("AQID")]);
  assert(meter[0].glimpsed >= 10);
  e.close();
});
test("words that ask for more thought start the reading anew, before the request is there", async () => {
  const goal = "자료 A 를 열고 그 안의 목록을 보여 줘.", { e, bodies, meter } = speech([CLICK]);
  e.glimpse(url("AQID"), true);
  e.heard("자료");
  await wait(5);
  e.heard(goal);
  await wait(5);
  await e.chat(asks(goal));
  assert.deepEqual(bodies.map((b) => b.strength), ["low", "medium"]);
  assert(bodies[0].stopped && meter[0].glimpsed >= 4);
  e.close();
});
test("another screen than at the first words is read itself", async () => {
  const { e, bodies, meter } = speech([DONE]);
  e.glimpse(url("BBBB"), true);
  await wait(5);
  await e.chat(asks("지금 창이 뭐야?"));
  assert.deepEqual(bodies.map((b) => b.shot), [url("BBBB"), url("AQID")]);
  assert.equal(meter[0].glimpsed, undefined);
  // The words of the next request belong to a picture of their own.
  e.heard("그다음");
  assert.equal(bodies.length, 2);
  e.close();
});
