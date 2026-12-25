"use strict";
// The optional third engine: a chat service on the internet that the person
// chooses in Set-RemoteKey.ps1. It can cost money, and pictures of the screen go
// to it. Nothing here runs unless the start asks for it, and nothing is sent
// before the person has put in the address, the model, its prices and their key.
//
// Like core/basalt.cjs this file answers on 18081 in the form that the adapter
// already knows. So the app, its settings, the checks, the ways out of a dead
// end and the memory do not have to know which model is behind it.
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path"),
  zlib = require("node:zlib");
const { execFile } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const { need, MODEL, Fault } = require("./decision.cjs");
const home = path.resolve(__dirname, "..");
const DOOR = 18081,
  CONTEXT = 8192;
const files = {
  key: path.join(home, "secret", "remote.key"),
  settings: path.join(home, "secret", "remote.json"),
  use: path.join(home, "results", "remote-use.json"),
};
// The one address and the one model that the person chose. The key belongs to the
// address it was put in for and goes nowhere else, and no other model can answer
// unnoticed. The prices are what the daily limit is counted with.
function chosen(file = files.settings) {
  let o = null;
  try {
    o = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {}
  const host = address(o?.host),
    usd = o?.usdPerMillion,
    fine = (n) => Number.isFinite(n) && n >= 0 && n <= 1000;
  need(
    host &&
      address(o.keyFor) === host &&
      typeof o.model === "string" &&
      /^[\w./:@-]{1,200}$/u.test(o.model) &&
      fine(usd?.input) && fine(usd.cached) && fine(usd.output) &&
      usd.input > 0 && usd.output > 0,
    "no_key",
  );
  return {
    host,
    model: o.model,
    price: { input: usd.input / 1e6, cached: usd.cached / 1e6, output: usd.output / 1e6 },
  };
}
// Only an encrypted address without a name, a password or a question in it.
function address(text) {
  try {
    const u = new URL(text);
    if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) return "";
    return (u.origin + u.pathname).replace(/\/+$/u, "");
  } catch {
    return "";
  }
}
const DAILY = 1;
// Thoughts while nobody needs the assistant cost money too. They get this part
// of the day's limit at most, a few at once after a task and then one now and then.
const IDLE = { share: 0.3, burst: 8, every: 120000, full: 600000 };
// How the four strengths of the usual model are asked for here, and how many
// tokens a thought may take. Thoughts count as output. These words and
// max_thinking_tokens fit the one service this was used with. Another one may
// know other words and refuse the question.
const strength = {
  none: ["none", 0],
  low: ["low", 1024],
  medium: ["high", 2560],
  high: ["high", 4096],
  // An idle thought, whatever strength it asks for.
  idle: ["low", 1024],
};
// The faults that the adapter can tell the person about (core/asks.cjs).
const FAULTS = new Set([
  "service_key",
  "service_balance",
  "service_busy",
  "service_offline",
  "service_limit",
  "service_model",
  "service_refused",
]);
const faultOf = (status) =>
  [401, 403].includes(status)
    ? "service_key"
    : status === 402
      ? "service_balance"
      : status === 429 || status >= 500
        ? "service_busy"
        : "service_refused";
const picture = (url) => {
  need(
    typeof url === "string" &&
      /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+=*$/u.test(url),
    "image",
  );
  return url;
};
const JSON_ONLY =
  "\nReply with exactly ONE JSON object, for the NEXT step only. Its first character is { and its last is }. No list of steps, no second object, no code fence, no words around it, no line breaks inside the strings.";
