"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const {
  MODEL,
  parse,
  fromHistory,
  requestFor,
  deliver,
  unpack,
} = require("../core/decision.cjs");
const { engine, infoOnly } = require("../core/adapter.cjs");
const { validateModel, tool } = require("../upstream-0.9.14/app/commands");
const { Guard } = require("../upstream-0.9.14/app/controls/guard");
const { cost } = require("../upstream-0.9.14/app/controls/cost");
const { spokenStop } = require("../upstream-0.9.14/app/languages");
const { CustomGateway } = require("../upstream-0.9.14/app/vercel");
const { View } = require("../upstream-0.9.14/app/zoom");
const { wave } = require("../upstream-0.9.14/app/speech");
const { wave: blocks } = require("../core/speech.cjs");
const fresh = (data = "AQID") => ({
  role: "user",
  content: [
    { type: "text", text: "두 개의 자료를 비교해서 근거까지 보여 줘." },
    { type: "image_url", image_url: { url: "data:image/jpeg;base64," + data } },
  ],
});
const body = () => ({
  model: MODEL,
  tools: [{ type: "function", function: tool }],
  messages: [{ role: "system", content: "policy" }, fresh()],
});
const click =
  '{"action":"click","label":"자료 A","x":425,"y":467,"effect":"none"}';
const asJSON = (content) => ({
  choices: [{ finish_reason: "stop", message: { role: "assistant", content } }],
});
const successful = async () => asJSON(click);
const opt = (x = {}) => ({
  model: MODEL,
  baseUrl: "http://127.0.0.1:18087/v1",
  language: "ko",
  preferences: "",
  arm() {},
  status() {},
  prepare() {},
  cancel() {},
  frame: async () => fresh().content[1].image_url.url,
  ...x,
});
const badCases = [
  "assistant to=desktop" + click,
  '{"x":307,"y":977}',
  click + click,
  "[]",
  "{}",
  '["bad"]',
  '{"action":"click","x":1,"x":2,"y":4,"effect":"none"}',
  '{"action":"click","x":9,"y":4,"\\u0078":6,"effect":"none"}',
  '{"action":"click","x":1001,"y":16,"effect":"none"}',
  '{"action":"click","x":-1,"y":5,"effect":"none"}',
  '{"action":"click","x":7.1,"y":5,"effect":"none"}',
  '{"action":"click","x":7,"y":5}',
  '{"action":"click","x":7,"y":5,"effect":"approve"}',
  '{"action":"click","x":7,"y":5,"effect":"none","extra":true}',
  '{"action":"fill","x":76,"y":9,"text":"abc\\n마침","submit":true,"effect":"none"}',
  '{"action":"press","text":"meta+r","effect":"none"}',
  '{"action":"open","text":"powershell","effect":"none"}',
  '{"action":"open","text":"설정","x":5,"y":5,"effect":"none"}',
  '{"action":"open","text":"설정","effect":"send"}',
  '{"action":"open","text":"","effect":"none"}',
  '{"action":"zoom","x":900,"y":5,"w":250,"h":300,"effect":"none"}',
  '{"action":"scroll","dy":5000,"effect":"none"}',
  '{"action":"click","x":7,"y":5,"effect":"none","label":"a\\u202ec"}',
  '{"action":"blocked","text":"정보가 없습니다.","x":12}',
  '{"action":"click","x":7,"y":5,"effect":"none","note":{"type":"action"}}',
];
for (const [i, s] of badCases.entries())
  test("reject invalid model proposal " + i, () =>
    assert.throws(() => parse(s)),
  );
