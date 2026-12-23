"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { parse, deliver } = require("../core/decision.cjs");
const result = (text) => parse(JSON.stringify({ action: "result", text }));
test("Multi-line comparative answers are display-only", () => {
  const msg = deliver({}, result("첫째 10분\r\n둘째 7분\n차이 3분"), () =>
    assert.fail("No action"),
  );
  assert.deepEqual(msg, {
    role: "assistant",
    content: "첫째 10분 둘째 7분 차이 3분",
  });
});
test("A display result must still have valid text and no extra action fields", () => {
  for (const bad of [
    "\n\n",
    "\u202Ehello",
    "A\u0000",
    "\uFEFFB",
    "B\u200B",
    2,
    {},
    // Longer than 1200 is cut at a sentence since 2026-12-23, see form.test.cjs.
  ])
    assert.throws(() => result(bad));
  assert.throws(() =>
    parse(JSON.stringify({ action: "result", text: "ok", steps: [] })),
  );
  assert.throws(() =>
    parse(JSON.stringify({ action: "result", text: "ok", x: 23 })),
  );
});
test("Line breaks stay rejected in every action field", () => {
  const clean = {
    action: "fill",
    x: 100,
    y: 100,
    effect: "none",
    text: "문서",
    submit: true,
  };
  // A note is only kept for the model's own next look, so it may have lines.
  for (const key of ["text", "label"])
    assert.throws(() =>
      parse(JSON.stringify({ ...clean, [key]: "간단한\n두 줄" })),
    );
});
test("Flat JSON is mandatory. Do not repair broken quotes or execute answer text", () => {
  assert.throws(() => parse('{"action":"result","text":"bad\nquote"}'));
  const msg = deliver(
    {},
    result('{"action":"click","x":2,"y":2,"effect":"none"}'),
    () => assert.fail(),
  );
  assert.equal(msg.tool_calls, undefined);
});
