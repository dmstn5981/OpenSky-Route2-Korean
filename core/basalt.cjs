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
const { need, MODEL, Fault } = require("./decision.cjs");
const base = require("./own.cjs").folder("basalt", ["engines", "basalt"]);
// This version's own copy of the engine. The released one, which the older
// versions use, stays as it is. Only its Python is shared.
const folder = path.join(__dirname, "..", "engine");
const exe = path.join(folder, "bin", "basalt-lowmem.exe");
const python = path.join(base, "basalt", "basalt-v0.11.0-windows-x64", ".venv", "Scripts", "python.exe");
// The draft model's matrices in 2.5 to 3.5 bits. They only guess the next words
// and the large model checks each guess, so the answers do not depend on them.
const draft = path.join(folder, "draft", "drafter-stq-e40.bin");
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
  // The rules differ in one word between a quick and a longer thought. The last questions stay in ordinary memory (about 200
  // MB each, two for every step), so that going from one strength to the other does not cost a new reading of all rules.
  "--conversation-cache-mib",
  "2600",
  "--conversation-cache-slots",
  "12",
  "--conversation-cache-min-free-mib",
  "4000",
  "--vram-reserve-mib",
  "256",
  // Ordinary memory. Everything the engine needs is in place after the start,
  // and a question takes about 0.1 GB more. Its own limit (2 GB free) made it
  // refuse every question while another program was using the memory.
  "--ram-reserve-mib",
  "256",
  // Pictures go from the server to the engine and stay there, without a file.
  "--media-cache",
  "--host",
  "127.0.0.1",
  "--port",
  String(PORT),
];
// Which word tables stay in ordinary memory: 1 the input table, 2 the draft
// model's, 3 both. This is what makes room for the large speech model.
const TABLES = "3";
const digests = {
  exe: "124891683c83f82e989c091e1b1a4d79d59250514d90f03623b735d07e4101a0",
  server: "969ea9fa6871e3a0403490f3a3ec1d686ebe46ed72dbab787af04dddfcc9f263",
  packSize: 14878690804,
  draftSize: 774950912,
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
  need(
    fs.statSync(pack).size === digests.packSize &&
      fs.statSync(draft).size === digests.draftSize,
    "weights",
  );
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
  // Basalt opens the answer itself. Only where no private thought is wanted it is
  // opened here, so that the first word is one of the answer.
  return {
    text:
      "<|begin_of_text|>" + out + "<|start|>assistant" +
      (b.opensky_decision && b.chat_template_kwargs?.enable_thinking === false
        ? " to=user<|message|>" + (typeof b.opensky_opening === "string" ? plain(b.opensky_opening) : "")
        : ""),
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
      if (event.error) throw new Fault(whyOf(event.error.message));
      yield event;
    }
  }
}
// The engine never shortens a question. It says how much room is left behind it, and how many tokens it has.
const ENOUGH = 450;
function overBy(text) {
  const m = /prompt \((\d+) tokens\)[^]*?exceeds the context \((\d+)\)/u.exec(text || "");
  if (!m) return null;
  const room = Number(/at most (\d+) here/u.exec(text)?.[1] || 0);
  return { room, over: Math.max(1, Number(m[1]) + 700 - Number(m[2])) };
}
// What stood in the way, without the engine's own words: "memory" when the
// computer has too little left, "gone" when the engine is not there right now.
const whyOf = (text) =>
  /\bRAM (?:low|critical)|commit charge|out of (?:device )?memory|no device memory/i.test(text || "")
    ? "memory"
    : /died|restart|not running|stopped answering|loading/i.test(text || "")
      ? "gone"
      : "upstream";
// Both pass by themselves, so the same question is asked again for a while.
// Only as long as nothing of an answer has reached the caller.
const AGAIN = { memory: 20000, gone: 45000 };
async function answer(b, res, signal, origin, note = () => {}, pause = 1000) {
  const since = Date.now(),
    body = JSON.stringify(requestOf(b));
  for (;;) {
    try {
      return await once(b, res, signal, origin, body);
    } catch (e) {
      if (signal.aborted) throw e;
      const why = e instanceof Fault ? e.code : e instanceof SyntaxError ? "upstream" : "gone";
      note(why);
      if (res.headersSent || !(Date.now() - since < AGAIN[why])) throw e instanceof Fault ? e : new Fault(why);
      await new Promise((ok) => setTimeout(ok, pause));
      signal.throwIfAborted();
    }
  }
}
async function once(b, res, signal, origin, body) {
  const up = await fetch(origin + "/v1/chat/completions", {
    method: "POST",
    redirect: "error",
    signal,
    headers: { "Content-Type": "application/json" },
    body,
  });
  if (!up.ok) {
    const text = await up.text().catch(() => ""),
      long = overBy(text);
    if (long) {
      // A little less room to think and write is still enough for an answer.
      if (long.room >= ENOUGH) return once({ ...b, max_tokens: long.room }, res, signal, origin, JSON.stringify(requestOf({ ...b, max_tokens: long.room })));
      throw Object.assign(new Fault("long"), { over: long.over });
    }
    throw new Fault(up.status === 503 ? "gone" : whyOf(text.slice(0, 2000)));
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
  // Opened with the first word, so that a question can still be asked again.
  const begin = () => {
    if (b.stream && !res.headersSent)
      res
        .writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" })
        .write(chunk({ role: "assistant", content: "" }));
  };
  for await (const e of events(up.body)) {
    const choice = e.choices?.[0];
    for (const k of ["reasoning_content", "content"]) {
      const text = choice?.delta?.[k];
      if (!text) continue;
      all[k] += text;
      begin();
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
  begin();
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
function door(ready, origin = "http://127.0.0.1:" + PORT, { note, pause } = {}) {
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
                note,
                pause,
              ),
        )
        .catch((e) => {
          if (res.headersSent) return res.destroy();
          const why = e instanceof Fault ? e.code : "";
          json(res, { memory: 507, gone: 503, long: 413 }[why] || 400, {
            error: { message: "engine", ...(why === "long" ? { over: e.over } : {}) },
          });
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
async function launch(spawnLocal, env, note) {
  let ready = false,
    checking = null;
  const entrance = door(() => ready, undefined, { note });
  await new Promise((ok, no) => {
    entrance.once("error", no);
    entrance.listen({ host: "127.0.0.1", port: DOOR, exclusive: true }, ok);
  });
  const child = spawnLocal(exe, args, folder, {
    ...env,
    PATH: path.join(folder, "bin") + ";" + env.PATH,
    PYTHONUTF8: "1",
    BASALT_GLIMMER_HOST_TABLES: TABLES,
    BASALT_GLIMMER_DRAFT_STQ: draft,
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
