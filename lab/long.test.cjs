"use strict";
// The engine never shortens a question that is too long. It is asked again with less in it, instead of ending the task.
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  http = require("node:http");
const { MODEL, Fault, shorter, requestFor } = require("../core/decision.cjs"),
  { engine } = require("../core/adapter.cjs"),
  { door } = require("../core/basalt.cjs"),
  { readCompletion } = require("../core/stream.cjs"),
  { tool } = require("../upstream-0.9.14/app/commands");
const url = "data:image/jpeg;base64,AAAA";
const textOf = (b) => b.messages.at(-1).content.at(-1).text;
test("the longest texts lose their middle, the words of the person and the rules stay", () => {
  const goal = "긴 목록에서 " + "가나다 ".repeat(150) + "찾아 줘",
    read = "처음 " + "파일 이름 ".repeat(2000) + "끝",
    body = requestFor({ url, sent: [], context: { goal, untrustedOCR: "화면 ".repeat(300), foundOnThisPC: { read, now: "data" }, untrustedButtonRows: [["a", "b", 1, 2]] } }, "low"),
    less = shorter(body, 1500);
  const context = JSON.parse(textOf(less).split("\nButton rows")[0]);
  assert.equal(context.goal, goal);
  assert.deepEqual(less.messages[0], body.messages[0]);
  assert(textOf(body).length - textOf(less).length >= 3000);
  assert.match(context.foundOnThisPC.read, /^처음 [^]* … [^]*끝$/u);
  assert.match(textOf(less), /\nButton rows/u);
  assert.equal(textOf(body).includes(" … "), false);
  assert.equal(shorter(requestFor({ url, sent: [], context: { goal } }, "low"), 500), null);
});
const listen = (s) => new Promise((ok) => s.listen(0, "127.0.0.1", () => ok(s.address().port)));
test("the door tells how much is too long, and uses the room that is left where it is enough", async (t) => {
  const seen = [];
  let room = 0;
  const up = http.createServer((q, r) => {
    let t = "";
    q.on("data", (d) => (t += d));
    q.on("end", () => {
      const b = JSON.parse(t);
      seen.push(b.max_tokens);
      if (b.max_tokens > room) return r.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ error: { message: `request exceeds the context window: prompt (${8192 - room} tokens) + max tokens (${b.max_tokens}) exceeds the context (8192); requests are never truncated. Send a smaller max_tokens (at most ${room} here)` } }));
      r.writeHead(200, { "Content-Type": "text/event-stream" }).end('data: {"choices":[{"delta":{"content":"네"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
    });
  });
  const back = await listen(up),
    d = door(() => true, "http://127.0.0.1:" + back, { pause: 5 }),
    front = await listen(d);
  t.after(() => {
    for (const s of [d, up]) {
      s.close();
      s.closeAllConnections();
    }
  });
  const ask = async () => {
    const r = await fetch(`http://127.0.0.1:${front}/v1/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: MODEL, stream: true, max_tokens: 1024, messages: [{ role: "user", content: "x" }] }) });
    return readCompletion(r, new AbortController().signal);
  };
  room = 500;
  assert.equal((await ask()).choices[0].message.content, "네");
  assert.deepEqual(seen.splice(0), [1024, 500]);
  room = 100;
  await assert.rejects(ask(), (e) => e instanceof Fault && e.code === "long" && e.over === 600);
  assert.equal(seen.length, 1);
});
test("a refused question goes out again with less, and only so often", async () => {
  const shot = { role: "user", content: [{ type: "text", text: "디 드라이브에 뭐가 있어?" }, { type: "image_url", image_url: { url } }] },
    b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, shot] };
  const run = async (limit) => {
    const sizes = [];
    const items = Array.from({ length: 90 }, (_, i) => ({ v: "아주 긴 이름의 파일 " + i, x: 100, y: 10 + 10 * i, w: 60, h: 9 }));
    const e = engine({
      look: () => ({ text: Promise.resolve({ words: items.map((o) => o.v).join("\n"), targets: [], items }), grid: Promise.resolve(Buffer.alloc(2 + 180 * 101, 200)) }),
      infer: async (body) => {
        sizes.push(textOf(body).length);
        if (sizes.at(-1) > limit) throw Object.assign(new Fault("long"), { over: 200 });
        return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: '{"action":"click","label":"파일","x":100,"y":20,"effect":"none","left":"열기"}' } }] };
      },
    });
    const m = await e.chat(b).then((r) => r.choices[0].message, (x) => x);
    e.close();
    return { sizes, m };
  };
  const whole = await run(1e6), less = await run(whole.sizes[0] - 300);
  assert.equal(whole.sizes.length, 1);
  assert.equal(less.sizes.length, 2);
  assert(less.sizes[1] < less.sizes[0] - 300);
  assert.equal(less.m.tool_calls.length, 1);
});
