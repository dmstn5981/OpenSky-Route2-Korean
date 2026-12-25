"use strict";
// The camera that goes on during a request. No model, no screen.
const test = require("node:test"), assert = require("node:assert/strict"), Module = require("node:module");
const { Camera } = require("../keyboard0914/app/camera");
// A screen is ten letters, each one a tenth of it.
const grid = (f) => ({ light: Uint8Array.from({ length: 100 }, (_, i) => f.charCodeAt(Math.floor(i / 10)) * 10 % 251), ink: new Uint8Array(100).fill(1) });
const film = (frames) => { let t = 0, n = 0; return new Camera({ grid, clock: () => t, pause: async (ms) => { t += ms; await null; }, take: async () => frames[Math.min(n++, frames.length - 1)] }); };
const on = () => new AbortController().signal;
test("another page is told once it stands still", async () => {
  const c = film(["aaaaaaaaaa", "abababbbbb", "bbbbbbbbbb", "bbbbbbbbbb"]);
  assert.equal(await c.other("aaaaaaaaaa", on()), "bbbbbbbbbb"); assert.equal(c.clock(), 1400);
});
test("a film, or a little change, is no news", async () => {
  let i = 0; const c = film([]); c.take = async () => "aaaaaaaa" + String.fromCharCode(98 + (i++ % 9)) + "a";
  assert.equal(await c.other("aaaaaaaaaa", on(), { until: 5000 }), null);
  assert.equal(await film(["aaaaaaaaab"]).other("aaaaaaaaaa", on(), { until: 3000 }), null);
  assert.equal(await film(["aaaaaaaaab"]).other("aaaaaaaaaa", on(), { until: 3000, front: () => true }), "aaaaaaaaab");
});
test("a picture that cannot be taken ends nothing, and the signal does", async () => {
  let n = 0; const c = film([]); c.take = async () => { if (n++ < 2) throw Error("no"); return "bbbbbbbbbb"; }; assert.equal(await c.other("aaaaaaaaaa", on()), "bbbbbbbbbb");
  const stop = new AbortController(), d = film(["aaaaaaaaaa"]); d.pause = async () => stop.abort(); assert.equal(await d.other("aaaaaaaaaa", stop.signal), null);
});
test("while a step runs, a screen at rest is passed on once, and pictures of a check are not taken twice", async () => {
  const stop = new AbortController(), told = [], frames = ["a", "b", "b", "b", "c", "c", "c", "c"], c = film(frames); c.asked = "a"; let k = 0; const { pause } = c; c.pause = async (ms) => { if (++k > 9) stop.abort(); await pause(ms); };
  await c.follow(stop.signal, (f) => told.push(f)); assert.deepEqual(told, ["b", "c"]);
  const e = film(["z"]); let taken = 0, j = 0; e.take = async () => { taken++; return "z"; }; const s2 = new AbortController(), p2 = e.pause; e.pause = async (ms) => { await p2(ms); e.saw("y"); if (++j > 5) s2.abort(); };
  await e.follow(s2.signal, () => assert.fail("told")); assert.equal(taken, 0);
});
// The question itself, with a server that never answers about the old screen.
const load = Module._load; Module._load = function (id, ...r) { return id === "electron" ? { nativeImage: {}, app: { getPath: () => "" } } : load.call(this, id, ...r); };
const Chat = require("../keyboard0914/app/chat-completions");
const url = (s) => "data:image/jpeg;base64," + Buffer.from(s).toString("base64");
function chat({ watch, answer }) {
  const asked = [], out = {}; let n = 0;
  class Local extends Chat { static endpoint = "http://127.0.0.1:1/v1/chat/completions"; static label = "test"; static rate = 16000; static headers = {}; }
  const c = new Local("", { status: () => {}, arm: () => {}, preferences: "", model: "m", language: "ko", cancel: () => {}, done: (t) => (out.done = t), error: (t) => (out.error = t), frame: async () => url("screen" + ++n), bind: () => async () => "ok", act: async () => "ok", watch },
    async (_, o) => { const b = JSON.parse(o.body); asked.push(b); const r = await answer(asked.length, b, o.signal); return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: r } }] }), { headers: { "content-type": "application/json" } }); });
  return { c, asked, out };
}
const never = (signal) => new Promise((_, no) => signal.addEventListener("abort", () => no(signal.reason), { once: true }));
test("a question about an old screen is dropped and asked with the new one", async () => {
  let w = 0; const { c, asked, out } = chat({ watch: async (f, s) => (w++ ? never(s).catch(() => false) : true), answer: async (n, b, s) => (n === 1 ? never(s) : "다 됐습니다.") });
  await c.ask("창 열어 줘"); assert.equal(out.error, undefined); assert.equal(out.done, "다 됐습니다."); assert.equal(asked.length, 2);
  assert.equal(asked[0].renewed, undefined); assert.equal(asked[1].renewed, true);
  const users = (b) => b.messages.filter((m) => m.role === "user" && Array.isArray(m.content)); assert.equal(users(asked[1]).length, 1); assert.equal(users(asked[1])[0].content[0].text, "창 열어 줘"); assert.notEqual(users(asked[0])[0].content.at(-1).image_url.url, users(asked[1])[0].content.at(-1).image_url.url);
});
test("at most twice, and a finished answer stays", async () => {
  const { c, asked, out } = chat({ watch: async () => true, answer: async (n, b, s) => (n < 3 ? never(s) : "끝.") }); await c.ask("창 열어 줘"); assert.equal(asked.length, 3); assert.equal(out.done, "끝.");
  const b = chat({ watch: (f, s) => never(s).catch(() => true), answer: async () => "끝." }); await b.c.ask("창 열어 줘"); assert.equal(b.asked.length, 1); assert.equal(b.out.done, "끝.");
});
test("the core takes the renewed question for the same step, and any other repeat not", async () => {
  const { engine } = require("../core/adapter.cjs"), { MODEL } = require("../core/decision.cjs"), { checks, same } = require("./same.cjs"), { tool } = require("../keyboard0914/app/commands");
  const reply = (o) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(o) } }] });
  let hang = false; const e = engine({ effort: "medium", infer: async (req, signal) => (checks(req) ? reply(same) : hang ? never(signal) : reply({ action: "scroll", x: 500, y: 500, dy: 900, effect: "none" })) });
  const first = [{ role: "system", content: "policy" }, { role: "user", content: [{ type: "text", text: "글 읽어 줘" }, { type: "image_url", image_url: { url: url("a") } }] }];
  const body = (messages, more) => ({ model: MODEL, tools: [{ type: "function", function: tool }], messages, ...more }), m = (await e.chat(body(first))).choices[0].message;
  const second = (u) => [...first.slice(0, 1), { role: "user", content: first[1].content.slice(0, 1) }, m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: "Executed" }, { role: "user", content: [{ type: "text", text: "Updated screen after your actions." }, { type: "image_url", image_url: { url: url(u) } }] }];
  hang = true; const stop = new AbortController(), old = e.chat(body(second("b")), stop.signal); setTimeout(() => stop.abort(), 40); await assert.rejects(old); hang = false;
  const r = (await e.chat(body(second("c"), { renewed: true }))).choices[0].message; assert(r.tool_calls, r.content);
  const again = (await e.chat(body(second("d")))).choices[0].message; assert(!again.tool_calls); e.close();
});
