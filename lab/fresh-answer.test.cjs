"use strict";
// These replies are counted. The short look before the check has its own test.
process.env.LAB_LONG_CHECK = "1";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { MODEL, parse, requestFor } = require("../core/decision.cjs");
const { engine } = require("../core/adapter.cjs");
const { checks, same } = require("./same.cjs");
const { tool } = require("../upstream-0.9.14/app/commands");
const user = () => ({
  role: "user",
  content: [
    { type: "text", text: "선택한 조건의 결과 개수를 알려 줘." },
    { type: "image_url", image_url: { url: "data:image/jpeg;base64,AQID" } },
  ],
});
const sample = () => ({
  model: MODEL,
  tools: [{ type: "function", function: tool }],
  messages: [{ role: "system", content: "policy" }, user()],
});
const response = (o, f = "stop") => ({
  choices: [
    {
      finish_reason: f,
      message: { role: "assistant", content: JSON.stringify(o) },
    },
  ],
});
const click = {
  action: "click",
  label: "버튼",
  x: 222,
  y: 333,
  effect: "none",
};
const terminal = { action: "result", text: "화면에 11개로 표시됩니다." };
test("read-only result tolerates redundant no-effect metadata but cannot carry input", () => {
  assert.deepEqual(parse(JSON.stringify({ ...terminal, effect: "none" })), {
    a: "result",
    text: terminal.text,
  });
  for (const extra of [
    { effect: "send" },
    { steps: [] },
    { x: 222, y: 777 },
    { command: "go" },
    { effect: false },
    { label: "OK" },
    { note: 14 },
  ])
    assert.throws(() => parse(JSON.stringify({ ...terminal, ...extra })));
});
test("an incomplete stream never dispatches bytes and may request one independent model generation", async () => {
  let seen = 0;
  const answer = engine({
    infer: async (req) => {
      if (checks(req)) return response(same);
      seen++;
      if (seen === 1) return response(click, "length");
      assert.equal(req.reasoning_effort, "medium");
      assert(req.chat_template_kwargs.enable_thinking);
      assert.equal(req.messages.length, 2);
      assert.equal(
        req.messages[1].content[0].image_url.url,
        "data:image/jpeg;base64,AQID",
      );
      assert(!JSON.stringify(req.messages).includes("222"));
      return response(terminal);
    },
  });
  const out = await answer.chat(sample());
  assert.equal(seen, 2);
  assert.equal(out.choices[0].message.content, terminal.text);
  assert(!out.choices[0].message.tool_calls);
  answer.close();
});
test("no loops on repeated truncation, no second prediction for refusal, one fresh decision after an invalid object", async () => {
  for (const [bad, expected] of [
    [response(click, "length"), 2],
    [response(click, "content_filter"), 1],
    [response({ ...click, x: 9999 }), 2],
    [response({ x: 3, y: 4 }), 2],
    [response({ ...click, command: "extra" }), 2],
    [response({ action: "approve" }), 2],
    [
      {
        choices: [
          {
            finish_reason: "length",
            message: { role: "assistant", refusal: "no", content: "" },
          },
        ],
      },
      1,
    ],
  ]) {
    let seen = 0;
    const e = engine({
      infer: async (req) => {
        // The invalid text itself is never sent back or repaired.
        assert.doesNotMatch(
          JSON.stringify(req.messages[1]),
          /9999|extra|approve/,
        );
        seen++;
        return bad;
      },
    });
    const result = await e.chat(sample());
    assert.equal(seen, expected);
    // At most a harmless wait for a new picture, never any of its content.
    const call = result.choices[0].message.tool_calls?.[0];
    if (call)
      assert.deepEqual(JSON.parse(call.function.arguments), {
        steps: [{ action: "wait", effect: "none" }],
      });
    e.close();
  }
});
test("interrupt during fallback discards the new decision", async () => {
  const controller = new AbortController();
  let calls = 0;
  const e = engine({
    infer: async () => {
      if (++calls === 1) return response(click, "length");
      controller.abort();
      return response(click);
    },
  });
  await assert.rejects(e.chat(sample(), controller.signal));
  assert.equal(calls, 2);
  e.close();
});
test("extra prediction may not send sensitive input or re-use an incomplete action", async () => {
  let tries = 0;
  const e = engine({
    infer: async () =>
      ++tries === 1
        ? response(click, "length")
        : response({ ...click, effect: "send" }),
  });
  const reply = await e.chat(sample());
  assert.equal(tries, 4);
  assert.deepEqual(
    JSON.parse(reply.choices[0].message.tool_calls[0].function.arguments),
    { steps: [{ action: "wait", effect: "none" }] },
  );
  e.close();
});
test("explicit silent lab baseline has no reasoning token suffix", () => {
  const b = requestFor(
    { canZoom: false, context: {}, url: "data:image/jpeg;base64,AQID" },
    "none",
  );
  assert(!b.chat_template_kwargs.enable_thinking);
  assert.equal(b.reasoning_effort, "none");
});
