"use strict";
// These replies are counted. The short look before the check has its own test.
process.env.LAB_LONG_CHECK = "1";
// The application modules are the byte-identical files from the signed ZIP.
// No model or display is accessed. Only the responses, frames and driver are synthetic.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  CustomGateway,
} = require("../upstream-0.9.14/app/vercel.js");
const {
  validateModel,
} = require("../upstream-0.9.14/app/commands.js");
const {
  endpoint,
} = require("../upstream-0.9.14/app/local-services.js");
const { engine } = require("../core/adapter.cjs");
const { build } = require("../core/profile.cjs");
const { plan } = require("../portable.cjs");
const { checks, same } = require("./same.cjs");
const prefs = build(true);
function mock(script, more = {}) {
  const inputs = [],
    requests = [],
    ctx = [],
    images = [],
    failures = [],
    answers = [];
  const adapter = engine({
    effort: "medium",
    ...more,
    infer: async (req) => {
      if (checks(req))
        return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(same) } }] };
      more.asked?.push(req);
      // Ordinary steps are quick ones. More thought follows trouble only.
      assert(["low", "medium"].includes(req.reasoning_effort));
      assert.equal(req.model, prefs.models.custom);
      assert.equal(req.messages.at(-1).content[0].image_url.url, images.at(-1));
      ctx.push(JSON.parse(req.messages.at(-1).content[1].text));
      if (ctx.length > script.length) throw Error("unexpected repeat");
      return {
        choices: [
          {
            finish_reason: "stop",
            message: {
              role: "assistant",
              content: JSON.stringify(script[ctx.length - 1]),
            },
          },
        ],
      };
    },
  });
  const gateway = new CustomGateway(
    "",
    {
      model: prefs.models.custom,
      baseUrl: prefs.customBaseUrl,
      language: "ko",
      preferences: "",
      status() {},
      arm() {},
      prepare() {},
      cancel() {},
      frame: async () => {
        const image =
          "data:image/jpeg;base64," +
          Buffer.from("fixture" + images.length).toString("base64");
        images.push(image);
        return image;
      },
      act: async (steps) => {
        validateModel(steps);
        inputs.push(steps);
        return "Executed";
      },
      done: (text) => answers.push(text),
      error: (e) => failures.push(e),
    },
    async (url, opt) => {
      assert.equal(url, prefs.customBaseUrl + "/chat/completions");
      assert.equal(opt.redirect, "error");
      assert(!opt.headers.Authorization);
      const payload = JSON.parse(opt.body);
      assert.equal(
        payload.messages
          .flatMap((m) => (Array.isArray(m.content) ? m.content : []))
          .filter((m) => m.type === "image_url").length,
        1,
      );
      requests.push(payload);
      return Response.json(await adapter.chat(payload, opt.signal));
    },
  );
  return {
    ctx,
    answers,
    inputs,
    images,
    requests,
    failures,
    run: async (goal) => {
      try {
        await gateway.ask(goal);
      } finally {
        gateway.close();
        adapter.close();
      }
    },
  };
}
test("0.9.9 portable profile keeps Korean speech directed to the same loopback adapter", () => {
  assert.equal(endpoint("whisper", plan(prefs).env), "http://127.0.0.1:18087");
});
test("0.9.9 gateway and local adapter exchange real desktop calls across four simulated views", async () => {
  const goal =
    "시험 서가에서 소나기를 검색하고 두 번째 책의 대출 가능 여부를 확인해 줘.";
  const m = mock([
    { action: "click", x: 100, y: 50, label: "서가", effect: "none" },
    {
      action: "fill",
      x: 500,
      y: 220,
      text: "소나기",
      submit: true,
      effect: "none",
    },
    { action: "click", x: 481, y: 561, label: "두 번째 책", effect: "none" },
    { action: "result", text: "대출 가능합니다." },
  ]);
  await m.run(goal);
  assert.deepEqual(m.failures, []);
  assert.deepEqual(m.answers, ["대출 가능합니다."]);
  assert.deepEqual(
    m.inputs.map((t) => t.map((s) => s.action)),
    [["click"], ["click", "type", "press"], ["click"]],
  );
  assert.equal(m.inputs[1][1].text, "소나기");
  assert.equal(m.inputs[1][2].text, "enter");
  assert.equal(new Set(m.images).size, 4);
  assert.deepEqual(
    m.ctx.map((x) => x.sent.length),
    [0, 1, 2, 3],
  );
  assert(m.ctx.every((x) => x.goal === goal));
  assert.equal(m.requests.length, 4);
});
test("a coordinate without an action cannot trigger a click through 0.9.9", async () => {
  const m = mock(Array(8).fill({ x: 415, y: 210 }));
  await m.run("보이는 강좌를 확인해 줘.");
  // Fresh looks are the only thing sent.
  assert.deepEqual(m.inputs, Array(3).fill([{ action: "wait", effect: "none" }]));
  assert.equal(m.requests.length, 4);
  assert.equal(m.answers.length, 1);
  assert.match(m.answers[0], /^끝내지 못했습니다/);
});
test("the fixed beginning and the picture are read ahead, with exactly the words of the real request", async () => {
  const asked = [], ahead = [];
  let busy = 0;
  const m = mock([
    { action: "click", x: 100, y: 50, label: "서가", effect: "none" },
    { action: "scroll", x: 500, y: 500, dy: 300, effect: "none" },
    { action: "result", text: "대출 가능합니다." },
  ], {
    asked,
    early: async (body) => {
      // One at a time: the engine has a single place for a request.
      assert.equal(busy++, 0);
      ahead.push({ body, before: asked.length });
      await new Promise((ok) => setTimeout(ok, 15));
      busy--;
      return { timings: {} };
    },
  });
  await m.run("책이 있는지 확인해 줘.");
  assert.deepEqual(m.answers, ["대출 가능합니다."]);
  assert.equal(asked.length, 3);
  const has = (b) => b.messages[1].content[0].type === "image_url";
  const pictures = ahead.filter((a) => has(a.body)), openings = ahead.filter((a) => !has(a.body));
  assert.equal(pictures.length, 3);
  assert.equal(openings.length, 3);
  for (const [i, real] of asked.entries()) {
    const early = pictures[i].body;
    assert.equal(early.messages[0].content, real.messages[0].content);
    assert.equal(early.messages[1].content[0].image_url.url, real.messages[1].content[0].image_url.url);
    assert.equal(early.reasoning_effort, real.reasoning_effort);
    assert.equal(early.max_tokens, 1);
    // What is read between two steps is the beginning of the next one.
    if (i) assert.equal(openings[i - 1].body.messages[0].content, real.messages[0].content);
    if (i) assert.equal(openings[i - 1].before, i);
  }
  // Nothing of the task or the page is in what is read between the steps.
  for (const { body } of openings) assert.doesNotMatch(JSON.stringify(body), /책이|서가|base64/);
  // After the end: the beginning of the next task.
  assert.equal(openings[2].body.messages[0].content, asked[0].messages[0].content);
});
