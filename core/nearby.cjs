"use strict";
// Another model on this very computer: any server with an OpenAI-style chat API that listens on 127.0.0.1, such as
// llama.cpp (llama-server), Ollama or LM Studio. Meant for graphics cards that are too small for the usual model.
// Which server and which model stands in local.json ("server" and "serverModel"). The person starts that server.
//
// Like core/remote.cjs this file answers on 18081 in the form that the adapter already knows. It asks no other computer.
const http = require("node:http"),
  path = require("node:path");
const { need, MODEL, Fault } = require("./decision.cjs"),
  own = require("./own.cjs"),
  { requestOf, bare, formed, sample } = require("./remote.cjs");
const DOOR = 18081,
  CONTEXT = 8192;
const file = path.join(__dirname, "..", "local.json");
function address(text) {
  try {
    const u = new URL(text);
    if (u.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(u.hostname) || u.username || u.password || u.search || u.hash) return "";
    if (["18081", "18087", "18088"].includes(u.port)) return "";
    return (u.origin + u.pathname).replace(/\/+$/u, "");
  } catch {
    return "";
  }
}
function chosen(o = own.read(file)) {
  const host = address(o.server);
  need(host && typeof o.serverModel === "string" && /^[\w./:@ +-]{1,200}$/u.test(o.serverModel), "no_server");
  return { host, model: o.serverModel };
}
// Thinking is switched off in the two ways that such servers know. A small model is slow enough without it.
function asked(b, model) {
  const { messages, temperature } = requestOf(b, model);
  return { model, messages, temperature, stream: true, max_tokens: Math.max(1, b.max_tokens || 512), reasoning_effort: "none", chat_template_kwargs: { enable_thinking: false } };
}
const tooLong = (text) => /context|too (?:long|many tokens)|exceed/iu.test(text);
async function* events(body) {
  const dec = new TextDecoder();
  let buf = "";
  for await (const piece of body) {
    buf += dec.decode(piece, { stream: true });
    need(buf.length < 1000000, "service_offline");
    for (let i; (i = buf.indexOf("\n")) >= 0; ) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      yield JSON.parse(data);
    }
  }
}
// Asks the server. `tell` hears each piece of the answer, or "" for a piece of a thought.
async function ask(to, b, signal, tell = () => {}) {
  let up;
  try {
    up = await fetch(to.host + "/chat/completions", {
      method: "POST",
      redirect: "error",
      signal,
      headers: { "Content-Type": "application/json", Accept: "text/event-stream", Authorization: "Bearer local" },
      body: JSON.stringify(asked(b, to.model)),
    });
  } catch (e) {
    throw signal.aborted ? e : new Fault("service_offline");
  }
  if (!up.ok) {
    const text = (await up.text().catch(() => "")).slice(0, 2000);
    if ([400, 413, 500].includes(up.status) && tooLong(text)) throw Object.assign(new Fault("long"), { over: 1000 });
    throw new Fault(up.status === 404 ? "service_model" : up.status === 429 || up.status >= 500 ? "service_busy" : "service_refused");
  }
  let content = "",
    finish = "";
  try {
    for await (const e of events(up.body)) {
      need(!e.error, "service_offline");
      const c = e.choices?.[0];
      if (!c) continue;
      if (typeof c.delta?.content === "string" && c.delta.content) {
        content += c.delta.content;
        tell(c.delta.content);
      } else if (c.delta?.reasoning_content || c.delta?.reasoning) tell("");
      need(content.length <= 16000, "service_refused");
      if (c.finish_reason) finish = c.finish_reason;
    }
    need(finish, "service_offline");
  } catch (e) {
    throw e instanceof Fault || signal.aborted ? e : new Fault("service_offline");
  }
  return { content, finish: finish === "stop" ? "stop" : "length" };
}
const json = (res, status, value) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
const chunk = (delta, end = null) =>
  "data: " + JSON.stringify({ id: "chatcmpl-nearby", object: "chat.completion.chunk", model: MODEL, choices: [{ index: 0, delta, finish_reason: end }] }) + "\n\n";
