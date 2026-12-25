"use strict";
// The connection part for the paid service, against an invented service on this computer. No key, no internet.
const { test, after } = require("node:test"),
  assert = require("node:assert/strict"),
  http = require("node:http"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const remote = require("../core/remote.cjs"),
  { engine, generate, healthy } = require("../core/adapter.cjs"),
  { message, passing } = require("../core/asks.cjs"),
  { admit, ENGINES } = require("../core/runtime.cjs"),
  { requestFor, MODEL } = require("../core/decision.cjs");
const FAKE = "OFFLINE-TEST-THIS-IS-NOT-A-KEY";
// An invented service, model and price.
const NAME = "maker/invented-model-1",
  PRICE = { input: 0.2e-6, cached: 0.02e-6, output: 0.8e-6 };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "remote-"));
const open = [];
// Nothing but this computer may be asked in this file.
const real = globalThis.fetch,
  outside = [];
let doorAt = 0;
globalThis.fetch = (u, i) => {
  const at = new URL(String(u));
  if (at.hostname !== "127.0.0.1") {
    outside.push(at.host);
    throw Error("outside");
  }
  // The adapter always asks 18081, where the running app may be. Here it gets the door under test.
  if (at.port === "18081") at.port = String(doorAt);
  return real(at, i);
};
after(() => {
  for (const s of open) (s.close(), s.closeAllConnections());
  fs.rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(outside, []);
});
const listen = (s) => new Promise((ok) => (open.push(s), s.listen(0, "127.0.0.1", () => ok(s.address().port))));
const row = (o) => "data: " + JSON.stringify(o) + "\n\n";
const said = (text, { model = NAME, think = "", usage = { prompt_tokens: 1000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 400 } }, finish = "stop" } = {}) =>
  row({ id: "x", object: "chat.completion.chunk", model, choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }] }) +
  (think ? row({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, delta: { reasoning_content: think }, finish_reason: null }] }) : "") +
  [...text].map((c) => row({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, delta: { content: c }, finish_reason: null }] })).join("") +
  (finish ? row({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: finish }] }) : "") +
  (usage ? row({ id: "x", object: "chat.completion.chunk", choices: [], usage }) : "") +
  "data: [DONE]\n\n";
let nth = 0;
// `replies`: what the service answers, one after the other: a status or a text.
async function setup(replies, more = {}) {
  const got = [],
    name = path.join(dir, String(++nth));
  const service = http.createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    got.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
    const r = replies[Math.min(got.length, replies.length) - 1];
    if (typeof r === "function") return r(res);
    if (typeof r === "number") return res.writeHead(r, { "content-type": "application/json" }).end(JSON.stringify({ error: "no good: " + FAKE }));
    res.writeHead(200, { "content-type": "text/event-stream" });
    // In odd pieces, as a network brings them.
    const b = Buffer.from(r);
    for (let i = 0; i < b.length; i += 700) res.write(b.subarray(i, i + 700));
    res.end();
  });
  const port = await listen(service),
    book = remote.ledger({ file: name + ".json", settings: name + ".set", price: PRICE });
  const ask = remote.client({ key: async () => FAKE, to: { host: `http://127.0.0.1:${port}/api/v1`, model: NAME, price: PRICE }, book, pauses: [5, 5], gap: 0, hold: 60, ...more });
  doorAt = await listen(remote.door(ask, NAME));
  return { got, book, ask, file: name + ".json" };
}
const PIC = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const question = (effort = "medium", more = {}) =>
  requestFor({ url: PIC, context: { goal: "설정 열기" }, sent: [], ...more }, effort);
const sig = () => AbortSignal.timeout(5000);

