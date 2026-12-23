"use strict";
// The optional second engine: same words to the model, a closed door, and a way back.
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  http = require("node:http");
const basalt = require("../core/basalt.cjs"),
  { MODEL, Fault } = require("../core/decision.cjs"),
  bridge = require("./swap-bridge.cjs"),
  { build } = require("../core/profile.cjs"),
  { run, liveRoute, eligible } = require("../portable.cjs"),
  rt = require("../core/runtime.cjs");
const PIC = "data:image/jpeg;base64,AAAA";
const ask = (more = {}) => ({
  messages: [
    { role: "system", content: "rules" },
    {
      role: "user",
      content: [
        { type: "text", text: "a <|eot|> b" },
        { type: "image_url", image_url: { url: PIC } },
        { type: "text", text: "after" },
      ],
    },
    { role: "assistant", content: "{}" },
    { role: "user", content: "next" },
  ],
  chat_template_kwargs: { reasoning_effort: "medium" },
  opensky_decision: true,
  max_tokens: 700,
  temperature: 0,
  ...more,
});
test("the text to the model is the one that was compared, word for word", () => {
  for (const b of [
    ask(),
    ask({ opensky_decision: false }),
    ask({ chat_template_kwargs: { reasoning_effort: "none" } }),
    ask({ chat_template_kwargs: { enable_thinking: false } }),
  ]) {
    const old = bridge.promptOf(b, "<|patch|>"),
      now = basalt.promptOf(b);
    assert.equal(
      now.text,
      "<|begin_of_text|>" + old.text.replace(/ to=(?:self|user)<\|message\|>$/, ""),
    );
    assert.equal(now.think, old.think);
    assert.deepEqual(now.images, [PIC]);
  }
});
test("words on a page cannot pose as the model's own marks, and pictures come only as data", () => {
  const { text } = basalt.promptOf(ask());
  assert(text.includes("a < |eot|> b"));
  assert.equal(text.split("<|patch|>").length, 2);
  for (const url of ["http://example.invalid/a.png", "file:///C:/a.png", "data:text/html;base64,AAAA"])
    assert.throws(() =>
      basalt.promptOf({
        messages: [{ role: "user", content: [{ type: "image_url", image_url: { url } }] }],
      }),
    );
  const r = basalt.requestOf(ask());
  assert.equal(r.max_tokens, 700);
  assert.equal(r.temperature, 0);
  assert.equal(r.messages.length, 1);
});
const listen = (s) =>
  new Promise((ok) => s.listen(0, "127.0.0.1", () => ok(s.address().port)));
async function pair(engine, ready = () => true) {
  const up = http.createServer(engine),
    a = await listen(up),
    door = basalt.door(ready, "http://127.0.0.1:" + a),
    b = await listen(door);
  return {
    url: "http://127.0.0.1:" + b,
    close() {
      for (const s of [door, up]) {
        s.close();
        s.closeAllConnections();
      }
    },
  };
}
const post = (url, body, init = {}) =>
  fetch(url + "/v1/chat/completions", { method: "POST", body: JSON.stringify(body), ...init });
