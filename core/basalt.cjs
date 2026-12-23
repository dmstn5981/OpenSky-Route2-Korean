"use strict";
// The optional second engine: Basalt 0.11 with the 3.0-bit Muse Glimmer 1.5.
// Nothing here runs unless the start asks for it. The usual engine, its files
// and its checks stay as they are.
//
// Basalt has its own chat door on 18082. This file answers on 18081 in the form
// that the adapter already knows, with the usual engine's prompt text word for
// word, so that the adapter does not have to know which engine is behind it.
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const { createHash } = require("node:crypto");
const { need, MODEL } = require("./decision.cjs");
const base = require("./local.cjs").folder("basalt", ["engines", "basalt"]);
const folder = path.join(base, "basalt", "basalt-v0.11.0-windows-x64");
const exe = path.join(folder, "bin", "basalt-lowmem.exe");
const python = path.join(folder, ".venv", "Scripts", "python.exe");
const pack = path.join(
  base,
  "stq",
  "Muse-Glimmer-1.5-30B-STQ-3.00bpw-Attn3.50.basalt",
);
const DOOR = 18081,
  PORT = 18082,
  CONTEXT = 8192,
  ALIAS = "glimmer";
const args = [
  "serve",
  pack,
  "--python",
  python,
  "--alias",
  ALIAS,
  "--gpu",
  "0",
  "--kv",
  "int8",
  "--max-context",
  String(CONTEXT),
  "--max-running",
  "1",
  "--spec",
  "16",
  "--vision",
  "dynamic",
  // The rules in front of every question are kept, not read again.
  "--prompt-cache-root",
  "256",
  "--vram-reserve-mib",
  "256",
  "--host",
  "127.0.0.1",
  "--port",
  String(PORT),
];
// Which word tables stay in ordinary memory: 1 the input table, 2 the draft
// model's, 3 both. This is what makes room for the large speech model.
const TABLES = "3";
const digests = {
  exe: "b8200be0ca26f918298d59d921a9591dcf9eded7f10f94a88dbac75127675077",
  server: "969ea9fa6871e3a0403490f3a3ec1d686ebe46ed72dbab787af04dddfcc9f263",
  packSize: 14878690804,
};
const digest = (file) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");
function verify() {
  need(
    digest(exe) === digests.exe &&
      digest(path.join(folder, "serve", "models", "museglimmer.py")) ===
        digests.server,
    "binary",
  );
  need(fs.existsSync(python), "binary");
  need(fs.statSync(pack).size === digests.packSize, "weights");
  return true;
}
const plain = (s) => String(s).replaceAll("<|", "< |");
const strength = { xhigh: 512, high: 256, medium: 32, low: 8 };
const picture = (url) => {
  need(/^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(url), "image");
  return url;
};
// The usual engine's own prompt text (format_chat_messages in openai_server.cpp of
// BlackwellXceed-Dense, Apache License 2.0, see THIRD_PARTY_NOTICES.md), in JavaScript.
function promptOf(b) {
  const effort =
      b.chat_template_kwargs?.reasoning_effort ?? b.reasoning_effort ?? "none",
    think =
      !["none", "off"].includes(effort) &&
      b.chat_template_kwargs?.enable_thinking !== false,
    images = [];
  let messages = b.messages,
    out =
      "<|start|>system<|message|>You are an open source large language model trained by Meta Superintelligence Labs\n\nKnowledge cutoff: 2026-02-28.";
  const flat = (c) =>
    typeof c === "string"
      ? plain(c)
      : c
          .map((p) =>
            p.type === "text"
              ? plain(p.text)
              : (images.push(picture(p.image_url.url)), "<|patch|>"),
          )
          .join("");
  if (messages[0]?.role === "system") {
    out += "\n\n" + flat(messages[0].content);
    messages = messages.slice(1);
  }
  out +=
    `\n\nReasoning strength: ${strength[effort] || 8}.` +
    (b.opensky_decision
      ? '\n\nUse only the following recipients:\n- "self": private planning. Check the screen and the remaining goal silently.\n- "user": one JSON decision for the controller. No introduction or commentary.\n\n# Valid recipients: "self", "user".<|eot|>'
      : '\n\nUse the appropriate recipient for each message:\n\n- "self": private reasoning and tool planning.\n- "commentary": user-visible intermediate updates while the assistant will continue working, including messages sent to the user before or between tool calls.\n- "user": messages that end the assistant turn, such as a completed response or clarification question that waits for the user\'s reply; do not use for pre-tool updates or partial responses.\n\n# Valid recipients: "self", "commentary", "user".<|eot|>');
  for (const m of messages)
    out +=
      (m.role === "assistant"
        ? "<|start|>assistant to=user<|message|>"
        : `<|start|>${m.role}<|message|>`) +
      flat(m.content) +
      "<|eot|>";
  // Basalt opens the answer itself.
  return {
    text: "<|begin_of_text|>" + out + "<|start|>assistant",
    images,
    think,
  };
}
const requestOf = (b, q = promptOf(b)) => ({
  model: ALIAS,
  messages: [
    {
      role: "user",
      content: [
        ...q.images.map((url) => ({ type: "image_url", image_url: { url } })),
        { type: "text", text: "." },
      ],
    },
  ],
  chat_template_kwargs: { raw_prompt: q.text },
  max_tokens: Math.max(1, b.max_tokens || 512),
  temperature: b.temperature ?? 0,
  stream: true,
  stream_options: { include_usage: true },
});
// Reads the engine's event stream, whatever way the pieces arrive.
async function* events(body) {
  const dec = new TextDecoder();
  let buf = "";
  for await (const piece of body) {
    buf += dec.decode(piece, { stream: true });
    for (let i; (i = buf.indexOf("\n")) >= 0;) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
      const event = JSON.parse(line.slice(6));
      need(!event.error, "upstream");
      yield event;
    }
  }
}
async function answer(b, res, signal, origin) {
  const up = await fetch(origin + "/v1/chat/completions", {
    method: "POST",
    redirect: "error",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestOf(b)),
  });
  if (!up.ok) {
    await up.body?.cancel();
    return json(res, 400, { error: { message: "engine" } });
  }
  const id = "chatcmpl-basalt",
    all = { content: "", reasoning_content: "" };
  let finish = "length",
    timings = {};
  const chunk = (delta, end = null, more = {}) =>
    "data: " +
    JSON.stringify({
      id,
      object: "chat.completion.chunk",
      model: MODEL,
      choices: [{ index: 0, delta, finish_reason: end }],
      ...more,
    }) +
    "\n\n";
  if (b.stream)
    res
      .writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" })
      .write(chunk({ role: "assistant", content: "" }));
  for await (const e of events(up.body)) {
    const choice = e.choices?.[0];
    for (const k of ["reasoning_content", "content"]) {
      const text = choice?.delta?.[k];
      if (!text) continue;
      all[k] += text;
      if (b.stream) res.write(chunk({ [k]: text }));
    }
    if (choice?.finish_reason)
      finish = choice.finish_reason === "stop" ? "stop" : "length";
    if (e.timings) timings = { ...timings, ...e.timings };
    if (e.usage)
      timings = {
        ...timings,
        prompt_n: e.usage.prompt_tokens,
        predicted_n: e.usage.completion_tokens,
      };
  }
  if (b.stream)
    return res.end(chunk({}, finish, { timings }) + "data: [DONE]\n\n");
  json(res, 200, {
    id,
    object: "chat.completion",
    model: MODEL,
    choices: [
      {
        index: 0,
        finish_reason: finish,
        message: { role: "assistant", content: all.content },
      },
    ],
    timings,
  });
}
const json = (res, status, value) =>
  res
    .writeHead(status, { "Content-Type": "application/json" })
    .end(JSON.stringify(value));
