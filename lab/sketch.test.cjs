"use strict";
// A drawing that is begun while the person still speaks: it counts only for exactly these words, and never keeps others waiting.
const test = require("node:test"), assert = require("node:assert/strict");
const { engine } = require("../core/adapter.cjs"), { MODEL } = require("../core/decision.cjs"), { tool } = require("../keyboard0914/app/commands");
const reply = (t) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: typeof t === "string" ? t : JSON.stringify(t) } }] });
const url = "data:image/jpeg;base64," + Buffer.from("v0").toString("base64"), rest = (ms) => new Promise((r) => setTimeout(r, ms));
const ask = (goal) => ({ model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, { role: "user", content: [{ type: "text", text: goal }, { type: "image_url", image_url: { url } }] }] });
const PICTURE = "plan 고양이: head 400,200 600,400\nblob #ffaa00 500,200 600,300 500,400 400,300\nblob #000000 450,280 465,295 450,310 435,295\nsay 고양이를 그렸습니다.";
function make({ draws = [PICTURE], slow = 0, words } = {}) {
  const log = [];
  let n = 0;
  const e = engine({ lanes: true, effort: "medium", early: async () => ({}), infer: async (req, signal, _, watch) => {
    const system = String(req.messages[0].content), body = req.messages.at(-1).content;
    if (/^\{"windows"/.test(body)) { const said = JSON.parse(body).said; log.push("words " + said); return reply(words?.(said) || { do: [{ draw: "고양이", on: "desk" }] }); }
    if (typeof body === "string" && /^\{"said"/.test(body)) {
      const mine = ++n; log.push("draw " + mine + " " + req.temperature); const stopped = new Promise((_, no) => signal.addEventListener("abort", () => (log.push("stopped " + mine), no(Error("stopped"))), { once: true }));
      await Promise.race([rest(slow), stopped]); const t = draws[Math.min(mine, draws.length) - 1]; watch?.(t); await rest(1); return reply(t); }
    log.push("look"); return reply({ action: "wait", effect: "none" }); } });
  return { e, log };
}
const steps = (r) => JSON.parse(r.choices[0].message.tool_calls[0].function.arguments).steps;
test("the drawing that began while they spoke is the one that goes out", async () => {
  const { e, log } = make(); e.glimpse(url, true); e.heard("고양이 그려 줘."); await rest(40);
  assert.deepEqual(log.filter((x) => x.startsWith("draw")), ["draw 1 0.2"]);
  const r = await e.chat(ask("고양이 그려 줘")); e.close();
  assert.match(steps(r)[0].text, /^draw desk\nblob #ffaa00/); assert.equal(log.filter((x) => x.startsWith("draw")).length, 1); assert(!log.includes("look"));
});
test("other words end it before they are asked about", async () => {
  const { e, log } = make({ slow: 3000, words: (s) => (/강아지/.test(s) ? { do: [{ say: "네." }] } : null) }); e.glimpse(url, true); e.heard("고양이 그려 줘."); await rest(40);
  const r = await e.chat(ask("고양이 그려 줘. 아니 강아지")); e.close();
  assert.equal(r.choices[0].message.content, "네."); assert(log.indexOf("stopped 1") < log.findIndex((x) => /강아지/.test(x)));
});
test("a hand that falls into endless repetition is cut off and tried once more", async () => {
  const { e, log } = make({ draws: ["blob #87ceeb" + " 500,500".repeat(200), PICTURE] }); const r = await e.chat(ask("고양이 그려 줘")); e.close();
  assert.match(steps(r)[0].text, /^draw desk\nblob #ffaa00/); assert.deepEqual(log.filter((x) => x.startsWith("draw")), ["draw 1 0.2", "draw 2 0.6"]);
});
test("a hand that gives nothing twice leaves the request to the lane that looks", async () => {
  const { e, log } = make({ draws: ["모르겠습니다"] }); await e.chat(ask("고양이 그려 줘")); e.close(); assert(log.includes("look"));
});
test("right after the start all rules are read ahead, those for the words last, and once each", async () => {
  const asked = [], e = engine({ lanes: true, effort: "medium", keeps: true, early: async (b) => (asked.push([String(b.messages[0].content).startsWith(require("../core/swift.cjs").RULES.slice(0, 200)) ? "words" : "looking", b.max_tokens]), {}), infer: async () => reply({ do: [{ look: true }] }) });
  e.ready(); await rest(30); e.close();
  assert.equal(asked.at(-1)[0], "words"); assert.equal(asked.at(-1)[1], 1); assert.equal(asked.filter((x) => x[0] === "words").length, 1); assert(asked.some((x) => x[0] === "looking"));
});
test("without the words lane nothing is read ahead for it", async () => {
  const asked = [], e = engine({ lanes: false, effort: "medium", keeps: true, early: async (b) => (asked.push(String(b.messages[0].content)), {}), infer: async () => reply({}) });
  e.ready(); await rest(30); e.close(); assert(asked.length && !asked.some((x) => x.startsWith(require("../core/swift.cjs").RULES.slice(0, 200))));
});
// A Blender that listens, as the app sees it.
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
async function withBlender(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scene-")), was = process.env.OPENSKY_SCENE;
  process.env.OPENSKY_SCENE = dir; fs.writeFileSync(path.join(dir, "state.json"), JSON.stringify({ at: Date.now() / 1000, view: "front", bodies: [["Cube", 0, 0, 0, 2, 2, 2]] }));
  try { return await run(); } finally { if (was === undefined) delete process.env.OPENSKY_SCENE; else process.env.OPENSKY_SCENE = was; fs.rmSync(dir, { recursive: true, force: true }); }
}
const list = (...w) => ({ type: "text", text: require("../core/windows.cjs").MARK + JSON.stringify(w) }), blender = (box) => ({ id: 6, app: "blender", title: "(Unsaved) - Blender 5.2.1", box });
const asking = (goal, w, more = []) => { const b = ask(goal); b.messages[1].content.push(list(...w)); b.messages.push(...more); return b; };
test("the window is placed at once while the hand already builds", () => withBlender(async () => {
  const log = [];
  const e = engine({ lanes: true, effort: "medium", early: async () => ({}), infer: async (req, signal, _, watch) => {
    const body = req.messages.at(-1).content;
    if (/^\{"windows"/.test(body)) return reply({ do: [{ build: "집" }, { win: 6, to: "full" }] });
    if (typeof body === "string") { log.push("build"); await rest(20); const t = "box house.wall 0,0,1.5 4,4,3 #ffffff"; watch?.(t + "\n"); return reply(t); }
    log.push("look"); return reply({ action: "wait", effect: "none" }); } });
  const r = await e.chat(asking("집을 다듬고 블렌더는 전체 화면으로 해 줘", [blender([0, 0, 500, 1000])])); await rest(40); e.close();
  assert.equal(steps(r)[0].text, "window 6 full"); assert.deepEqual(log, ["build"]);
}));
