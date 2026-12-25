"use strict";
// Another model server on this computer. The server here is a stand-in.
const test = require("node:test"), assert = require("node:assert/strict"), http = require("node:http");
const near = require("../core/nearby.cjs"), { MODEL } = require("../core/decision.cjs"), { readCompletion } = require("../core/stream.cjs");
const url = "data:image/png;base64,AAAA";
const listen = (s) => new Promise((ok) => s.listen(0, "127.0.0.1", () => ok(s.address().port)));
test("only a server on this computer is taken", () => {
  assert.equal(near.address("http://127.0.0.1:11434/v1/"), "http://127.0.0.1:11434/v1");
  for (const bad of ["https://example.com/v1", "http://192.168.0.5:1234/v1", "http://a:b@127.0.0.1:1/v1", "http://127.0.0.1:18081/v1", "x", undefined]) assert.equal(near.address(bad), "");
  assert.throws(() => near.chosen({ server: "http://127.0.0.1:1/v1" }), (e) => e.code === "no_server");
});
async function setup(t, reply) {
  const seen = [], up = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { if (q.method === "GET") return r.end("{}"); seen.push(JSON.parse(b)); reply(r); }); });
  const to = { host: "http://127.0.0.1:" + (await listen(up)) + "/v1", model: "small-vision" }, d = near.door(to), port = await listen(d);
  t.after(() => { for (const s of [d, up]) { s.close(); s.closeAllConnections(); } });
  const ask = async (more = {}) => readCompletion(await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: MODEL, stream: true, max_tokens: 330, messages: [{ role: "system", content: "rules" }, { role: "user", content: [{ type: "image_url", image_url: { url } }, { type: "text", text: "{}" }] }], ...more }) }), new AbortController().signal);
  return { seen, to, port, ask };
}
const said = (...parts) => (r) => { r.writeHead(200, { "Content-Type": "text/event-stream" }); for (const p of parts) r.write("data: " + JSON.stringify({ choices: [{ delta: { content: p }, finish_reason: null }] }) + "\n\n"); r.end('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'); };
test("a decision arrives in the right form, without thinking, under the server's own model name", async (t) => {
  const s = await setup(t, said("```json\n", '{"action":"wait"}', "\n```")), r = await s.ask({ opensky_decision: true });
  assert.equal(r.choices[0].message.content, '{"action":"wait"}');
  assert.equal(s.seen[0].model, "small-vision"); assert.equal(s.seen[0].max_tokens, 330); assert.equal(s.seen[0].chat_template_kwargs.enable_thinking, false);
});
test("a question that is too long is told apart, so that it is asked again with less", async (t) => {
  const s = await setup(t, (r) => r.writeHead(400).end('{"error":"the request exceeds the available context size"}'));
  await assert.rejects(s.ask(), (e) => e.code === "long" && e.over > 0);
});
test("a server without that model is named as the reason", async (t) => {
  const s = await setup(t, (r) => r.writeHead(404).end("{}")); await assert.rejects(s.ask(), (e) => e.code === "service_model");
});
test("the start waits for the server and knows it again", async (t) => {
  const s = await setup(t, said("Red")), x = await near.launch(null, null, null, 0, s.to);
  assert.equal(await x.up(), true); x.close(); assert(near.fits({ engine: "nearby", nearby: "small-vision" }, "small-vision")); assert.equal((await near.check(s.to)).sees, true);
});
