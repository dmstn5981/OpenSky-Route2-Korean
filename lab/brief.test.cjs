"use strict";
// An answer is held against the goal with a short look. Only what that look finds open is thought over at length.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { MODEL } = require("../core/decision.cjs"),
  { engine } = require("../core/adapter.cjs"),
  { tool } = require("../upstream-0.9.14/app/commands");
const url = (n) => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + Buffer.from("picture" + n).toString("base64") } });
async function ask(...said) {
  const bodies = [], e = engine({ effort: "medium", infer: async (b) => (bodies.push(b), { choices: [{ finish_reason: "stop", message: { role: "assistant", content: typeof said[bodies.length - 1] === "string" ? said[bodies.length - 1] : JSON.stringify(said[bodies.length - 1]) } }] }) });
  const base = [{ role: "system", content: "policy" }, { role: "user", content: [{ type: "text", text: "가장 싼 빵 이름을 알려 주고 그 화면을 열어 줘." }, url(1)] }];
  const go = (messages) => e.chat({ model: MODEL, tools: [{ type: "function", function: tool }], messages });
  const call = (await go(base)).choices[0].message;
  const r = await go([...base, call, { role: "tool", tool_call_id: call.tool_calls[0].id, content: "The screen changed. Check the result in the new image before continuing." }, { role: "user", content: [{ type: "text", text: "Latest screen." }, url(2)] }]);
  e.close();
  return { message: r.choices[0].message, bodies };
}
const click = { action: "click", label: "빵", x: 200, y: 300, effect: "none" },
  answer = { action: "result", text: "가장 싼 빵은 찹쌀도넛입니다." };
const text = (b) => b.messages.at(-1).content.at(-1).text;
test("an answer with nothing open goes out after a look without the long thought", async () => {
  const { message, bodies } = await ask(click, answer, { parts: "싼 빵 ok, 화면 ok", open: "" });
  assert.equal(message.content, answer.text);
  assert.equal(bodies.length, 3);
  assert.equal(bodies[2].chat_template_kwargs.enable_thinking, false);
  assert.match(text(bodies[2]), /answerToCheck/u);
  // The picture and all before it are the same, so the engine need not read them again.
  assert.deepEqual(bodies[2].messages[0], bodies[1].messages[0]);
  assert.deepEqual(bodies[2].messages[1].content.slice(0, -1), bodies[1].messages[1].content.slice(0, -1));
});
test("what is still open is thought over and done", async () => {
  const next = { action: "click", label: "다음 페이지", x: 400, y: 420, effect: "none" };
  const { message, bodies } = await ask(click, answer, { parts: "싼 빵: 다음 페이지 안 봄", open: "다음 페이지를 열지 않음" }, next);
  assert.equal(bodies.length, 4);
  assert.equal(bodies[3].chat_template_kwargs.enable_thinking, true);
  assert.match(text(bodies[3]), /stillOpen[^]*다음 페이지를 열지 않음/u);
  assert.doesNotMatch(text(bodies[3]), /answerToCheck/u);
  assert.match(message.tool_calls[0].function.arguments, /"x":400/u);
});
test("a reply that is no clear yes is asked about as before", async () => {
  for (const odd of ["글쎄요", { parts: "ok" }, { open: 3 }, "{broken"]) {
    const { message, bodies } = await ask(click, answer, odd, { action: "result", text: "same" });
    assert.equal(bodies.length, 4, JSON.stringify(odd));
    assert.equal(message.content, answer.text);
  }
});
test("the look begins with its own first word, so it can't say the answer again", async () => {
  const { promptOf } = require("../core/basalt.cjs");
  const { message, bodies } = await ask(click, answer, '"}');
  assert.equal(message.content, answer.text);
  assert.equal(bodies.length, 3);
  if (promptOf) assert(promptOf({ ...bodies[2], messages: [{ role: "user", content: "x" }] }).text.endsWith('<|message|>{"open":"'));
  // Only this look does. An ordinary step is opened by the model.
  assert.equal(bodies[1].opensky_opening, undefined);
});