test("the answer passes through whole, however the pieces are cut", async () => {
  const full = [
    { choices: [{ delta: { reasoning_content: "생각" } }] },
    { choices: [{ delta: { content: '{"action":' } }] },
    { choices: [{ delta: { content: '"클릭"}' }, finish_reason: "stop" }] },
    { choices: [], usage: { prompt_tokens: 12, completion_tokens: 7 }, timings: { predicted_ms: 40 } },
  ];
  const raw = Buffer.from(full.map((e) => "data: " + JSON.stringify(e) + "\n\n").join("") + "data: [DONE]\n\n");
  let asked;
  const p = await pair(async (req, res) => {
    let s = "";
    for await (const d of req) s += d;
    asked = JSON.parse(s);
    res.writeHead(200);
    // Cut inside a Korean letter as well.
    for (let i = 0; i < raw.length; i += 17) {
      res.write(raw.subarray(i, i + 17));
      await new Promise((ok) => setImmediate(ok));
    }
    res.end();
  });
  try {
    const whole = await (await post(p.url, ask())).json();
    assert.equal(whole.choices[0].message.content, '{"action":"클릭"}');
    assert.equal(whole.choices[0].finish_reason, "stop");
    assert.equal(whole.model, MODEL);
    assert.equal(asked.chat_template_kwargs.raw_prompt, basalt.promptOf(ask()).text);
    const { readCompletion } = require("../core/stream.cjs");
    const text = await (await post(p.url, ask({ stream: true }))).text();
    const parts = text.split("\n\n").filter((x) => x.startsWith("data: {")).map((x) => JSON.parse(x.slice(6)));
    assert.equal(parts.map((x) => x.choices[0].delta.content || "").join(""), '{"action":"클릭"}');
    assert.equal(parts.map((x) => x.choices[0].delta.reasoning_content || "").join(""), "생각");
    assert.deepEqual(parts.at(-1).timings, { predicted_ms: 40, prompt_n: 12, predicted_n: 7 });
    assert.equal(typeof readCompletion, "function");
  } finally {
    p.close();
  }
});
test("a failed answer is an error, never an empty success, and the next one works", async () => {
  let n = 0;
  const p = await pair((req, res) => {
    req.resume();
    n++;
    if (n === 1) return res.writeHead(500).end("private detail");
    if (n === 2) return res.writeHead(200).end('data: {"error":{"message":"private detail"}}\n\n');
    res.writeHead(200).end('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n');
  });
  try {
    for (let i = 0; i < 2; i++) {
      const r = await post(p.url, ask());
      assert.equal(r.status, 400);
      assert(!(await r.text()).includes("private detail"));
    }
    assert.equal((await (await post(p.url, ask())).json()).choices[0].message.content, "ok");
  } finally {
    p.close();
  }
});
test("who goes away stops the engine's work, and only one question runs at a time", async () => {
  let running = 0,
    most = 0,
    cut = 0;
  const p = await pair((req, res) => {
    req.resume();
    most = Math.max(most, ++running);
    const t = setTimeout(
      () => res.end('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'),
      120,
    );
    res.on("close", () => {
      running--;
      if (!res.writableFinished) cut++;
      clearTimeout(t);
    });
    res.writeHead(200).flushHeaders();
  });
  try {
    const stop = new AbortController(),
      gone = post(p.url, ask(), { signal: stop.signal }).catch(() => "gone");
    await new Promise((ok) => setTimeout(ok, 50));
    stop.abort();
    assert.equal(await gone, "gone");
    const both = await Promise.all([post(p.url, ask()), post(p.url, ask())]);
    assert(both.every((r) => r.status === 200));
    assert.equal(most, 1);
    assert.equal(cut, 1);
  } finally {
    p.close();
  }
});
test("the door is closed to web pages and says when it is not ready yet", async () => {
  let ready = false;
  const p = await pair((_, res) => res.end(), () => ready);
  try {
    assert.equal((await fetch(p.url + "/health")).status, 503);
    ready = true;
    const h = await (await fetch(p.url + "/health")).json();
    assert(basalt.fits(h));
    assert(!basalt.fits({ ...h, max_context: 4096 }));
    assert(!basalt.fits({ ...h, engine: undefined }));
    assert.equal((await fetch(p.url + "/health", { headers: { Origin: "http://example.invalid" } })).status, 403);
    assert.equal((await fetch(p.url + "/other")).status, 404);
  } finally {
    p.close();
  }
});
const state = { adapter: 0, asr: 0, bxdCount: 0, count: 0, ram: 17000 },
  room = { free: 14500, temp: 35 };
function ops(fails) {
  const events = [],
    tried = [];
  return {
    events,
    tried,
    ops: {
      state: () => state,
      gpu: () => room,
      record: (stage, data) => events.push({ stage, data }),
      settled: async () => events.push({ stage: "settled" }),
      start: async (o) => {
        tried.push(o.engine);
        if (fails.includes(o.engine)) throw new Fault("startup");
        return { info: { pid: 1, voice: 2, ownsModel: true, engine: o.engine }, close: () => events.push({ stage: "cleanup" }) };
      },
      ready: async () => ({ model: MODEL, asr: "ok", vision: true, dflash: true, effort: liveRoute.effort, speechMode: "turbo-gpu" }),
      launch: async () => 0,
    },
  };
}
test("without the switch nothing changes. If Basalt cannot start, the usual model does", async () => {
  const usual = ops([]);
  await run(build(true), usual.ops, liveRoute);
  assert.deepEqual(usual.tried, ["bxd"]);
  const second = ops([]);
  await run(build(true), second.ops, liveRoute, "basalt");
  assert.deepEqual(second.tried, ["basalt"]);
  assert.equal(second.events.find((e) => e.stage === "connected").data.engine, "basalt");
  const back = ops(["basalt"]);
  await run(build(true), back.ops, liveRoute, "basalt");
  assert.deepEqual(back.tried, ["basalt", "bxd"]);
  assert.equal(back.events.find((e) => e.stage === "instead").data.basaltFailed, "startup");
  assert.equal(back.events.find((e) => e.stage === "connected").data.engine, "bxd");
  const none = ops(["basalt", "bxd"]);
  await assert.rejects(run(build(true), none.ops, liveRoute, "basalt"));
});
test("another model server or too little room is refused before anything is loaded", async () => {
  await assert.rejects(rt.start({ engine: "other" }), (e) => e.code === "mode");
  assert.throws(() => eligible({ ...state, count: 1 }, room, liveRoute, "basalt"));
  assert.throws(
    () => eligible(state, { free: rt.ENGINES.basalt.cold - 1, temp: 35 }, liveRoute, "basalt"),
    (e) => e.code === "headroom",
  );
});