function door(to, put = ask) {
  let busy = Promise.resolve();
  async function answer(b, res, signal) {
    need(b?.stream === true, "service_refused");
    const begin = () => {
      if (!res.headersSent) res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" }).write(chunk({ role: "assistant", content: "" }));
    };
    // The form of a decision is put right first. Everything else goes on as it comes.
    const whole = !!(b.opensky_decision || b.opensky_thought);
    const a = await put(to, b, signal, (piece) => {
      begin();
      res.write(chunk(whole || !piece ? { reasoning_content: "." } : { content: piece }));
    });
    begin();
    const text = whole ? formed(a.content).text : "";
    if (text) res.write(chunk({ content: text }));
    res.end(chunk({}, a.finish) + "data: [DONE]\n\n");
  }
  const server = http.createServer((req, res) => {
    const h = req.headers;
    if (req.socket.remoteAddress !== "127.0.0.1" || h.host !== "127.0.0.1:" + server.address().port || h.origin || h["sec-fetch-site"]) return json(res, 403, { error: "host" });
    if (req.method === "GET" && req.url === "/health")
      return json(res, 200, { status: "ok", engine: "nearby", nearby: to.model, model: MODEL, dflash: true, vision: true, vision_mode: "service", max_context: CONTEXT });
    if (req.method === "GET" && req.url === "/v1/models") return json(res, 200, { object: "list", data: [{ id: MODEL, object: "model" }] });
    if (req.method !== "POST" || req.url !== "/v1/chat/completions") return json(res, 404, { error: "unsupported" });
    const parts = [],
      stop = new AbortController();
    let size = 0;
    req.on("data", (d) => {
      size += d.length;
      if (size > 9000000) req.destroy();
      else parts.push(d);
    });
    res.on("close", () => {
      if (!res.writableFinished) stop.abort();
    });
    req.on("end", () => {
      busy = busy
        .then(() => (stop.signal.aborted ? null : answer(JSON.parse(Buffer.concat(parts).toString("utf8")), res, stop.signal)))
        .catch((e) => {
          if (res.headersSent) res.destroy();
          else if (e?.code === "long") json(res, 413, { error: { over: e.over } });
          else json(res, 400, { error: /^service_/u.test(e?.code) ? e.code : "service_refused" });
        });
    });
  });
  server.on("clientError", (_, s) => s.destroy());
  return server;
}
function verify() {
  chosen();
  return true;
}
async function launch(_spawn, _env, _note, port = DOOR, to = chosen()) {
  const entrance = door(to);
  await new Promise((ok, no) => {
    entrance.once("error", no);
    entrance.listen({ host: "127.0.0.1", port, exclusive: true }, ok);
  });
  // The runtime watches the engine's process. Here that is this very process.
  const child = { pid: process.pid, exitCode: null, signalCode: null, kill: () => (child.exitCode = 0) };
  return {
    child,
    // The start waits for the person's server, but does not start it.
    up: async () => {
      try {
        return (await fetch(to.host + "/models", { signal: AbortSignal.timeout(1500), redirect: "error" })).ok;
      } catch {
        return false;
      }
    },
    close() {
      entrance.close();
      entrance.closeAllConnections();
    },
  };
}
const fits = (health, model = chosen().model) => health.engine === "nearby" && health.nearby === model;
// One small question with a picture: node core/nearby.cjs --check
async function check(to) {
  const t = Date.now();
  try {
    const a = await ask(to || chosen(), { reasoning_effort: "none", max_tokens: 64, messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: sample(224) } }, { type: "text", text: "Which colour is the left half of this picture? One English word." }] }] }, AbortSignal.timeout(120000));
    return { ok: true, sees: /\bred\b/iu.test(bare(a.content)), ms: Date.now() - t };
  } catch (e) {
    return { ok: false, code: e?.code || "service_offline", ms: Date.now() - t };
  }
}
module.exports = { address, chosen, asked, ask, door, verify, launch, fits, check };
if (require.main === module && process.argv[2] === "--check")
  check().then((r) => {
    console.log(JSON.stringify(r));
    process.exitCode = r.ok && r.sees ? 0 : 1;
  });