// Only documented fields go out. Everything private to this computer stays.
function requestOf(b, model) {
  const asked = b.chat_template_kwargs?.reasoning_effort ?? b.reasoning_effort ?? "none",
    effort = b.chat_template_kwargs?.enable_thinking === false ? "none" : asked;
  need(Object.hasOwn(strength, effort), "effort");
  need(Array.isArray(b.messages) && b.messages.length > 0, "messages");
  const [level, think] = strength[b.opensky_thought ? "idle" : effort];
  const messages = b.messages.map((m) => {
    need(["system", "user", "assistant"].includes(m?.role), "role");
    return {
      role: m.role,
      content:
        typeof m.content === "string"
          ? m.content
          : m.content.map((p) =>
              p?.type === "text"
                ? { type: "text", text: String(p.text) }
                : { type: "image_url", image_url: { url: picture(p?.image_url?.url) } },
            ),
    };
  });
  if (b.opensky_decision && messages[0].role === "system" && typeof messages[0].content === "string")
    messages[0].content += JSON_ONLY;
  return {
    model,
    messages,
    stream: true,
    temperature: b.temperature ?? 0,
    reasoning_effort: level,
    ...(think ? { max_thinking_tokens: think } : {}),
    max_completion_tokens: think + Math.min(1600, Math.max(b.max_tokens || 0, 512)),
  };
}
// A fence around the whole answer is form, not content.
const bare = (text) => /^\s*```[a-z]*\s*\n([\s\S]*?)\n?\s*```\s*$/iu.exec(text)?.[1] ?? text;
// The model writes the right object, but at times with words around it, a second
// step behind it or a raw line break inside a string. Only that wrapping is
// taken off. The object itself is not changed, and every check still follows.
const parses = (s) => {
  try {
    const o = JSON.parse(s);
    return o !== null && typeof o === "object" && !Array.isArray(o);
  } catch {
    return false;
  }
};
function formed(text) {
  const whole = text.trim(),
    s = bare(text).trim();
  if (!s) return { text, form: "empty" };
  if (parses(s)) return { text: s, form: s === whole ? "clean" : "fence" };
  const found = [];
  let outside = "",
    piece = "",
    depth = 0,
    quoted = false,
    escaped = false,
    broken = false;
  for (const c of s) {
    if (!depth) {
      if (c === "{") (depth = 1), (piece = c);
      else outside += c;
      continue;
    }
    if (quoted) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') quoted = false;
      const line = { "\n": "\\n", "\r": "\\r", "\t": "\\t" }[c];
      if (line) broken = true;
      piece += line ?? c;
      continue;
    }
    piece += c;
    if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && !--depth) found.push(piece);
  }
  if (depth || !found.length) return { text, form: found.length || depth ? "cut" : "words" };
  if (!found.every(parses)) return { text, form: "broken" };
  if (found.length === 1) return { text: found[0], form: outside.trim() ? "around" : broken ? "breaks" : "clean" };
  // Several steps in a row: only the first was decided on what is on the screen.
  if (/^(?:[\s,;[\]`]|json)*$/iu.test(outside)) return { text: found[0], form: "several" };
  return { text, form: "unclear" };
}
// A full name, or the same name without the maker in front.
const same = (name, model) => name === model || name === model.split("/").at(-1);

// The key stands encrypted for this Windows user in one file. It is read into
// this process only, never into an argument, a variable of the system or a log.
function readKey(file = files.key) {
  need(fs.existsSync(file), "no_key");
  const { env } = require("./runtime.cjs");
  const clean = env();
  const shell = path.join(clean.SystemRoot || clean.SYSTEMROOT || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const script = [
    "$ErrorActionPreference='Stop'",
    "$s=(Get-Content -LiteralPath $env:OPENSKY_KEY_FILE -Raw).Trim()|ConvertTo-SecureString",
    "[Console]::Out.Write([Net.NetworkCredential]::new('',$s).Password)",
  ].join(";");
  return new Promise((ok, no) =>
    execFile(
      shell,
      ["-NoLogo", "-NonInteractive", "-NoProfile", "-Command", script],
      { env: { ...clean, OPENSKY_KEY_FILE: file }, windowsHide: true, timeout: 15000, encoding: "utf8" },
      // The error of a failed call can hold output, so it is not passed on.
      (e, out) => (!e && usable(out) ? ok(out) : no(new Fault("no_key"))),
    ),
  );
}
const usable = (key) => typeof key === "string" && /^[\x21-\x7e]{16,512}$/u.test(key);

// What was used today, in numbers only. The limit holds over restarts.
function ledger({ file = files.use, settings = files.settings, price = null, now = () => new Date() } = {}) {
  price ??= chosen(settings).price;
  const day = () => {
    const d = now();
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  };
  const blank = () => ({ day: day(), requests: 0, input: 0, cached: 0, output: 0, usd: 0, idleUsd: 0, models: {}, forms: {} });
  let state = blank();
  try {
    const old = JSON.parse(fs.readFileSync(file, "utf8"));
    if (old.day === state.day && Number.isFinite(old.usd) && old.usd >= 0) state = { ...state, ...old };
  } catch {}
  const limit = () => {
    try {
      const n = JSON.parse(fs.readFileSync(settings, "utf8")).dailyUsd;
      if (Number.isFinite(n) && n >= 0.01 && n <= 50) return n;
    } catch {}
    return DAILY;
  };
  const write = () => {
    state.limitUsd = limit();
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(state, null, 2) + "\n");
    } catch {}
  };
  const today = () => {
    if (state.day !== day()) state = blank();
    return state;
  };
  const cost = ({ input, cached, output }) =>
    (input - cached) * price.input + cached * price.cached + output * price.output;
  return {
    get state() {
      return today();
    },
    // Counted at its dearest before it is sent.
    allows: (guess) => today().usd + cost(guess) <= limit(),
    idles: () => today().idleUsd < limit() * IDLE.share && today().usd < limit() * 0.9,
    add(use, name, { idle = false, form = "" } = {}) {
      const s = today();
      s.requests++;
      for (const k of ["input", "cached", "output"]) s[k] += use[k];
      s.usd = Math.round((s.usd + cost(use)) * 1e8) / 1e8;
      if (idle) s.idleUsd = Math.round((s.idleUsd + cost(use)) * 1e8) / 1e8;
      if (name) s.models[name] = (s.models[name] || 0) + 1;
      // Only the kind of a reply's form, never the reply.
      if (form) s.forms[form] = (s.forms[form] || 0) + 1;
      write();
    },
    trouble(code, status = 0, text = "") {
      today().last = { at: now().toISOString(), code, status, text };
      write();
    },
  };
}
const guessOf = (r) => ({
  input: Math.ceil(
    r.messages
      .flatMap((m) => (typeof m.content === "string" ? [{ text: m.content }] : m.content))
      .reduce((n, p) => n + (p.text ? p.text.length / 2 : 1600), 0),
  ),
  cached: 0,
  output: r.max_completion_tokens,
});
// Reads the service's event stream, whatever way the pieces arrive.
async function* events(body) {
  const dec = new TextDecoder();
  let buf = "";
  for await (const piece of body) {
    buf += dec.decode(piece, { stream: true });
    need(buf.length < 1000000, "service_offline");
    for (let i; (i = buf.indexOf("\n")) >= 0;) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      yield JSON.parse(data);
    }
  }
}
const GAP = 250,
  HOLD = 20000,
  PAUSES = [1000, 3000];
// Asks the service. `tell` hears each piece of a thought as it comes.
function client({ key = readKey, to = chosen(), book = ledger({ price: to.price }), pauses = PAUSES, gap = GAP, hold = HOLD } = {}) {
  const { host, model } = to;
  let secret = null,
    last = 0,
    held = null;
  async function send(body, signal) {
    for (let i = 0; ; i++) {
      await delay(Math.max(0, last + gap - Date.now()), null, { signal });
      last = Date.now();
      let up,
        code = "service_offline";
      try {
        up = await fetch(host + "/chat/completions", {
          method: "POST",
          // The key goes to this address and never along to another one.
          redirect: "error",
          signal,
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            Authorization: "Bearer " + secret,
          },
          body,
        });
      } catch (e) {
        if (signal.aborted) throw e;
      }
      if (up?.ok) return up;
      let text = "";
      if (up) {
        code = faultOf(up.status);
        // Kept short and without the key or a picture, to find a wrong field.
        text = (await up.text().catch(() => ""))
          .split(secret).join("[key]")
          .replace(/data:image[^"\s]*/gu, "[picture]")
          .slice(0, 300);
      }
      book.trouble(code, up?.status, text);
      const wait = Math.min(10000, Number(up?.headers.get("retry-after")) * 1000 || pauses[i]);
      if (!["service_busy", "service_offline"].includes(code) || i >= pauses.length) throw new Fault(code);
      await delay(wait, null, { signal });
    }
  }
  // Trouble that the next question would only meet again.
  const fail = (code) => {
    held = { code, until: Date.now() + hold };
    if (code === "service_key") secret = null;
    return new Fault(code);
  };
  // How long to leave the service alone before the next idle thought.
  let left = IDLE.burst,
    since = Date.now();
  ask.rest = (now = Date.now()) => {
    if ((held && now < held.until) || !book.idles()) return IDLE.full;
    const more = Math.floor((now - since) / IDLE.every);
    if (more > 0) (left = Math.min(IDLE.burst, left + more)), (since += more * IDLE.every);
    if (left <= 0) return since + IDLE.every - now;
    left--;
    return 0;
  };
  return ask;
  async function ask(b, signal, tell = () => {}) {
    if (held && Date.now() < held.until) throw new Fault(held.code);
    held = null;
    const request = requestOf(b, model),
      guess = guessOf(request);
    if (!book.allows(guess)) {
      book.trouble("service_limit");
      throw new Fault("service_limit");
    }
    try {
      secret ??= await key();
    } catch {
      throw fail("service_key");
    }
    const t = Date.now();
    let up;
    try {
      up = await send(JSON.stringify(request), signal);
    } catch (e) {
      if (e instanceof Fault && ["service_key", "service_balance"].includes(e.code)) throw fail(e.code);
      throw e;
    }
    let content = "",
      finish = "",
      name = "",
      pieces = 0,
      first = 0,
      reply = null,
      usage = null;
    try {
      for await (const e of events(up.body)) {
        need(!e.error, "service_offline");
        if (e.model) {
          name = String(e.model).slice(0, 100);
          need(same(name, model), "service_model");
        }
        if (e.usage) usage = e.usage;
        const c = e.choices?.[0];
        if (!c) continue;
        const thought = c.delta?.reasoning_content ?? c.delta?.reasoning,
          text = c.delta?.content;
        if (text || thought) {
          pieces++;
          first ||= Date.now() - t;
          tell();
        }
        if (typeof text === "string") content += text;
        need(content.length <= 16000, "service_refused");
        if (c.finish_reason) finish = c.finish_reason;
      }
      // A stream that just ends is not an answer.
      need(finish, "service_offline");
      reply = b.opensky_decision || b.opensky_thought ? formed(content) : { text: bare(content), form: "" };
    } catch (e) {
      if (e instanceof Fault) book.trouble(e.code, 200, e.code === "service_model" ? name : "");
      if (e instanceof Fault && e.code === "service_model") throw fail(e.code);
      throw e instanceof Fault || signal.aborted ? e : new Fault("service_offline");
    } finally {
      void up.body.cancel().catch(() => {});
      const n = (x, or) => (Number.isFinite(x) && x >= 0 ? x : or);
      const input = n(usage?.prompt_tokens, guess.input);
      usage = {
        input,
        cached: Math.min(input, n(usage?.prompt_tokens_details?.cached_tokens, 0)),
        output: n(usage?.completion_tokens, pieces),
      };
      book.add(usage, name || "unnamed", { idle: !!b.opensky_thought, form: reply?.form });
    }
    return {
      content: reply.text,
      finish: finish === "stop" ? "stop" : "length",
      name,
      timings: {
        prompt_n: usage.input,
        cache_n: usage.cached,
        prompt_ms: first,
        predicted_n: usage.output,
        predicted_ms: Date.now() - t - first,
      },
    };
  }
}
const json = (res, status, value) =>
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
const ID = "chatcmpl-remote";
const chunk = (delta, end = null, more = {}) =>
  "data: " +
  JSON.stringify({
    id: ID,
    object: "chat.completion.chunk",
    model: MODEL,
    choices: [{ index: 0, delta, finish_reason: end }],
    ...more,
  }) +
  "\n\n";
function door(ask, model) {
  let busy = Promise.resolve();
  async function answer(b, res, signal) {
    need(b?.stream === true, "service_refused");
    const begin = () => {
      if (!res.headersSent)
        res
          .writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" })
          .write(chunk({ role: "assistant", content: "" }));
    };
    // The usual engine reads its rules ahead of time with a question for one
    // word. Here that would only cost money, so it never leaves this computer.
    if (b.max_tokens === 1) {
      begin();
      return res.end(chunk({}, "length") + "data: [DONE]\n\n");
    }
    const a = await ask(b, signal, () => {
      begin();
      res.write(chunk({ reasoning_content: "." }));
    });
    begin();
    if (a.content) res.write(chunk({ content: a.content }));
    res.end(chunk({}, a.finish, { timings: a.timings }) + "data: [DONE]\n\n");
  }
  const server = http.createServer((req, res) => {
    const h = req.headers;
    if (
      req.socket.remoteAddress !== "127.0.0.1" ||
      h.host !== "127.0.0.1:" + server.address().port ||
      h.origin ||
      h["sec-fetch-site"]
    )
      return json(res, 403, { error: "host" });
    // `dflash` is what the start asks every engine for. It has no meaning here.
    if (req.method === "GET" && req.url === "/health")
      return json(res, 200, {
        status: "ok",
        engine: "remote",
        remote: model,
        model: MODEL,
        dflash: true,
        vision: true,
        vision_mode: "service",
        max_context: CONTEXT,
      });
    if (req.method === "GET" && req.url === "/v1/models")
      return json(res, 200, { object: "list", data: [{ id: MODEL, object: "model" }] });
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
    // Nobody pays for an answer that is not waited for any more.
    res.on("close", () => {
      if (!res.writableFinished) stop.abort();
    });
    req.on("end", () => {
      busy = busy
        .then(() =>
          stop.signal.aborted ? null : answer(JSON.parse(Buffer.concat(parts).toString("utf8")), res, stop.signal),
        )
        .catch((e) => {
          if (res.headersSent) res.destroy();
          else json(res, 400, { error: FAULTS.has(e?.code) ? e.code : "service_refused" });
        });
    });
  });
  server.on("clientError", (_, s) => s.destroy());
  return server;
}
// Before a start: a key has to be there. Whether it is right shows with the
// first question. The start itself asks the service nothing.
function verify() {
  chosen();
  need(fs.existsSync(files.key), "no_key");
  return true;
}
async function launch(_spawn, _env, _note, port = DOOR, to = chosen(), ask = client({ to })) {
  const { rest } = ask;
  const entrance = door(ask, to.model);
  await new Promise((ok, no) => {
    entrance.once("error", no);
    entrance.listen({ host: "127.0.0.1", port, exclusive: true }, ok);
  });
  // The runtime watches the engine's process. Here that is this very process.
  const child = {
    pid: process.pid,
    exitCode: null,
    signalCode: null,
    kill() {
      child.exitCode = 0;
    },
  };
  return {
    child,
    rest,
    up: async () => true,
    close() {
      entrance.close();
      entrance.closeAllConnections();
    },
  };
}
const fits = (health, model = chosen().model) => health.engine === "remote" && health.remote === model;
// A small picture, red on the left and blue on the right.
function sample(size = 64) {
  const crc = (b) => {
    const out = Buffer.alloc(4);
    out.writeUInt32BE(zlib.crc32(b));
    return out;
  };
  const part = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]),
      len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, body, crc(body)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([
    Buffer.from([0]),
    ...Array.from({ length: size }, (_, x) => Buffer.from(x < size / 2 ? [220, 20, 20] : [20, 40, 220])),
  ]);
  return (
    "data:image/png;base64," +
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      part("IHDR", head),
      part("IDAT", zlib.deflateSync(Buffer.concat(Array(size).fill(row)))),
      part("IEND", Buffer.alloc(0)),
    ]).toString("base64")
  );
}
// One small question with a picture. Only the person starts it, from the window
// where they put in the key.
async function check(ask) {
  const t = Date.now();
  try {
    ask ??= client({ pauses: [] });
    const a = await ask(
      {
        reasoning_effort: "none",
        max_tokens: 16,
        messages: [
          {
            role: "user",
            content: [
              { type: "image_url", image_url: { url: sample() } },
              { type: "text", text: "Which colour is the left half of this picture? One English word." },
            ],
          },
        ],
      },
      AbortSignal.timeout(45000),
    );
    return { ok: true, model: a.name || "", sees: /\bred\b/iu.test(a.content), ms: Date.now() - t };
  } catch (e) {
    return { ok: false, code: e?.code === "no_key" ? "service_key" : FAULTS.has(e?.code) ? e.code : "service_offline", ms: Date.now() - t };
  }
}
module.exports = {
  files, address, chosen, FAULTS, requestOf, bare, formed, usable, IDLE, readKey, ledger, client, door, verify, launch, fits, sample, check,
};
if (require.main === module && process.argv[2] === "--check")
  check().then((r) => {
    process.stdout.write(JSON.stringify(r));
    process.exitCode = r.ok ? 0 : 1;
  });
