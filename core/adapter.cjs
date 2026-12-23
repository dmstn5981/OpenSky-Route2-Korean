"use strict";
// Only the transport is adapted. This module has no operating system input interface.
const http = require("node:http");
const { setTimeout: pause } = require("node:timers/promises");
const { addObservation, recall, conflicts, unclear, readOnly } = require("./observations.cjs");
const { history, difference, passive, unproven, arrivedBy } = require("./progress.cjs");
const { explain, reasonFor, message, passing, plainly, service } = require("./asks.cjs");
const { canAct, untried, emptySearch, tally, tooEarly, stands, arrived, placesLooked, enough, fromNotes, admitsMiss, asksPerson, LAST_INPUT } = require("./finish.cjs");
const { mind } = require("./mind.cjs");
const { teaches } = require("./goon.cjs");
const { misheard } = require("./names.cjs");
const windows = require("./windows.cjs");
const wider = require("./wider.cjs");
const helpers = require("./helpers.cjs");
const { randomUUID } = require("node:crypto");
const {
  MODEL,
  Fault,
  need,
  parse,
  unpack,
  fromHistory,
  requestFor,
  ahead,
  opening,
  pace,
  deliver,
  answer,
} = require("./decision.cjs");
const ORIGIN = "http://127.0.0.1:18081";
const safeError = (e) =>
  e instanceof Fault
    ? e.code
    : e?.name === "TimeoutError"
      ? "timeout"
      : e?.name === "AbortError"
        ? "cancelled"
        : "offline";
async function local(url, signal, init = {}) {
  const response = await fetch(url, { ...init, redirect: "error", signal });
  need(response.ok, "upstream");
  const result = await response.json();
  need(result && typeof result === "object", "response");
  return result;
}
async function healthy(signal = AbortSignal.timeout(2500)) {
  const health = await local(ORIGIN + "/health", signal);
  need(
    health.model === MODEL &&
      health.vision === true &&
      health.dflash === true &&
      health.status === "ok",
    "model",
  );
  const models = await local(ORIGIN + "/v1/models", signal);
  need(
    models.data?.some((m) => m.id === MODEL),
    "model",
  );
  return health;
}
const { readCompletion } = require("./stream.cjs");
async function generate(body, signal, mark) {
  const response = await fetch(ORIGIN + "/v1/chat/completions", {
    method: "POST",
    redirect: "error",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, stream: true }),
  });
  // A paid service says why it cannot answer (core/remote.cjs).
  if (!response.ok) {
    const told = await response.json().catch(() => null);
    need(typeof told?.error !== "string" || !Object.hasOwn(service, told.error), told?.error);
  }
  return readCompletion(response, signal, mark);
}
function infoOnly(body) {
  // Desk chat follow-ups and the built-in two-color connection check are always display-only.
  need(
    !body.tools &&
      body.model === MODEL &&
      Array.isArray(body.messages) &&
      body.messages.length > 0 &&
      body.messages.length <= 16,
    "messages",
  );
  const messages = body.messages.map((m) => {
    need(["user", "assistant", "system"].includes(m?.role), "role");
    if (typeof m.content === "string") {
      need(m.content.length < 8192, "length");
      return { role: m.role, content: m.content };
    }
    need(
      m.role === "user" && Array.isArray(m.content) && m.content.length <= 3,
      "probe",
    );
    const content = m.content.map((p) => {
      if (p?.type === "text") {
        need(typeof p.text === "string" && p.text.length < 3000, "text");
        return { type: "text", text: p.text };
      }
      const url = p?.image_url?.url;
      need(
        p?.type === "image_url" &&
          typeof url === "string" &&
          url.length < 100000 &&
          /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/u.test(url),
        "image",
      );
      return { type: "image_url", image_url: { url } };
    });
    return { role: "user", content };
  });
  return {
    model: MODEL,
    messages,
    max_tokens: 440,
    reasoning_effort: "none",
    stream: false,
    temperature: 0,
  };
}
function completion(message) {
  return {
    id: "chatcmpl-" + randomUUID(),
    model: MODEL,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    choices: [
      {
        index: 0,
        finish_reason: message.tool_calls ? "tool_calls" : "stop",
        message,
      },
    ],
  };
}
// The slowest page read in tests took 0.7 s. A picture that takes longer is
// used without its text now, and with it as soon as the text is there.
const READ_WAIT = 1200;
// The app gives up after 90 s and this connector after 65 s. A new look at the
// same picture is only started while a slow one can still finish in time.
const ASK_UNTIL = 40000;
// A task may take as long as it needs. Its record is kept while it is in use
// and for this long after its last step.
const KEEP = 600000;
// Later than this there is no time left for a last thought about the whole task.
const CLOSE_UNTIL = 46000;
// Fresh looks in a row without any input in between.
const LOOKS = 3;
const pushing = new Set(["gave_up", "asks_person", "only_read", "only_top", "from_notes", "not_it"]);
// A name the person meant, once it is found, holds for the whole task.
const HEARD = 40;
// Refused because the control did nothing or seemed done, which is what a press
// on a covering window looks like.
// A fact that is nowhere is an answer too, and not every menu has to be opened
// to be sure of it.
const NOT_GIVEN =
  'A fact was asked for and many places were read. If the places where it would most likely stand were among them and it was not there, then "answer" says as a fact that it is not given here and names the places. The remaining menus need not be opened one by one.';
