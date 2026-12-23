"use strict";
const { need, Fault } = require("./decision.cjs");
const { tonesOnly } = require("./tones.cjs");
const { setTimeout: delay } = require("node:timers/promises");
const prompt =
  "한국어 대화, 컴퓨터 화면 탐색. Windows, Chrome, GitHub, Reddit, YouTube, Claude, ChatGPT, Google, OpenSky. 검색해 봐. 선택해 줘. 누르지 마. 중지. 듣기 중지.";
// Names the person uses are written the way they are known, so the recognition
// does not turn them into the nearest ordinary words.
const withNames = (names = []) => {
  let list = "";
  for (const n of names) {
    if (list.length + n.length > 130) break;
    list += (list ? ", " : "") + n;
  }
  return list ? prompt + " " + list + "." : prompt;
};
function options(mode, names) {
  const gpu = mode.endsWith("-gpu");
  return {
    model: "whisper-1",
    language: "ko",
    translate: "false",
    response_format: "json",
    temperature: "0",
    beam_size: gpu ? "3" : "1",
    temperature_inc: "0",
    // Without timestamps the large model now and then breaks a Korean letter.
    no_timestamps: mode === "small-gpu" ? "true" : "false",
    prompt: withNames(names),
  };
}
function safeTranscript(text, names) {
  const clean = text.trim().replace(/[.!?。]+$/u, "");
  if (
    !clean ||
    (withNames(names).includes(clean) && clean.length > 22) ||
    /^[\p{P}\p{Z}]+$/u.test(clean)
  )
    return "";
  const compact = clean.replace(/[\s\p{P}]/gu, "");
  if (/(.{2,48})\1{3}/u.test(compact)) return "";
  return text.trim();
}
function wave(wav) {
  need(
    wav.length >= 46 &&
      wav.length <= 2000000 &&
      wav.toString("ascii", 0, 4) === "RIFF" &&
      wav.toString("ascii", 8, 16) === "WAVEfmt " &&
      wav.readUInt32LE(4) === wav.length - 8,
    "wav",
  );
  need(
    wav.readUInt32LE(16) === 16 &&
      wav.readUInt16LE(20) === 1 &&
      wav.readUInt16LE(22) === 1 &&
      wav.readUInt32LE(24) === 16000 &&
      wav.readUInt32LE(28) === 32000 &&
      wav.readUInt16LE(32) === 2 &&
      wav.readUInt16LE(34) === 16,
    "format",
  );
  need(
    wav.toString("ascii", 36, 40) === "data" &&
      wav.readUInt32LE(40) === wav.length - 44 &&
      wav.length % 2 === 0,
    "wav",
  );
  return Math.ceil((wav.length - 44) / 640);
}
// Fast Korean has about nine syllables a second. A tick is 20 ms.
const unspeakable = (text, ticks) =>
  text.replace(/\s/gu, "").length > 24 + (ticks / 50) * 14;
function speech({
  port = 18088,
  mode = "turbo",
  meter = () => {},
  names = () => [],
} = {}) {
  need(port === 18088 || port === 18086, "port");
  // The service can change to the smaller model while it is running.
  const now = typeof mode === "function" ? mode : () => mode;
  const base = "http://127.0.0.1:" + port;
  let busy = false;
  async function ready(signal) {
    const r = await fetch(base + "/health", { redirect: "error", signal });
    need(r.ok && (await r.json()).status === "ok", "speech");
    return { status: "ok" };
  }
  async function transcribe(payload, ct, signal) {
    const t = Date.now(),
      mode = now();
    const record = { event: "speech", at: t, mode };
    let owns = false;
    try {
      need(
        typeof ct === "string" &&
          /^multipart\/form-data;\s*boundary=[a-z0-9._-]{1,140}$/i.test(ct),
        "form",
      );
      const fd = await new Response(payload, {
        headers: { "Content-Type": ct },
      }).formData();
      const f = fd.get("file");
      need(
        f?.size > 44 &&
          f.size <= 2000000 &&
          fd.getAll("file").length === 1 &&
          fd.get("language") === "ko",
        "audio",
      );
      const buf = Buffer.from(await f.arrayBuffer()),
        ticks = wave(buf);
      record.audioMs = ticks * 20;
      signal.throwIfAborted();
      if (tonesOnly(buf.subarray(44))) {
        record.chars = 0;
        record.pureSignal = true;
        return { text: "" };
      }
      // The official app cancels a provisional recognition as soon as that audio is obsolete.
      // Do not put cancelled fragments, or even a single queued wait, behind a full CPU inference.
      const debounce = ticks < 150 && !mode.endsWith("-gpu") ? 125 : 0;
      if (debounce) await delay(debounce, null, { signal });
      while (busy && Date.now() - t < 9000) await delay(18, null, { signal });
      signal.throwIfAborted();
      need(!busy, "audio_busy");
      busy = owns = true;
      const known = names();
      const send = (whole) => {
        const which = (record.mode = now()),
          form = new FormData();
        for (const [k, v] of Object.entries(options(which, known))) form.set(k, v);
        if (!whole && !which.endsWith("-gpu") && ticks < 1000)
          form.set("audio_ctx", String(Math.max(290, ticks + 50)));
        form.set("file", new Blob([buf], { type: "audio/wav" }), "speech.wav");
        return fetch(base + "/v1/audio/transcriptions", {
          method: "POST",
          body: form,
          redirect: "error",
          signal,
        });
      };
      // The large model can be exchanged for the small one at any moment. What
      // was said then goes to the successor. Nobody has to say it again.
      const r = await send().catch(async (e) => {
        const until = Date.now() + 9000;
        while (!signal.aborted && Date.now() < until) {
          if (await ready(signal).then(() => true, () => false)) return send();
          await delay(200, null, { signal });
        }
        throw e;
      });
      const read = async (reply) => {
        need(reply.ok, "speech");
        const { text } = await reply.json();
        need(typeof text === "string" && text.length < 4000, "speech");
        return text;
      };
      let text = await read(r);
      // Nobody says so much in so short a time. The model made it up, as it
      // can with noise or a half sentence, so it listens once more.
      if (unspeakable(text, ticks)) {
        record.again = true;
        text = await read(await send(true));
        if (unspeakable(text, ticks)) text = "";
      }
      record.chars = text.trim().length;
      return { text: safeTranscript(text, known) };
    } catch (e) {
      record.fault = signal.aborted
        ? "cancelled"
        : e instanceof Fault
          ? e.code
          : "unavailable";
      throw e;
    } finally {
      if (owns) busy = false;
      meter({ ...record, ms: Date.now() - t });
    }
  }
  return { ready, transcribe };
}
module.exports = { unspeakable, speech, wave, safeTranscript, options };