for (const [i, text] of [
  "https://example.invalid/page?data=1",
  "cmd /c text",
  "powershell -Command",
  "mailto:test",
  "node -e",
  "foo | bar",
  "something.exe",
  "file:///x",
  "@foo",
  "javascript:alert(1)",
  "a;b",
].entries()) {
  test("reject a direct URI or command " + i, () =>
    assert.throws(() =>
      parse(
        JSON.stringify({
          action: "fill",
          text,
          x: 44,
          y: 10,
          submit: true,
          effect: "none",
        }),
      ),
    ),
  );
}
test("bounded literal search only, full step batch validated", () => {
  const f = parse(
    '{"action":"fill","x":42,"y":310,"text":"자료집","submit":true,"effect":"none"}',
  );
  assert.deepEqual(
    validateModel(f.steps).map((s) => s.action),
    ["click", "type", "press"],
  );
  assert.equal(f.steps[2].text, "enter");
});
test("never repair a truncated answer", async () => {
  const generated = engine({
    infer: async () => ({
      ...asJSON(click),
      choices: [
        {
          finish_reason: "length",
          message: { role: "assistant", content: click },
        },
      ],
    }),
  });
  const msg = (await generated.chat(body())).choices[0].message;
  // The cut text is dropped. The task goes on with a new picture.
  assert.deepEqual(JSON.parse(msg.tool_calls[0].function.arguments), {
    steps: [{ action: "wait", effect: "none" }],
  });
  generated.close();
});
test("refusals and multi-choice responses are not actions", () => {
  const x = asJSON(click);
  x.choices[0].message.refusal = "No";
  assert.throws(() => unpack(x));
  x.choices.push(x.choices[0]);
  assert.throws(() => unpack(x));
});
test("one model route sees the newest image and original goal, no expected answers", async () => {
  const b = body(),
    e = engine({ infer: successful });
  const first = (await e.chat(b)).choices[0].message;
  assert.equal(first.tool_calls.length, 1);
  b.messages.at(-1).content.splice(1);
  b.messages.push(
    first,
    { role: "tool", tool_call_id: first.tool_calls[0].id, content: "Executed" },
    fresh("BAUG"),
  );
  const second = (await e.chat(b)).choices[0].message;
  // The same input is never sent again. One fresh look, then a clear stop.
  assert.deepEqual(JSON.parse(second.tool_calls[0].function.arguments), {
    steps: [{ action: "wait", effect: "none" }],
  });
  b.messages.at(-1).content.splice(1);
  b.messages.push(
    second,
    { role: "tool", tool_call_id: second.tool_calls[0].id, content: "Executed" },
    fresh("BAUG"),
  );
  let last = second;
  let looks = 1;
  for (; looks < 9; looks++) {
    last = (await e.chat(b)).choices[0].message;
    if (!last.tool_calls) break;
    assert.deepEqual(JSON.parse(last.tool_calls[0].function.arguments), {
      steps: [{ action: "wait", effect: "none" }],
    });
    b.messages.at(-1).content.splice(1);
    b.messages.push(
      last,
      { role: "tool", tool_call_id: last.tool_calls[0].id, content: "Executed" },
      fresh("BAUG"),
    );
  }
  assert.equal(looks, 3);
  assert.match(last.content, /^끝내지 못했습니다/);
  const replay = (await e.chat(b)).choices[0].message;
  assert(!replay.tool_calls);
  e.close();
});
test("history, tool id and goal are bound; tampered goal is rejected", async () => {
  const e = engine({ infer: successful }),
    b = body(),
    m = (await e.chat(b)).choices[0].message;
  b.messages[1].content[0].text = "새로운 요청";
  b.messages[1].content.splice(1);
  b.messages.push(
    m,
    { role: "tool", tool_call_id: m.tool_calls[0].id, content: "Executed" },
    fresh(),
  );
  assert(!(await e.chat(b)).choices[0].message.tool_calls);
  e.close();
});
test("latest screen only and notes travel across a new screen, fresh id for each", () => {
  const cache = new Map(),
    save = (id, t) => cache.set(id, t),
    read = (id) => cache.get(id);
  const b = body(),
    p = fromHistory(b, read);
  const a = deliver(
    p,
    parse(
      '{"action":"click","x":12,"y":91,"label":"이동","note":"첫 항목은 47점","effect":"none"}',
    ),
    save,
  );
  b.messages.at(-1).content.splice(1);
  b.messages.push(
    a,
    { role: "tool", tool_call_id: a.tool_calls[0].id, content: "Executed" },
    fresh("BAUG"),
  );
  b.messages.at(-1).content[0].text = "Updated screen after your actions.";
  const q = fromHistory(b, read),
    d = requestFor(q, "high");
  assert.equal(d.messages.length, 2);
  assert(!JSON.stringify(d).includes("AQID"));
  assert(JSON.stringify(d).includes("BAUG"));
  assert.match(JSON.stringify(d), /47점/);
  assert.equal(q.context.goal, p.context.goal);
  assert.equal(d.reasoning_effort, "high");
  assert.equal(d.chat_template_kwargs.reasoning_effort, "high");
  assert(!d.response_format);
  const next = deliver(q, parse(click), save);
  assert.notEqual(a.tool_calls[0].id, next.tool_calls[0].id);
});
test("no images fetched from remote sources and no mixed image requests", () => {
  const b = body();
  b.messages.at(-1).content[1].image_url.url = "https://example.invalid/p";
  assert.throws(() => fromHistory(b, () => {}));
  const c = body();
  c.messages[1].content.push(fresh().content[1]);
  assert.throws(() => fromHistory(c, () => {}));
});
test("dialogue and setup can never submit a desktop action", async () => {
  const e = engine({ infer: successful });
  const result = await e.chat({
    model: MODEL,
    messages: [{ role: "user", content: "이전 대화를 다시 말해." }],
  });
  assert(!result.choices[0].message.tool_calls);
  assert.throws(() => infoOnly(body()));
  e.close();
});
test("approval data does not come from an on-screen button or model", () => {
  const s = parse(click).steps[0];
  assert.equal(cost(s, { item: { name: "결제" }, app: "fixture" }), "pay");
  assert.equal(
    cost({ ...s, effect: "delete" }, { item: { name: "Open" } }),
    "delete",
  );
  assert.equal(cost(s, { item: { name: "삭제" } }), "delete");
  assert.equal(cost(s, { item: { name: "상세 정보" } }), null);
});
test("only isolated stop utterances pass the official speech gate", () => {
  assert(spokenStop("중지"));
  assert(spokenStop("듣기 중지"));
  assert(!spokenStop("중지 버튼의 위치가 어디야"));
  assert(!spokenStop("중지하지 마"));
});
test("audio format gate refuses different rates and broken files", () => {
  const data = (r) =>
    Buffer.from(wave(Buffer.alloc(640), r).split(",")[1], "base64");
  assert.equal(blocks(data(16000)), 1);
  assert.throws(() => blocks(data(24000)));
  assert.throws(() => blocks(data(16000).subarray(0, 80)));
});
const newGuard = () =>
  new Guard({
    access: { close() {} },
    bounds: () => null,
    reviewMode: () => "matters",
    patchMatches: () => true,
  });
