process.env.OPENSKY_BLIND_PLAN = "1";
"use strict";
// Two lanes: the words make the plan without a picture, the step uses it. And the held button. No model, no screen.
const test = require("node:test"), assert = require("node:assert/strict");
const { engine } = require("../core/adapter.cjs"), { MODEL } = require("../core/decision.cjs");
const { checks, same } = require("./same.cjs"), { tool, validate } = require("../keyboard0914/app/commands"), { stroke } = require("../keyboard0914/app/stroke");
const { cost } = require("../keyboard0914/app/controls/cost");
const reply = (o) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(o) } }] });
const url = "data:image/jpeg;base64," + Buffer.from("v0").toString("base64");
const ask = (goal) => ({ model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, { role: "user", content: [{ type: "text", text: goal }, { type: "image_url", image_url: { url } }] }] });
const make = (say) => {
  const seen = [];
  const e = engine({ lanes: true, effort: "medium", early: async () => ({}), infer: async (req) => {
    if (checks(req)) return reply(same);
    const c = req.messages[1].content, last = c.at(-1).text, image = c.some((x) => x.type === "image_url");
    if (!image && /"now":"Only the words/u.test(last)) { seen.push({ plan: true, goal: JSON.parse(last).goal }); return reply({ plan: "1. 지우개 고르기 2. 날짜 위를 문지르기 3. 저장" }); }
    seen.push({ image, effort: req.reasoning_effort, last }); return reply(say); } });
  return { e, seen };
};
test("the plan is made from the words before the picture, once, and stands in the step", async () => {
  const { e, seen } = make({ action: "drag", x: 100, y: 100, x2: 300, y2: 140, rub: true, effect: "none", left: "저장" });
  e.glimpse(url, true); e.heard("그림에서 날짜 지워 줘"); await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(seen.map((s) => !!s.plan), [true]);
  const r = await e.chat(ask("그림에서 날짜 지워 줘.")); e.close();
  assert.equal(seen.filter((s) => s.plan).length, 1); assert.match(seen[1].last, /planAtStart":"1\. 지우개/u); assert(seen[1].image);
  assert.deepEqual(JSON.parse(r.choices[0].message.tool_calls[0].function.arguments).steps, [{ action: "click_drag", x: 100, y: 100, x2: 300, y2: 140, effect: "none", rub: true }]);
});
test("a typed goal is planned too", async () => {
  const { e, seen } = make({ action: "key", text: "save", effect: "none" }); const r = await e.chat(ask("이 그림 저장해 줘")); e.close();
  assert(seen[0].plan); assert.equal(JSON.parse(r.choices[0].message.tool_calls[0].function.arguments).steps[0].text, "ctrl+s");
});
test("the app takes the held button, and knows what it can cost", () => {
  validate([{ action: "click_drag", x: 1, y: 1, x2: 50, y2: 60, rub: true, effect: "none" }]);
  assert.throws(() => validate([{ action: "click_drag", x: 1, y: 1, x2: 1, y2: 1, effect: "none" }])); assert.throws(() => validate([{ action: "click_drag", x: 1, y: 1, effect: "none" }]));
  assert.equal(cost({ action: "click_drag", effect: "none" }, { app: { id: "explorer.exe" } }), "move"); assert.equal(cost({ action: "click_drag", effect: "none" }, { app: { id: "mspaint.exe" } }), null);
  assert.equal(cost({ action: "press", text: "delete", effect: "none" }, { app: { id: "explorer.exe" }, platform: "win32" }), "delete");
});
test("the way of the pointer", () => {
  const line = stroke({ x: 0, y: 0 }, { x: 400, y: 0 }); assert.deepEqual(line.at(-1), { x: 400, y: 0 }); assert(line.length <= 31);
  const rub = stroke({ x: 10, y: 10 }, { x: 210, y: 50 }, true); assert(rub.length < 500); assert.equal(Math.max(...rub.map((p) => p.y)), 50); assert.equal(Math.max(...rub.map((p) => p.x)), 210); assert.equal(Math.min(...rub.map((p) => p.x)), 10);
});