test("the key stays with the address it was put in for, and nothing is built in", () => {
  const file = path.join(dir, "chosen.json"),
    usd = { input: 0.2, cached: 0.02, output: 0.8 },
    fine = { host: "https://api.example.com/v1/", model: NAME, keyFor: "https://api.example.com/v1", usdPerMillion: usd, dailyUsd: 1 };
  const put = (more) => (fs.writeFileSync(file, JSON.stringify({ ...fine, ...more })), remote.chosen(file));
  const at = put({});
  assert.deepEqual([at.host, at.model], ["https://api.example.com/v1", NAME]);
  assert.ok(Math.abs(at.price.output - PRICE.output) < 1e-12);
  for (const bad of [
    { host: "https://other.example.com/v1" },
    { host: "http://api.example.com/v1", keyFor: "http://api.example.com/v1" },
    { host: "https://name:word@api.example.com/v1" },
    { host: "https://api.example.com/v1?to=x" },
    { keyFor: "" },
    { model: "" },
    { model: "two words" },
    { usdPerMillion: undefined },
    { usdPerMillion: { ...usd, output: 0 } },
    { usdPerMillion: { ...usd, input: "free" } },
  ])
    assert.throws(() => put(bad), { code: "no_key" }, JSON.stringify(bad));
  assert.throws(() => remote.chosen(path.join(dir, "missing.json")), { code: "no_key" });
  const text = fs.readFileSync(path.join(__dirname, "../core/remote.cjs"), "utf8");
  assert.equal(text.match(/https?:\/\/[a-z0-9]/g), null);
});
test("an ordinary question goes out in documented fields and comes back in the usual form", async () => {
  const { got, book } = await setup([said('{"action":"wait","effect":"none"}', { think: "생각" })]);
  const marks = [];
  const r = await generate(question(), sig(), (k) => marks.push(k));
  assert.equal(r.choices[0].message.content, '{"action":"wait","effect":"none"}');
  assert.deepEqual([r.timings.prompt_n, r.timings.cache_n, r.timings.predicted_n], [1000, 400, 50]);
  assert.deepEqual(marks, ["firstDelta", "firstOutput"]);
  const { url, auth, body } = got[0];
  assert.equal(url, "/api/v1/chat/completions");
  assert.equal(auth, "Bearer " + FAKE);
  assert.deepEqual(Object.keys(body).sort(), ["max_completion_tokens", "max_thinking_tokens", "messages", "model", "reasoning_effort", "stream", "temperature"]);
  assert.equal(body.model, NAME);
  assert.equal(body.reasoning_effort, "high");
  assert.ok(body.max_completion_tokens > body.max_thinking_tokens);
  assert.equal(body.messages[1].content.find((p) => p.type === "image_url").image_url.url, PIC);
  assert.ok(Math.abs(book.state.usd - (600 * PRICE.input + 400 * PRICE.cached + 50 * PRICE.output)) < 1e-8);
});
test("the start's checks pass and the reminder of the rules never leaves this computer", async () => {
  const { got } = await setup([said("x")]);
  const health = await healthy(sig());
  assert.ok(remote.fits(health, NAME));
  assert.ok(!remote.fits(health, "maker/another"));
  assert.ok(ENGINES.remote.remote);
  const r = await generate({ ...question(), max_tokens: 1 }, sig());
  assert.equal(r.choices[0].finish_reason, "length");
  assert.equal(got.length, 0);
});
test("another model's answer is not used", async () => {
  await setup([said('{"action":"wait","effect":"none"}', { model: "maker/invented-model-2" })]);
  await assert.rejects(generate(question(), sig()), { code: "service_model" });
});
test("each kind of refusal is told apart, without a storm of questions", async () => {
  for (const [status, code, times] of [[401, "service_key", 1], [402, "service_balance", 1], [400, "service_refused", 1], [429, "service_busy", 3], [503, "service_busy", 3]]) {
    const { got, file } = await setup([status]);
    await assert.rejects(generate(question(), sig()), { code });
    assert.equal(got.length, times, String(status));
    assert.match(message(code), /^끝내지 못했습니다\. .*화면에 그대로 남아 있습니다\.$/u);
    const kept = fs.readFileSync(file, "utf8");
    assert.equal(JSON.parse(kept).last.status, status);
    assert.ok(!kept.includes(FAKE));
  }
  assert.ok(passing.has("service_busy") && !passing.has("service_key"));
});
test("a wrong key is not tried again at once, and a new one is read afterwards", async () => {
  let reads = 0;
  const { got } = await setup([401, said("ok")], { key: async () => (reads++, FAKE) });
  await assert.rejects(generate(question(), sig()), { code: "service_key" });
  await assert.rejects(generate(question(), sig()), { code: "service_key" });
  assert.equal(got.length, 1);
  await new Promise((ok) => setTimeout(ok, 80));
  assert.equal((await generate(question(), sig())).choices[0].message.content, "ok");
  assert.equal(reads, 2);
});
test("a busy moment passes by itself", async () => {
  const { got } = await setup([429, said("ok")]);
  assert.equal((await generate(question(), sig())).choices[0].message.content, "ok");
  assert.equal(got.length, 2);
});
test("without a key nothing is sent", async () => {
  const { got } = await setup([said("x")], { key: () => remote.readKey(path.join(dir, "none.key")) });
  await assert.rejects(generate(question(), sig()), { code: "service_key" });
  assert.equal(got.length, 0);
});
test("the daily limit holds, also after a new start and with unknown use", async () => {
  const { got, book, file } = await setup([said("x", { usage: null })]);
  await generate(question(), sig());
  assert.ok(book.state.usd > 0);
  fs.writeFileSync(file.replace(/json$/, "set"), '{"dailyUsd":0.01}');
  const s = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ ...s, usd: 0.0099 }));
  const again = remote.ledger({ file, settings: file.replace(/json$/, "set"), price: PRICE });
  const ask = remote.client({ key: async () => FAKE, to: { host: "http://127.0.0.1:9/api/v1", model: NAME, price: PRICE }, book: again });
  await assert.rejects(ask({ ...question(), stream: true }, sig()), { code: "service_limit" });
  assert.equal(got.length, 1);
  assert.equal(remote.ledger({ file, price: PRICE, now: () => new Date(Date.now() + 864e5) }).state.usd, 0);
});
test("a stream that breaks off is no answer", async () => {
  await setup([said('{"action"', { finish: "" })]);
  await assert.rejects(generate(question(), sig()));
  await setup([(res) => (res.writeHead(200, { "content-type": "text/event-stream" }), res.write(said("abc").slice(0, 300)), setTimeout(() => res.destroy(), 30))]);
  await assert.rejects(generate(question(), sig()));
});
test("an answer nobody waits for is dropped", async () => {
  let gone = false;
  await setup([(res) => (res.on("close", () => (gone = true)), res.writeHead(200, { "content-type": "text/event-stream" }), res.write(said("abc").slice(0, 300)))]);
  await assert.rejects(generate(question(), AbortSignal.timeout(150)));
  await new Promise((ok) => setTimeout(ok, 100));
  assert.ok(gone);
});
test("a fence around the answer is taken off, nothing else is changed", () => {
  assert.equal(remote.bare('```json\n{"a":1}\n```'), '{"a":1}');
  assert.equal(remote.bare('다음과 같습니다 {"a":1}'), '다음과 같습니다 {"a":1}');
});
test("only a page of this computer's own programs can use the door", async () => {
  await setup([said("x")]);
  const r = await real(`http://127.0.0.1:${doorAt}/health`, { headers: { origin: "https://example.com" } });
  assert.equal(r.status, 403);
});
test("a refused question is told to the person and the task ends", async () => {
  await setup([401]);
  const records = [],
    e = engine({ effort: "medium", meter: (r) => records.push(r) });
  try {
    await assert.rejects(e.chat({ model: MODEL, messages: [{ role: "user", content: "안녕" }] }, sig()), { code: "service_key" });
  } finally {
    e.close();
  }
  assert.ok(!JSON.stringify(records).includes(FAKE));
});
test("the graphics card's room does not matter, the main memory does", () => {
  const free = { asr: 0, adapter: 0, bxdCount: 0, count: 0, ram: 8000 };
  assert.ok(admit(free, { free: 100, temp: 80 }, "small", "remote"));
  assert.throws(() => admit({ ...free, ram: 3000 }, { free: 9000, temp: 40 }, "small", "remote"));
  assert.throws(() => admit({ ...free, count: 1 }, { free: 9000, temp: 40 }, "small", "remote"));
  assert.throws(() => admit({ ...free, ram: 6000 }, { free: 14000, temp: 40 }, "small", "basalt"));
});
test("the check from the key window tells what answered", async () => {
  const { ask, got } = await setup([said("Red.")]);
  const r = await remote.check(ask);
  assert.deepEqual([r.ok, r.sees, r.model], [true, true, NAME]);
  assert.match(got[0].body.messages[0].content[0].image_url.url, /^data:image\/png/);
  assert.equal(got[0].body.reasoning_effort, "none");
  const { ask: bad } = await setup([402]);
  assert.equal((await remote.check(bad)).code, "service_balance");
});
test("only the wrapping around one step is taken off", () => {
  const step = '{"action":"click","label":"검색","x":10,"y":20,"effect":"none"}',
    next = '{"action":"wait","effect":"none"}',
    f = remote.formed;
  assert.deepEqual(f(step), { text: step, form: "clean" });
  assert.deepEqual(f("```json\n" + step + "\n```"), { text: step, form: "fence" });
  assert.deepEqual(f("검색 칸을 누릅니다.\n" + step), { text: step, form: "around" });
  assert.deepEqual(f(step + "\n" + next), { text: step, form: "several" });
  assert.deepEqual(f("[" + step + ",\n" + next + "]"), { text: step, form: "several" });
  const lines = f('{"action":"result","text":"첫째 줄\n둘째 \\"줄\\" }"}');
  assert.equal(lines.form, "breaks");
  assert.equal(JSON.parse(lines.text).text, '첫째 줄\n둘째 "줄" }');
  // What is not clear stays as it was and is refused as before.
  for (const [text, form] of [["먼저 " + step + " 다음에 " + next, "unclear"], ['{"action":"cli', "cut"], ["완료했습니다.", "words"], ["", "empty"], ['{"a":1,}', "broken"]])
    assert.deepEqual(f(text), { text, form });
});
test("the kinds of form are counted, never the words", async () => {
  const { file } = await setup([said('비밀문장\n{"action":"wait","effect":"none"}')]);
  const r = await generate(question(), sig());
  assert.equal(r.choices[0].message.content, '{"action":"wait","effect":"none"}');
  const kept = fs.readFileSync(file, "utf8");
  assert.equal(JSON.parse(kept).forms.around, 1);
  assert.ok(!kept.includes("비밀문장"));
});
test("idle thoughts are short, paced, and leave most of the day's money for tasks", async () => {
  const { ask, book, got, file } = await setup([said('{"done":""}')]);
  await generate({ ...question("medium"), opensky_decision: undefined, opensky_thought: true }, sig());
  assert.equal(got[0].body.reasoning_effort, "low");
  assert.equal(got[0].body.opensky_thought, undefined);
  assert.ok(book.state.idleUsd > 0 && book.state.idleUsd === book.state.usd);
  const t = Date.now();
  for (let i = 0; i < remote.IDLE.burst; i++) assert.equal(ask.rest(t), 0);
  const wait = ask.rest(t);
  assert.ok(wait > 0 && wait <= remote.IDLE.every);
  assert.equal(ask.rest(t + remote.IDLE.every), 0);
  book.state.idleUsd = 0.31;
  assert.equal(ask.rest(t + 1e7), remote.IDLE.full);
  await generate(question(), sig());
  assert.equal(got.length, 2);
  assert.ok(file);
});
test("the local model is the default, and no other model takes its place when the chosen service cannot start", async () => {
  const { run, liveRoute } = require("../portable.cjs"),
    { build } = require("../core/profile.cjs");
  const tried = [],
    ops = {
      state: () => ({ asr: 0, adapter: 0, bxdCount: 0, count: 0, ram: 17000 }),
      gpu: () => ({ free: 14500, temp: 35 }),
      start: async (o) => {
        tried.push(o.engine);
        throw Object.assign(Error("startup"), { code: "startup" });
      },
    };
  await assert.rejects(run(build(true), ops, liveRoute, "remote"));
  await assert.rejects(run(build(true), ops, liveRoute));
  assert.deepEqual(tried, ["remote", "bxd"]);
});