// `ready` tells whether the engine behind the door has answered once.
function door(ready, origin = "http://127.0.0.1:" + PORT) {
  let busy = Promise.resolve();
  const server = http.createServer((req, res) => {
    const h = req.headers;
    if (
      req.socket.remoteAddress !== "127.0.0.1" ||
      h.host !== "127.0.0.1:" + server.address().port ||
      h.origin ||
      h["sec-fetch-site"]
    )
      return json(res, 403, { error: "host" });
    if (req.method === "GET" && req.url === "/health")
      return json(res, ready() ? 200 : 503, {
        status: ready() ? "ok" : "loading",
        engine: "basalt",
        model: MODEL,
        dflash: true,
        vision: true,
        vision_mode: "dynamic",
        max_context: CONTEXT,
        spec_window: 16,
      });
    if (req.method === "GET" && req.url === "/v1/models")
      return json(res, 200, {
        object: "list",
        data: [{ id: MODEL, object: "model" }],
      });
    if (req.method !== "POST" || req.url !== "/v1/chat/completions")
      return json(res, 404, { error: "unsupported" });
    const parts = [],
      stop = new AbortController();
    let size = 0;
    req.on("data", (d) => {
      size += d.length;
      if (size > 9000000) req.destroy();
      else parts.push(d);
    });
    // A caller who has gone away does not keep the graphics card busy.
    res.on("close", () => {
      if (!res.writableFinished) stop.abort();
    });
    req.on("end", () => {
      // One at a time, like the usual engine.
      busy = busy
        .then(() =>
          stop.signal.aborted
            ? null
            : answer(
                JSON.parse(Buffer.concat(parts).toString("utf8")),
                res,
                stop.signal,
                origin,
              ),
        )
        .catch(() => {
          if (res.headersSent) res.destroy();
          else json(res, 400, { error: { message: "engine" } });
        });
    });
  });
  server.on("clientError", (_, s) => s.destroy());
  return server;
}
// The first answer loads what is still missing, so it belongs to the start.
async function warm(origin = "http://127.0.0.1:" + PORT) {
  const r = await fetch(origin + "/v1/chat/completions", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(60000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: ALIAS,
      messages: [{ role: "user", content: "1+1" }],
      max_tokens: 4,
      temperature: 0,
    }),
  });
  await r.body?.cancel();
  return r.ok;
}
// `spawnLocal` and `env` come from the runtime: no shell, a cleaned environment.
async function launch(spawnLocal, env) {
  let ready = false,
    checking = null;
  const entrance = door(() => ready);
  await new Promise((ok, no) => {
    entrance.once("error", no);
    entrance.listen({ host: "127.0.0.1", port: DOOR, exclusive: true }, ok);
  });
  const child = spawnLocal(exe, args, folder, {
    ...env,
    PATH: path.join(folder, "bin") + ";" + env.PATH,
    PYTHONUTF8: "1",
    BASALT_GLIMMER_HOST_TABLES: TABLES,
  });
  child.once("exit", () => {
    ready = false;
  });
  return {
    child,
    // Polled by the start until it is true.
    async up() {
      if (ready) return true;
      const r = await fetch("http://127.0.0.1:" + PORT + "/health", {
        signal: AbortSignal.timeout(1500),
        redirect: "error",
      });
      if (!r.ok) return false;
      checking ??= warm().finally(() => (checking = null));
      ready = await checking;
      return ready;
    },
    close() {
      ready = false;
      entrance.close();
      entrance.closeAllConnections();
    },
  };
}
const fits = (health) =>
  health.engine === "basalt" &&
  health.max_context === CONTEXT &&
  health.spec_window === 16;
module.exports = {
  exe,
  args,
  folder,
  PORT,
  verify,
  promptOf,
  requestOf,
  door,
  launch,
  fits,
};
