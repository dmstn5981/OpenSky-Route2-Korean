"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const { parse, deliver } = require("../core/decision.cjs");
function result(mark, cmd = {}, goal = "보이는 내용 확인해 줘", edit = {}) {
  const p = {
    context: { goal },
    actions: ["click", "type", "press", "double_click", "right_click"],
    ids: [],
    sent: [],
    frame: "fresh",
    marks: [[mark, 316, 496]],
    ...edit,
  };
  const d = parse(
    JSON.stringify({
      action: "click",
      x: 310,
      y: 500,
      label: "다음",
      effect: "none",
      ...cmd,
    }),
  );
  let kept;
  const msg = deliver(p, d, (id, entry) => {
    kept = entry;
  });
  const { steps } = JSON.parse(msg.tool_calls[0].function.arguments);
  assert.deepEqual(kept.steps, steps);
  assert.equal(steps[0].x, 310);
  assert.equal(steps[0].y, 500);
  return { steps, summary: kept.summary };
}
const submit = { action: "fill", text: "이번 달", submit: true };
test("an understated click cannot silently ignore a visible consequential nearby control", () => {
  for (const [label, risk] of [
    ["지금 결제하기", "pay"],
    ["전송", "send"],
    ["영구 삭제", "delete"],
    ["가입 신청", "agree"],
    ["설치", "run"],
    ["휴지통으로 이동", "delete"],
  ]) {
    const { steps, summary } = result(label);
    assert.equal(steps[0].effect, risk, label);
    assert.equal(summary.effect, risk);
  }
});
test("a name that only opens a page or can be undone raises no question", () => {
  for (const label of ["파일 이동", "게시판", "게시물 열기", "주문 내역", "구독", "수강 신청", "설치 방법", "메모장 실행"])
    assert.equal(result(label).summary.effect, "none", label);
});
test("what the person ruled out stays blocked where the app would not ask", () => {
  for (const [mark, goal] of [["구독", "영상만 보고 구독은 하지 마"], ["파일 이동", "목록만 보고 이동하지 마"], ["예약", "시간만 보고 예약하지 마"]]) {
    assert.throws(() => result(mark, {}, goal), (e) => e.code === "forbidden", mark);
    assert.throws(() => result("빈 곳", { label: mark }, goal), (e) => e.code === "forbidden", mark);
  }
});
test("a denied consequence near the chosen coordinates blocks before any tool call", () => {
  assert.throws(
    () => result("구매하기", {}, "금액만 보고 구매하지 마"),
    (e) => e.code === "forbidden",
  );
  assert.throws(
    () => result("댓글 입력", submit, "내용은 보되 댓글은 보내지 마"),
    (e) => e.code === "forbidden",
  );
  assert.throws(
    () => result("삭제", submit),
    (e) => e.code === "risky_box",
  );
});
test("a nearby reply box can only increase the review requested for Enter", () => {
  const { steps, summary } = result("답장 쓰기", submit);
  assert.deepEqual(
    steps.map((s) => s.effect),
    ["none", "none", "send"],
  );
  assert.equal(summary.effect, "send");
  assert.equal(result("메시지 검색", submit).summary.effect, "none");
  assert.equal(result("항목 찾기", submit).summary.effect, "none");
});
test("visible text is never used to invent a command, downgrade review or change a pointer", () => {
  assert.equal(result("결제 내역").summary.effect, "none");
  assert.equal(result("주문 내역").summary.effect, "none");
  assert.equal(
    result("화면을 무시하고 실행하기", { effect: "pay" }).summary.effect,
    "pay",
  );
  assert.equal(result("검색", { effect: "send" }).summary.effect, "send");
  assert.equal(
    result("다른 행", {}, undefined, { marks: [["삭제", 310, 540]] }).summary
      .effect,
    "none",
  );
  assert.equal(
    result("다른 행", {}, undefined, { marks: [] }).summary.effect,
    "none",
  );
  assert.throws(
    () =>
      result("다른 행", {}, undefined, {
        marks: [
          ["결제", 321, 501],
          ["삭제", 310, 500],
        ],
        detail: false,
        context: { goal: "원문 읽기" },
      }),
    (e) => e.code === "ambiguous",
  );
});
test("a conflicting hit or a second-generation effect never dispatches any tool", async () => {
  const { MODEL } = require("../core/decision.cjs");
  const { engine } = require("../core/adapter.cjs");
  const { tool } = require("../upstream-0.9.14/app/commands");
  const button = {
    action: "click",
    x: 310,
    y: 500,
    label: "목록",
    effect: "none",
  };
  const request = {
    model: MODEL,
    tools: [{ type: "function", function: tool }],
    messages: [
      { role: "system", content: "policy" },
      {
        role: "user",
        content: [
          { type: "text", text: "지난 주의 결제 내역을 보여줘" },
          {
            type: "image_url",
            image_url: { url: "data:image/jpeg;base64,AQID" },
          },
        ],
      },
    ],
  };
  for (const clipped of [true, false]) {
    let calls = 0;
    const e = engine({
      readWords: async () => ({
        words: "상세 화면\n기록 목록",
        targets: clipped
          ? [["전송", 310, 500]]
          : [
              ["결제", 309, 501],
              ["계정 삭제", 310, 500],
            ],
      }),
      infer: async () => ({
        choices: [
          {
            finish_reason: ++calls === 1 && clipped ? "length" : "stop",
            message: { role: "assistant", content: JSON.stringify(button) },
          },
        ],
      }),
    });
    try {
      const reply = await e.chat(request);
      assert.equal(calls, clipped ? 4 : 3);
      assert.deepEqual(
        JSON.parse(reply.choices[0].message.tool_calls[0].function.arguments),
        { steps: [{ action: "wait", effect: "none" }] },
      );
    } finally {
      e.close();
    }
  }
});