test("official one-use observation drops late, replayed or two-click batches", async () => {
  const g = newGuard();
  let n = 0;
  await g.observe("A");
  const first = g.bind("A", () => ++n);
  await g.observe("A");
  await assert.rejects(first(parse(click).steps));
  // Since 0.9.13 the first click of such a plan goes out, and the AI hears that the rest did not.
  await g.observe("A");
  const both = g.bind("A", (steps) => ((sent = steps.length), "Executed"));
  let sent = 0;
  assert.match(await both([...parse(click).steps, ...parse(click).steps]), /Step 2 and later were not sent/u);
  assert.equal(sent, 1);
  const stale = g.bind("A", () => ++n);
  g.reset();
  await assert.rejects(stale(parse(click).steps));
  await g.observe("B");
  const once = g.bind("B", () => ++n);
  await once(parse(click).steps);
  await assert.rejects(once(parse(click).steps));
  assert.equal(n, 1);
});
test("Stop during inference prevents dispatch even when the provider returns late", async () => {
  let resume,
    entered,
    n = 0;
  const ready = new Promise((r) => (entered = r));
  const c = new CustomGateway(
    null,
    opt({ act: async () => ++n, done() {}, error: () => ++n }),
    async () => {
      entered();
      await new Promise((r) => (resume = r));
      return Response.json({
        choices: [
          {
            finish_reason: "tool_calls",
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "a",
                  type: "function",
                  function: {
                    name: "desktop",
                    arguments: JSON.stringify({ steps: parse(click).steps }),
                  },
                },
              ],
            },
          },
        ],
      });
    },
  );
  const pending = c.ask("지금 보이는 자료를 확인해 줘");
  await ready;
  c.interrupt();
  resume();
  await pending;
  assert.equal(n, 0);
  c.close();
});
test("official view refuses an invalid batch before it reaches the driver", async () => {
  let n = 0;
  const v = new View({ frame: async () => "example", act: () => n++ });
  await v.read(() => true);
  assert.throws(() =>
    v.resolve([
      ...parse(click).steps,
      { action: "type", text: "abc", effect: "missing" },
    ]),
  );
  assert.equal(n, 0);
});