const STILL_STUCK = new Set(["same_control", "same_spot", "pressed", "undo", "loop", "off_target", "same_field", "not_typed", "gave_up", "waiting"]);
const THINK =
  'Nothing was sent. Stop and think before the next step: what does the goal want in the end, what of it is done or read already (sent, note, this image), what is left, and why did the last ways not lead there? Name the most likely cause: another window or a pop-up lies on top, the spot was wrong, the page is still loading, it is the wrong page or place, or that control does nothing. If what was read is enough, answer now. Otherwise remove that cause first, or take a kind of way from "untried" that differs from everything in "refused". Sending the same once more is never the answer.';
const CLOSE =
  'No input is possible any more in this request, so send no action. Think the whole request over: what did the goal want in the end, which parts were done or read (sent, note, this image), what is missing and why? If everything the goal wants was done or read, reply {"action":"result","text":"the content itself"}. Otherwise reply {"action":"blocked","text":"..."}: first the useful facts you did find for the goal, then in plain words what is missing and what stood in the way. Never count clicks or steps.';
function engine({
  effort = "high",
  infer = generate,
  meter = () => {},
  inspect = null,
  readWords,
  look,
  early = null,
  remember = null,
  rest,
  computer = "",
  keeps = false,
} = {}) {
  // Some engines remember the rules of the last question and need no reminder
  // before the next one. Then nothing stands in the way of the next picture.
  let root = "";
  const rootOf = (b) => b.reasoning_effort + "\n" + (b.messages?.[0]?.content || "");
  const marked = (run) => (b, ...more) => {
    root = rootOf(b);
    return run(b, ...more);
  };
  const remembers = () => (typeof keeps === "function" ? keeps() : keeps);
  infer = marked(infer);
  if (early) early = marked(early);
  const memo = new Map();
  const meant = new Map();
  // Offered as long as no better reading of the same words turns up.
  function hint(p) {
    if (!p.chain) return;
    const found = misheard(
      p.context.goal,
      thoughts?.names() || [],
      (p.items || []).map((o) => o.v),
    );
    const all = [...(meant.get(p.chain) || [])];
    for (const f of found)
      if (!all.some((o) => o.heard === f.heard)) all.push(f);
    if (!all.length) return;
    meant.delete(p.chain);
    meant.set(p.chain, all.slice(0, 3));
    if (meant.size > HEARD) meant.delete(meant.keys().next().value);
    p.context.heard = all.slice(0, 3);
  }
  let running = null,
    pending = null;
  // Thinks over finished work while nobody speaks. Needs a place to keep it.
  const thoughts = remember
    ? mind({
        ...(typeof remember === "string" ? { file: remember } : remember),
        rest,
        infer,
        meter,
        busy: () => !!running,
        // The fixed instructions have to be read again after another text.
        after: () => {
          if (!running) warm({ canZoom: true, context: { thisComputer: computer }, sent: [] });
        },
      })
    : null;
  thoughts?.quiet();
  const lifetime = new AbortController();
  // Only the app cancels an active request. At most one successor can be
  // waiting for an in-flight transport to drain. No stale output escapes.
  async function enter(task, signal) {
    if (running) {
      pending?.reject(new Fault("superseded"));
      await new Promise((resolve, reject) => {
        const abort = () => {
          if (pending?.task === task) pending = null;
          fail(signal.reason);
        };
        const fail = (reason) => {
          signal.removeEventListener("abort", abort);
          reject(reason);
        };
        pending = {
          task,
          reject: fail,
          go() {
            signal.removeEventListener("abort", abort);
            resolve();
          },
        };
        signal.addEventListener("abort", abort, { once: true });
      });
    } else running = task;
  }
  function leave(task) {
    if (running !== task) return;
    const next = pending;
    pending = null;
    running = next?.task || null;
    next?.go();
  }
  const purge = () => {
    const now = Date.now();
    for (const [id, r] of memo) {
      if (r.expiry < now || memo.size > 60) memo.delete(id);
    }
  };
  const cleaner = setInterval(purge, 10000);
  cleaner.unref();
  let misled = "";
  const stops = windows.places();
  const save = (id, value) =>
    memo.set(id, { ...value, expiry: Date.now() + KEEP });
  // Sends nothing and asks the app for a new picture, so the task goes on.
  function lookAgain(p, code, tried) {
    const asked = { code, tried, refused: (p.context.refused || []).slice(-4) };
    // The same picture brings the same idea. If something lies on top, it is
    // cleared away here, and the model decides on what is there then.
    const out = STILL_STUCK.has(code) && windows.wayOut(p, tried);
    if (out)
      try {
        const clear = parse(JSON.stringify({ action: "window", ...out, effect: "none" }));
        clear.asked = asked;
        clear.reason = "Not your step. Another window was brought forward because your last choice could not work. If your control is not on it either, go back to the window before. " + explain(code).why;
        return { d: clear, msg: deliver(p, clear, save), cleared: true };
      } catch (e) {
        if (!(e instanceof Fault)) throw e;
      }
    const hold = parse('{"action":"wait","effect":"none"}');
    hold.asked = asked;
    hold.reason = "No input sent this round. " + explain(code).why;
    return { d: hold, msg: deliver(p, hold, save) };
  }
  const mayLook = (p) => {
    let n = 0;
    // Looks before the last look at the whole belong to a way that is closed.
    while (n < p.sent.length - wider.since(p) && p.sent.at(-1 - n)?.asked) n++;
    return (
      n < LOOKS &&
      p.sent.length < LAST_INPUT &&
      !p.readOnly &&
      canAct(p) &&
      p.actions.includes("wait")
    );
  };
  // After a longer answer the engine has to read its fixed instructions again.
  // That is done while the app still moves the mouse, not when it waits.
  let opened = null;
  function open(p, more) {
    if (!early) return;
    warm({
      canZoom: p.canZoom || !!p.detail,
      // The same beginning as the next request will have.
      context: more
        ? { thisComputer: p.context.thisComputer, memory: p.context.memory, goal: p.context.goal }
        : { thisComputer: computer },
      sent: more ? [...p.sent, {}] : [],
      plan: more ? p.plan : undefined,
    });
  }
  function warm(next) {
    if (!early) return;
    const body = opening(next, pace(next, effort));
    if (remembers() && rootOf(body) === root) return;
    const mine = early(
      body,
      AbortSignal.any([lifetime.signal, AbortSignal.timeout(4000)]),
    ).then(
      () => {},
      () => {},
    );
    opened = mine;
    void mine.then(() => {
      if (opened === mine) opened = null;
    });
  }
  async function chat(body, signal = AbortSignal.timeout(65000)) {
    signal = AbortSignal.any([signal, lifetime.signal]);
    let p, late, route;
    const t = Date.now(),
      record = { event: "model", effort, at: t };
    const task = Symbol();
    if (thoughts?.stop()) record.woke = true;
    try {
      purge();
      signal.throwIfAborted();
      await enter(task, signal);
      signal.throwIfAborted();
      record.queueMs = Date.now() - t;
      const instrumental = !!body?.tools;
      if (instrumental) {
        p = fromHistory(body, (id) => memo.get(id));
        if (thoughts && !p.sent.length && thoughts.forgets(p.context.goal)) {
          thoughts.forget();
          stops.forget();
          record.kind = "forget";
          return completion(answer("지금까지의 기억을 모두 지웠습니다."));
        }
        thoughts?.during(p);
        const spoken = p.context.goal;
        // "Go on with it" stands for an earlier request from here on.
        route = await thoughts?.goOn(
          p,
          AbortSignal.any([signal, AbortSignal.timeout(20000)]),
        );
        signal.throwIfAborted();
        if (route) record.goOn = route.none ? "none" : route.entry ? "request" : "work";
        const memory =
          misled !== p.chain &&
          thoughts?.recall(route?.goal || spoken, p.context.previous, route);
        // Nothing to go on with, or only something to keep in mind: a look and
        // an answer, no input.
        if (
          route?.none ||
          (route && readOnly(route.goal)) ||
          (thoughts && teaches(spoken))
        )
          p.readOnly = true;
        if (memory) p.context = { memory, ...p.context };
        if (computer) p.context = { thisComputer: computer, ...p.context };
        for (const id of p.ids) memo.get(id).expiry = Date.now() + KEEP;
        stops.see(p, !!route);
        windows.note(p);
        if (p.cover) record.covered = true;
        p.knownNames = thoughts?.names() || [];
        // Known before the picture is read ahead. Set later, the rules in front
        // of the picture would differ and the whole picture be read twice.
        if (p.sent.at(-1)?.audit) p.readOnly = true;
      }
      record.round = p ? p.sent.length + 1 : 0;
      if (p?.ids.length) {
        const parent = memo.get(p.ids.at(-1));
        need(parent && !parent.consumed, "history");
        parent.consumed = true;
      }
      const level = p ? pace(p, effort) : effort;
      // The model starts on the picture while its text is still being read.
      // Nothing of it is used but the engine's own memory of that picture.
      const reading =
        p && early
          ? Promise.resolve(opened)
              .then(() => early(ahead(p, level), signal))
              .then(
              ({ timings: q } = {}) => ({
                ms: Date.now() - t,
                tokens: q?.prompt_n,
                reused: q?.cache_n,
                readMs: Math.round(q?.prompt_ms) || undefined,
              }),
              () => false,
            )
          : null;
      if (p) {
        const started = Date.now();
        let words = "";
        if (look) {
          const seen = look(p.url, signal);
          const done = new AbortController();
          void seen.text.then((value) => (late = value));
          words = await Promise.race([
            seen.text,
            pause(READ_WAIT, "", { signal: done.signal }).catch(() => ""),
          ]);
          done.abort();
          // The picture itself is ready long before its text.
          p.grid = await Promise.race([seen.grid, null]);
          if (!words) record.slowRead = late === undefined;
        } else if (readWords) words = await readWords(p.url, signal);
        signal.throwIfAborted();
        record.readMs = Date.now() - started;
        record.hasOCR = Boolean(words);
        const top = helpers.front(p);
        if (top) p.top = { id: top.id, title: top.title };
        addObservation(p, words);
        thoughts?.saw(p.items);
        if (route?.none)
          p.context.mode =
            "The person wants to go on with earlier work, but no unfinished work is noted. Press nothing. Answer in at most two short sentences: first \"이어서 할 일이 기억에 없습니다.\", then what was done last if memory.recent shows it, or else what is open on this screen. No question.";
        else if (p.readOnly && teaches(p.context.goal))
          p.context.mode =
            "The person tells you something to keep in mind. It is being noted by itself. Press nothing. Say in one short sentence what was noted, with the steps in their order if there are any.";
        hint(p);
        const along = thoughts?.along(p, route, history(p));
        if (along) p.context.orderSoFar = along;
        p.behind = along ? [...along.done, ...(along.unsure || [])] : [];
        const empty = emptySearch(p);
        if (empty) p.context.nothingFound = empty;
        if (p.context.heard) record.heard = p.context.heard.length;
        const last = p.sent.at(-1);
        if (last && !passive(last)) record.outcome = history(p).at(-1)?.outcome;
        p.asked = last?.asked ? [last.asked] : [];
        // Any input that did something starts a new count.
        p.pushes = ["changed", "moved"].includes(record.outcome)
          ? 0
          : last?.pushes || 0;
        p.pushTotal = last?.pushTotal || 0;
        // A refusal for safety still counts on the next picture.
        for (let i = p.sent.length - 1; p.sent[i]?.asked; i--)
          if (explain(p.sent[i].asked.code)?.careful) p.noConsequences = true;
        if (last?.asked) {
          p.context.untried = untried(p);
          // What was refused stays refused as long as nothing moved.
          if (last.asked.refused?.length && difference(last, p) === "none")
            p.context.refused = [...last.asked.refused];
          p.context.now = THINK;
        }
        // What lay at the point of an input that did nothing.
        const acts = history(p);
        if (acts.at(-1)?.outcome === "none" && !p.cover) {
          const there = windows.atPoint(p, acts.at(-1));
          if (there) p.context.atThatPoint = there;
        }
        const looked = placesLooked(p);
        if (looked) p.context.alreadyLooked = looked;
        if (arrived(p))
          p.context.arrived =
            "Your press worked and this is the page it opened. If it is the one the goal means, reply now with result in one short sentence that names it. Do not read out what else is on it.";
        const before = !route && thoughts?.handed(p);
        if (before) p.context.justBefore = before;
        helpers.note(p);
        wider.note(p);
        // Nothing was pressed since the answer was held against the goal.
        p.checked = last?.checked;
        if (p.checked)
          p.context.answerBeingChecked = {
            text: p.checked,
            now: "Every step for this was already carried out. You only looked closer to check it. Give this answer now, unless this image clearly shows a part of the goal that no step in sent has done.",
          };
        if (p.sent.at(-1)?.audit) {
          p.readOnly = true;
          // The answer itself already passed. Written anew from this page alone
          // it would lose what was read on the pages before.
          p.draft = p.sent.at(-1).draft;
          p.context.mode =
            "Verify the exact Korean spelling on the visible page. Answer without input. If still ambiguous state the uncertainty." +
            (p.draft
              ? ' The answer so far is in draft. Compare only its names with the page. If they are right, reply only {"action":"result","text":"same"}. Otherwise send the draft again with the wrong word corrected and every other fact kept.'
              : "");
          if (p.draft) p.context.draft = p.draft;
        }
      }
      if (reading) {
        record.early = await reading;
        signal.throwIfAborted();
      } else if (opened) await opened;
      if (p && !p.checked && !p.draft && !helpers.awaiting(p) && wider.due(p)) await stepBack();
      const request = p ? requestFor(p, level) : infoOnly(body);
      record.effort = request.reasoning_effort;
      record.predictionAt = Date.now();
      const mark = (k) => {
        if (k === "firstDelta" || k === "firstOutput")
          record[k] = Date.now() - record.predictionAt;
      };
      // The look at the whole found everything done or known. Its answer goes to
      // the final check at once, which still finds a part that is missing.
      const known = p?.plan?.answer && wider.since(p) === p.sent.length ? p.plan.answer : "";
      if (known) record.known = true;
      let j = known
        ? { choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify({ action: "result", text: known }) } }] }
        : await infer(request, signal, mark);
      signal.throwIfAborted();
      // Only a positively reported length limit can trigger a new generation.
      // No fragment is parsed or sent back. This is still the original one-use
      // observation and must pass the normal focus, review and cancellation gates.
      const cut = j?.choices?.[0],
        msg0 = cut?.message;
      if (
        p &&
        effort !== "none" &&
        Date.now() - t < 18000 &&
        j?.choices?.length === 1 &&
        !j.error &&
        !cut.error &&
        cut.finish_reason === "length" &&
        msg0?.role === "assistant" &&
        !msg0.refusal &&
        !msg0.error &&
        !msg0.function_call &&
        !msg0.tool_calls &&
        typeof msg0.content === "string"
      ) {
        const clipped = {
          ...record,
          event: "discard",
          fault: "truncated",
          ms: Date.now() - t,
        };
        for (const k of [
          "cache_n",
          "prompt_n",
          "prompt_ms",
          "predicted_n",
          "predicted_ms",
          "predicted_per_second",
        ])
          if (Number.isFinite(j.timings?.[k])) clipped[k] = j.timings[k];
        meter(clipped);
        signal.throwIfAborted();
        record.generation = 2;
        record.effort = "medium";
        record.predictionAt = Date.now();
        const fresh = requestFor(p, record.effort);
        fresh.messages[0].content +=
          "\nUse a short decision. Reply now with visible evidence if complete. If uncertain stop with a brief reason.";
        fresh.max_tokens = 640;
        delete record.firstDelta;
        delete record.firstOutput;
        j = await infer(fresh, signal, mark);
        signal.throwIfAborted();
      }
      for (const k of [
        "cache_n",
        "prompt_n",
        "prompt_ms",
        "predicted_n",
        "predicted_ms",
        "predicted_per_second",
      ])
        if (Number.isFinite(j.timings?.[k])) record[k] = j.timings[k];
      let text = unpack(j);
      if (!p) {
        record.kind = "read";
        return completion(answer(text));
      }
      if (record.generation === 2) p.noConsequences = true;
      const { d, msg } = await settle();
      // The way so far does not lead there. Before the next step the model looks
      // at the whole request once. It can start nothing here. What it writes is
      // kept for this task and stands in every question from now on.
      async function stepBack() {
        const started = Date.now();
        let plan = null;
        try {
          const reply = await infer(
            wider.question(p, requestFor(p, level, { heat: 0.3, room: 900 }), [helpers.offer(p), placesLooked(p) ? NOT_GIVEN : ""].filter(Boolean).join(" ")),
            AbortSignal.any([signal, AbortSignal.timeout(16000)]),
            () => {},
          );
          signal.throwIfAborted();
          if (inspect) inspect("[whole] " + unpack(reply));
          plan = wider.read(p, unpack(reply), helpers.beyond(p));
        } catch (e) {
          if (signal.aborted) throw e;
        }
        p.plan = plan || wider.without(p);
        delete p.context.refused;
        helpers.note(p);
        wider.note(p);
        record.whole = plan ? "seen" : "unclear";
        record.wholeMs = Date.now() - started;
        return !!plan;
      }
      // Every proposal passes every check. A refused one is dropped whole. The
      // model is told why and decides again on the same picture, so one bad
      // proposal does not end the task. Nothing is repaired or sent anyway.
      async function settle() {
        const most = p.sent.at(-1)?.asked ? 1 : 2;
        for (let asks = 0; ; asks++) {
          let d;
          try {
            if (inspect && text) inspect(text);
            // Text that came late still counts for the check of consequences.
            if (late && !p.words) recall(p, late);
            const last = p.asked.at(-1),
              before =
                (last?.code === "check" && asks ? last.tried?.text : "") ||
                p.draft;
            try {
              d = parse(text);
            } catch (e) {
              // An unreadable reply to a check does not cost the answer.
              if (!before) throw e;
              d = { a: "result", text: before };
            }
            // The check found nothing missing, so the answer stays as it was.
            // The word can also come one question later.
            if (d.a === "result" && /^"?same"?[.]?$/iu.test(d.text)) {
              const kept =
                before ||
                p.asked.findLast((a) => a.code === "check")?.tried?.text ||
                p.checked;
              need(kept, "answer");
              d = { a: "result", text: kept };
            }
            // Asked what is missing, the model names the step that just led
            // here. So nothing is missing, and asking once more only costs time.
            if (last?.code === "check" && asks && arrivedBy(p, d))
              d = { a: "result", text: last.tried.text };
            if (
              d.a === "result" &&
              p.actions.includes("wait") &&
              // First whether the goal is reached, then how it is spelled.
              tooEarly(p, d) !== "check" &&
              // Words that were just compared with the picture are settled.
              conflicts(p, d.text).some((x) => !p.spelled?.includes(x.join("/")))
            ) {
              const draft = d.text;
              d = parse('{"action":"wait","effect":"none"}');
              d.audit = true;
              d.draft = draft;
              d.reason =
                "Possible near-match in the result. Check the exact spelling, then answer only.";
              record.audit = true;
            }
            // What is noted here is all that is left of this page later on, so a
            // doubtful short word is enlarged before the page is left.
            const jotted = !["result", "blocked"].includes(d.a) && d.summary?.note,
              faint = jotted && unclear(p, jotted);
            if (faint)
              try {
                const z = parse(JSON.stringify({
                  action: "zoom", x: faint.x, y: faint.y, effect: "none",
                  note: jotted.replace(faint.said, faint.said + "(?)"),
                  left: `The word "${faint.said}(?)" is in doubt, also read as "${faint.seen}". Read this line letter by letter and write the right word in note. Then go on with: ${d.summary.left || "the goal"}`.slice(0, 236),
                }));
                const msg = deliver(p, z, save);
                record.small = true;
                return { d: z, msg };
              } catch (x) {
                if (!(x instanceof Fault)) throw x;
              }
            return { d, msg: deliver(p, d, save) };
          } catch (e) {
            const code = e instanceof Fault && reasonFor(e.code);
            if (!code) throw e;
            signal.throwIfAborted();
            (record.refused ||= []).push(code);
            if (code === "invalid") (record.malformed ||= []).push(e.code);
            const reason = explain(code),
              tried =
                d?.summary ||
                e.tried ||
                (d?.text ? { action: d.a, text: d.text } : undefined);
            if (reason.careful) p.noConsequences = true;
            // The closer look itself needs no second question to the model.
            if (code === "look_closer")
              try {
                const { x, y } = tried,
                  z = parse(JSON.stringify({ action: "zoom", x, y, effect: "none" }));
                return { d: z, msg: deliver(p, z, save) };
              } catch (x) {
                if (!(x instanceof Fault)) throw x;
              }
            // Neither does the first step of the way that was just chosen.
            const first = code === "own_way" && helpers.firstStep(p, p.plan.next);
            if (first)
              try {
                const z = parse(JSON.stringify({ ...first, left: p.plan.next + (p.plan.finished ? ", so that in the end: " + p.plan.finished : "") }));
                return { d: z, msg: deliver(p, z, save) };
              } catch (x) {
                if (!(x instanceof Fault)) throw x;
              }
            // A short word that the text reader saw differently is enlarged before
            // the answer is held against the goal.
            const small = code === "check" && unclear(p, tried.text);
            if (small)
              try {
                const z = parse(JSON.stringify({ action: "zoom", x: small.x, y: small.y, effect: "none", left: `Only the word "${small.said}" is in doubt (also read as "${small.seen}"). Read it here letter by letter, then go on with: ${tried.text}`.slice(0, 236) }));
                const msg = deliver(p, z, save);
                record.small = true;
                return { d: z, msg };
              } catch (x) {
                if (!(x instanceof Fault)) throw x;
              }
            // The answer is read over once anyway. Doubtful spelling is looked at
            // in the same go, so no further picture is needed for it.
            const doubts = code === "check" ? conflicts(p, tried.text).slice(0, 4) : [];
            if (doubts.length) {
              p.spelled = doubts.map((x) => x.join("/"));
              p.context.spelling = {
                pairs: doubts,
                now: "Left the word in your answer, right what a rough text reader saw. Compare each with the picture letter by letter. If your answer is right, leave it. If a word is wrong, send the whole answer again with only that word corrected.",
              };
            } else delete p.context.spelling;
            // What was switched, as the text reader saw it before and after. An
            // answer such as "all off" is held against these words.
            if (code === "check" && p.turns?.length)
              p.context.switchedSoFar = {
                rows: p.turns,
                now: "Every switch pressed in this request, with the words read there before and after. Does each now stand as the goal wants it? If one went the wrong way, turn that one back now instead of answering. If all fit, they stay so while another page is open: that counts as visible proof, and going back to look again is not needed.",
              };
            else delete p.context.switchedSoFar;
            // It does not know or sees no way. That is the moment to look at the
            // whole, not to push for one more step of the same kind.
            if (["gave_up", "not_it", "asks_person"].includes(code) && p.sent.length && !p.plan && wider.may(p) && Date.now() - t < ASK_UNTIL / 2)
              await stepBack();
            // An answer from old notes: this task goes on without them.
            if (code === "from_notes") {
              misled = p.chain;
              delete p.context.memory;
            }
            if (wider.VAIN.has(code)) p.vain = (p.vain || 0) + 1;
            if (pushing.has(code)) {
              p.pushes++;
              p.pushTotal++;
            }
            const once = reason.last || code === "invalid";
            if (asks < (once ? 1 : most) && Date.now() - t < ASK_UNTIL) {
              p.asked.push({ code, tried });
              text = await second(reason, tried).catch((e) => {
                // An answer that is there is not lost because the check of it
                // failed. Without a check it goes out as it was.
                if (code !== "check" || signal.aborted) throw e;
                return JSON.stringify({ action: "result", text: tried.text });
              });
              continue;
            }
            const kept = stands(p, code);
            if (kept)
              try {
                const d = { a: "result", text: kept };
                const msg = deliver(p, d, save);
                record.stood = code;
                return { d, msg };
              } catch (x) {
                // Without evidence on the screen it does not stand after all.
                if (!(x instanceof Fault)) throw x;
              }
            // Out of ideas on this picture, so the next one is looked at with
            // the ways that are left. Only a task that cannot go on ends here.
            if (reason.last || !mayLook(p)) {
              const end = await conclude();
              if (!end) throw e;
              record.concluded = code;
              return end;
            }
            record.held = code;
            const again = lookAgain(p, code, tried);
            if (again.cleared) record.cleared = code;
            return again;
          }
        }
      }
      // Every way is closed, but what was seen on the way is still there. The
      // model thinks the whole request over once more and says what came out.
      // It can start nothing here, and a claim still needs its evidence.
      async function conclude() {
        if (Date.now() - t > CLOSE_UNTIL) return null;
        delete p.context.untried;
        p.context.now = CLOSE;
        try {
          const reply = await infer(requestFor(p, effort), signal, () => {});
          signal.throwIfAborted();
          if (reply?.choices?.[0]?.finish_reason === "length") return null;
          let d = parse(unpack(reply));
          if (d.steps || fromNotes(p, d.text)) return null;
          if (d.a === "result" && (unproven(p) || (admitsMiss(d.text) && !enough(p)) || asksPerson(d.text)))
            d = { a: "blocked", text: d.text };
          if (d.a === "result" && /^"?same"?[.]?$/iu.test(d.text)) return null;
          return {
            d,
            msg: answer(
              d.a === "result" ? d.text : plainly("끝내지 못했습니다. " + d.text),
            ),
          };
        } catch (e) {
          if (signal.aborted) throw e;
          return null;
        }
      }
      async function second(reason, tried) {
        // Added at the very end, so the picture need not be read again.
        const shown = {};
        for (const k of ["action", "row", "label", "text", "dy", "pointed"])
          if (tried?.[k] !== undefined) shown[k] = tried[k];
        (p.context.refused ||= []).push({ ...shown, why: reason.why });
        p.context.untried = untried(p);
        const there = !p.cover && !reason.brief && windows.atPoint(p, tried);
        if (there) p.context.atThatPoint = there;
        const known = tried?.action === "open" && windows.opened(p, tried.text);
        if (known) p.context.alreadyOpen = known;
        p.context.now =
          p.context.refused.length > 1 && !reason.brief
            ? THINK
            : "Nothing was sent. Decide again on this same image.";
        record.asks = (record.asks || 0) + 1;
        const started = Date.now();
        // A second look is worth the time, whatever the first one took.
        // Holding a finished answer against the goal is a short thought.
        // The surest idea was refused twice, and asking the same way brings it
        // again. From then on other ideas get a chance too.
        const stuck = !reason.brief && p.context.refused.length > 1;
        if (stuck) record.wider = true;
        const reply = await infer(
          // At the same strength the picture is not read again. More thought is
          // worth that only when the first two ideas were no good.
          requestFor(p, stuck ? effort : level, stuck ? { heat: 0.6 } : {}),
          signal,
          () => {},
        );
        signal.throwIfAborted();
        record.askMs = (record.askMs || 0) + Date.now() - started;
        // A reply cut off by the length limit counts as no valid reply.
        return reply?.choices?.[0]?.finish_reason === "length"
          ? ""
          : unpack(reply);
      }
      if (!d.steps) {
        for (const id of p.ids) memo.delete(id);
        thoughts?.ended(p, d.a === "result" ? "done" : "stuck", d.text);
      }
      if (d.steps && !d.asked) thoughts?.step(p, d.summary);
      open(p, !!d.steps);
      if (d.aimed) record.aimed = true;
      record.kind = d.a;
      return completion(msg);
    } catch (e) {
      record.fault = safeError(e);
      if (
        (signal.aborted && signal.reason?.name !== "TimeoutError") ||
        !body?.tools ||
        [
          "model",
          "bad_request",
          "image",
          "schema",
          "tool",
          "goal",
          "page",
          "messages",
          "busy",
        ].includes(record.fault)
      )
        throw e;
      // Trouble with one reply is no reason to drop the person's task.
      if (p && passing.has(record.fault) && mayLook(p)) {
        record.held = "no_reply";
        return completion(lookAgain(p, "no_reply").msg);
      }
      if (p) for (const id of p.ids) memo.delete(id);
      const told = message(record.fault, tally(p));
      if (p) thoughts?.ended(p, "stuck", told);
      return completion(answer(told));
    } finally {
      leave(task);
      thoughts?.quiet();
      meter({ ...record, ms: Date.now() - t });
    }
  }
  return {
    chat,
    // Somebody is speaking, so what comes next goes first.
    hear() {
      thoughts?.stop();
      thoughts?.quiet();
    },
    // What was heard is written down. A request follows at once or not at all.
    heard() {
      if (!running) thoughts?.quiet(true);
    },
    thoughts,
    close() {
      thoughts?.close();
      lifetime.abort();
      clearInterval(cleaner);
      memo.clear();
    },
  };
}
async function bytes(req, max) {
  const len = Number(req.headers["content-length"]);
  need(Number.isSafeInteger(len) && len > 0 && len <= max, "size");
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    need(n <= len, "size");
    chunks.push(c);
  }
  need(n === len, "size");
  return Buffer.concat(chunks);
}
function json(res, status, x) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    connection: "close",
  });
  res.end(JSON.stringify(x));
}
function server({
  port = 18087,
  asrPort = 18088,
  effort = "high",
  meter = () => {},
  inspect = null,
  mode = "turbo",
  readWords,
  look,
  remember = null,
  rest,
  computer = "",
  keeps = false,
} = {}) {
  const handler = engine({
    keeps,
    remember,
    rest,
    computer,
    effort,
    meter,
    inspect,
    readWords,
    look,
    early: generate,
  });
  const { speech } = require("./speech.cjs");
  const voice = speech({
    port: asrPort,
    mode,
    meter,
    names: () => handler.thoughts?.names() || [],
  });
  const server = http.createServer(
    { maxHeaderSize: 8192, requestTimeout: 22000, headersTimeout: 8000 },
    async (req, res) => {
      const abort = new AbortController();
      res.on("close", () => {
        if (!res.writableFinished) abort.abort();
      });
      const signal = AbortSignal.any([
        abort.signal,
        AbortSignal.timeout(65000),
      ]);
      try {
        const h = req.headers,
          url = req.url;
        need(
          req.socket.remoteAddress === "127.0.0.1" &&
            h.host === "127.0.0.1:" + port &&
            !h.origin &&
            !h["sec-fetch-site"] &&
            !h.cookie &&
            !h.authorization &&
            !h["x-forwarded-for"],
          "host",
        );
        if (req.method === "GET" && url === "/health") {
          const health = await voice.ready(signal);
          return json(res, 200, health);
        }
        if (req.method === "GET" && url === "/v1/models") {
          await healthy(signal);
          return json(res, 200, {
            object: "list",
            data: [{ id: MODEL, object: "model", owned_by: "local" }],
          });
        }
        if (req.method === "GET" && url === "/ready") {
          const health = await healthy(signal);
          return json(res, 200, {
            model: health.model,
            vision: health.vision,
            dflash: health.dflash,
            effort,
            asr: (await voice.ready(signal)).status,
            speechMode: typeof mode === "function" ? mode() : mode,
          });
        }
        if (req.method === "POST" && url === "/inference") {
          handler.hear();
          const payload = await bytes(req, 2050000);
          const words = await voice.transcribe(payload, h["content-type"], signal);
          handler.heard();
          return json(res, 200, words);
        }
        if (req.method === "POST" && url === "/v1/chat/completions") {
          need(
            /^application\/json(?:; ?charset=utf-8)?$/i.test(
              h["content-type"] || "",
            ),
            "mime",
          );
          const b = JSON.parse((await bytes(req, 6500000)).toString("utf8"));
          need(b && (!b.stream || b.stream === false), "stream");
          return json(res, 200, await handler.chat(b, signal));
        }
        json(res, 404, { error: "unsupported" });
      } catch (e) {
        const code = safeError(e);
        json(
          res,
          ["busy", "audio_busy"].includes(code)
            ? 409
            : code === "host"
              ? 403
              : code === "offline"
                ? 503
                : 400,
          { error: code },
        );
      }
    },
  );
  server.on("close", () => handler.close());
  server.on("clientError", (_, s) => s.destroy());
  return server;
}
module.exports = {
  engine,
  server,
  healthy,
  infoOnly,
  generate,
  readCompletion,
};
