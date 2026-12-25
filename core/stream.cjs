"use strict";
// The local engine can notice a dropped streamed response while decoding.
// The desktop receives one complete response. No partial message can act.
const { need, Fault, MODEL } = require("./decision.cjs");
async function readCompletion(response, signal, mark = () => {}, watch = null) {
  let haveDelta = false,
    haveOutput = false;
  signal.throwIfAborted();
  // The door in front of the engine says which of the two it was.
  need(response.status !== 507, "memory");
  need(response.status !== 503, "gone");
  if (response.status === 413) {
    const said = await response.json().catch(() => null);
    throw Object.assign(new Fault("long"), { over: Number(said?.error?.over) || 800 });
  }
  // A service or another local server says why it cannot answer (core/remote.cjs).
  if (response.status === 400) {
    const told = await response.json().catch(() => null);
    need(!/^service_[a-z]+$/u.test(told?.error), told?.error);
  }
  need(
    response.ok &&
      response.body &&
      /^text\/event-stream(?:\s*;|$)/i.test(
        response.headers.get("content-type") || "",
      ),
    "upstream",
  );
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "",
    content = "",
    bytes = 0,
    finish = null,
    ended = false,
    id,
    timings,
    started = false;
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  function accept(raw) {
    if (!raw.trim()) return;
    need(!ended && /^data: [^\r\n]+$/u.test(raw), "response");
    const data = raw.slice(6);
    if (data === "[DONE]") {
      need(finish, "truncated");
      ended = true;
      return;
    }
    need(!finish, "response");
    const j = JSON.parse(data);
    need(
      j?.object === "chat.completion.chunk" &&
        typeof j.id === "string" &&
        j.id.length > 0 &&
        j.model === MODEL &&
        !j.error &&
        Array.isArray(j.choices) &&
        j.choices.length === 1,
      "response",
    );
    if (!id) id = j.id;
    const c = j.choices[0],
      d = c.delta;
    need(
      id === j.id &&
        c.index === 0 &&
        !c.error &&
        !c.refusal &&
        d &&
        typeof d === "object" &&
        !Array.isArray(d) &&
        Object.keys(d).every((k) =>
          ["role", "content", "reasoning_content"].includes(k),
        ),
      "response",
    );
    if (!started) {
      need(d.role === "assistant", "response");
      started = true;
    } else need(d.role === undefined, "response");
    if (d.reasoning_content !== undefined)
      need(typeof d.reasoning_content === "string", "response");
    if (!haveDelta && (d.content || d.reasoning_content)) {
      haveDelta = true;
      mark("firstDelta");
    }
    if (!haveOutput && d.content) {
      haveOutput = true;
      mark("firstOutput");
    }
    if (d.content !== undefined) {
      need(
        typeof d.content === "string" &&
          content.length + d.content.length <= 16000,
        "response",
      );
      content += d.content;
      // The first words of an answer can already settle the next step.
      if (d.content && watch) watch(content);
    }
    if (c.finish_reason != null) {
      need(
        ["stop", "length"].includes(c.finish_reason) &&
          Object.keys(d).length === 0,
        "response",
      );
      finish = c.finish_reason;
      if (j.timings && typeof j.timings === "object") timings = j.timings;
    }
  }
  try {
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      need(bytes <= 3000000, "response");
      buffer += decoder.decode(value, { stream: true });
      let i;
      while ((i = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, i).replace(/\r$/, "");
        buffer = buffer.slice(i + 1);
        accept(line);
      }
      need(buffer.length < 64000, "response");
    }
    buffer += decoder.decode();
    if (buffer.trim()) accept(buffer.trimEnd());
    signal.throwIfAborted();
    need(ended && finish, "truncated");
    return {
      choices: [
        { finish_reason: finish, message: { role: "assistant", content } },
      ],
      timings,
    };
  } finally {
    signal.removeEventListener("abort", cancel);
    if (!ended || !finish) cancel();
    reader.releaseLock();
  }
}
module.exports = { readCompletion };
