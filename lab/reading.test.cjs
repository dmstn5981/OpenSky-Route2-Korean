"use strict";
// Reading on, telling what was really sent, thinking before giving up and
// taking over work that was cut off. No model, screen, microphone or input.
const { test } = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { engine } = require("../core/adapter.cjs"), { MODEL, parse } = require("../core/decision.cjs");
const { wantsContent, deep } = require("../core/finish.cjs");
const { tool } = require("../upstream-0.9.14/app/commands");
const EDGE = "Could not verify scrolling in this direction. This may be the end of the page, or the wheel was over another area. Use what is visible, or scroll at another place with x,y.";
const OK = "The screen changed. Check the result in the new image before continuing.";
const AWAY = "Something else may have the keyboard now. Inspect the new image before continuing. Remaining actions were skipped.";
const NOTHING = "No visible change. Inspect the next image. Do not repeat this input or assume it worked.";
const reply = (o) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(o) } }] });
const pic = (n) => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + Buffer.from("v" + n).toString("base64") } });
const wheel = { action: "scroll", x: 500, y: 560, dy: 450, effect: "none" };
const fill = (x, y, text) => ({ action: "fill", x, y, text, submit: true, effect: "none" });
// A page: `light` moves every cell by its number, `words` are what is read there.
const page = (light, words) => ({ light, words });
const context = (q) => {
  const t = q.messages.at(-1).content.filter((c) => c.type === "text").at(-1).text;
  return JSON.parse(t.split("\n")[0]);
};
// `pages[n]` is seen after n inputs, `report(n)` is what the app says to input n.
async function run({ goal = "글을 찾아서 정리해 줘", pages, say, report, past = [], most = 20, e, tmp }) {
  const seen = [], sent = [], meters = [];
  const own = !e;
  let view = 0;
  const look = (url) => {
    const p = pages(+Buffer.from(url.split(",")[1], "base64").toString().slice(1).split(".")[0]);
    const g = [180, 101];
    for (let i = 0; i < 18180; i++) g.push((i * 7 + p.light * 911) % 23 < 4 ? 200 : 10);
    return { text: Promise.resolve(p.words ? { words: p.words, targets: [], items: [] } : ""), grid: Promise.resolve(g) };
  };
  e ||= engine({ effort: "medium", look, meter: (r) => meters.push(r), ...(tmp ? { remember: { file: tmp, idle: 1e8, soon: 1e8 } } : {}), infer: async (q) => {
    if (q.max_tokens === 1) return {};
    if (!q.opensky_decision) return reply({});
    const c = context(q); seen.push(c); return reply(say(seen.length, c, q)); } });
  const b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, ...past, { role: "user", content: [{ type: "text", text: goal }, pic("0.0")] }] };
  let answer = "", inputs = 0;
  for (let k = 0; k < most; k++) {
    const m = (await e.chat(b)).choices[0].message;
    if (!m.tool_calls) { answer = m.content; break; }
    const steps = JSON.parse(m.tool_calls[0].function.arguments).steps, wait = steps[0].action === "wait";
    if (!wait) { inputs++; sent.push(steps); view = inputs; }
    b.messages.at(-1).content.splice(1);
    b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: wait ? "Waited." : report(inputs) }, { role: "user", content: [{ type: "text", text: "Updated" }, pic(view + "." + k)] });
  }
  if (own && !tmp) e.close();
  return { e, seen, sent, answer, meters };
}
const lines = (n) => Array.from({ length: 10 }, (_, i) => "문단" + String.fromCharCode(0xac00 + (n * 10 + i) * 37) + " 내용이다").join("\n");

test("a page that moves is read on, however often the app cannot confirm it", async () => {
  const r = await run({ pages: (n) => page(n, lines(n)), report: () => EDGE, say: (n) => (n <= 12 ? wheel : { action: "result", text: "글의 핵심은 세 가지입니다." }) });
  assert.equal(r.sent.length, 12); assert.match(r.answer, /핵심은 세 가지/);
  assert(!r.meters.some((m) => m.refused?.includes("same_scroll") || m.refused?.includes("stuck")));
  assert.equal(r.seen[3].sent.at(-1).change, "the page moved on");
});
test("a page that stands still is at its end: one more try elsewhere, then another way", async () => {
  const r = await run({ pages: () => page(1, lines(1)), report: () => EDGE, say: (n) => (n === 1 ? wheel : n === 2 ? wheel : n === 3 ? { ...wheel, x: 150 } : { action: "result", text: "끝까지 읽었고 핵심은 두 가지입니다." }) });
  assert.deepEqual(r.sent.map(([s]) => s.x), [500, 150]);
  assert.equal(r.meters[1].refused[0], "same_scroll");
  // The end of a page takes nothing away from what was read on it.
  assert.equal(r.answer, "끝까지 읽었고 핵심은 두 가지입니다.");
});
test("a film at the end of a page is no page that moves", async () => {
  const r = await run({ pages: (n) => page(n, lines(1)), report: () => EDGE, say: () => wheel });
  assert.equal(r.sent.length, 3); assert.match(r.answer, /끝내지 못했습니다/);
});
test("text that never went out is not told as typed, and typing stays possible", async () => {
  const r = await run({ goal: "채널 찾아 줘", pages: () => page(1, ""), report: (n) => (n === 1 ? AWAY : OK), say: (n) => (n === 1 ? fill(300, 60, "채널 이름") : fill(600, 400, "다른 말")), most: 2 });
  assert.equal(r.sent.length, 2); assert.equal(r.sent[1][1].text, "다른 말");
  assert.match(r.seen[1].sent[0].change, /NOT typed/);
  const again = await run({ goal: "채널 찾아 줘", pages: () => page(1, ""), report: () => AWAY, say: () => fill(300, 60, "채널 이름") });
  assert.equal(again.sent.length, 2); assert(again.meters.some((m) => m.refused?.includes("not_typed")));
});
test("text that went out in vain holds back the same words in the same box only", async () => {
  const both = OK + " " + NOTHING + " Remaining actions were skipped.";
  const r = await run({ goal: "채널 찾아 줘", pages: () => page(1, ""), report: () => both, say: (n) => (n < 3 ? fill(300, 60, "채널 이름") : fill(300, 60, "채널")), most: 2 });
  assert.equal(r.sent.length, 2); assert.equal(r.meters[1].refused[0], "same_field"); assert.equal(r.sent[1][1].text, "채널");
});
test("a box that opens only after the words went out gets them once more, and not again and again", async () => {
  const both = OK + " " + NOTHING + " Remaining actions were skipped.";
  const front = "물빛 배움터\n찾는 강좌 이름을 검색하세요\n신청 방법", open = "물빛 배움터\n찾을 말\n빠른 이동\n신청 방법";
  const say = () => fill(905, 33, "엽서");
  const late = await run({ goal: "엽서 강좌 찾아 줘", pages: (n) => page(n ? 2 : 1, n ? open : front), report: () => both, say });
  assert.equal(late.sent.length, 2); assert.match(late.seen[1].sent[0].change, /words are nowhere/);
  assert(late.meters.some((m) => m.refused?.includes("same_field")));
  // Seen on the screen they are not lost, so nothing is typed twice.
  const there = await run({ goal: "엽서 강좌 찾아 줘", pages: (n) => page(n ? 2 : 1, n ? open.replace("찾을 말", "엽서") : front), report: () => both, say });
  assert.equal(there.sent.length, 1);
  // Nothing moved at all: the box takes no text.
  const dead = await run({ goal: "엽서 강좌 찾아 줘", pages: () => page(1, front), report: () => both, say });
  assert.equal(dead.sent.length, 1);
  // Unread is unknown and no reason to send anything twice.
  const blind = await run({ goal: "엽서 강좌 찾아 줘", pages: (n) => page(n ? 2 : 1, ""), report: () => both, say });
  assert.equal(blind.sent.length, 1);
});
test("one place that took none of three different words is left alone", async () => {
  const both = OK + " " + NOTHING + " Remaining actions were skipped.", words = ["채널", "영상", "소식", "안내", "모음"];
  const r = await run({ goal: "채널 찾아 줘", pages: () => page(1, "어떤 화면\n다른 글"), report: () => both, say: (n) => fill(300, 60, words[n % 5]) });
  assert.equal(r.sent.length, 3); assert(r.meters.some((m) => m.refused?.includes("same_field")));
});
test("the app waits a moment for a box before it types, and not when one is there", async () => {
  const { Guard } = require("../keyboard0914/app/controls/guard");
  const waits = async (opensAt, field = { id: "f", x: 280, y: 20, width: 200, height: 30 }) => {
    let time = 0, shot = 0;
    const guard = new Guard({
      access: { close() {}, async run() { return true; }, async focus() { return { window: "w", frame: { x: 0, y: 0, width: 1000, height: 650 }, field: time >= opensAt ? field : null }; } },
      inFront: () => "w", front: () => ({ id: "app" }), clicks: () => 0, strokes: () => 0, reviewMode: () => "matters",
      bounds: () => ({ x: 0, y: 0, width: 1000, height: 650 }), patchMatches: (a, b) => a === b, letterChanged: () => false,
      read: async () => (shot++ ? "lit" : "f"), delay: async (ms) => { time += ms; },
    });
    guard.observation = { frame: "f", map: null, focus: null, at: 0 };
    await guard.after({ action: "click", x: 300, y: 60, effect: "none" }, { action: "type", text: "말", effect: "none" }, { arrived: true, settle: true, hand: null, target: null }).catch(() => {});
    return time;
  };
  const [quick, late, never] = [await waits(0), await waits(450), await waits(1e9)];
  assert(quick <= 300, "quick " + quick); assert(late >= 450 && late <= 700, "late " + late); assert(never <= 900, "never " + never);
});
test("when every way is closed the model thinks the request over and tells what it found", async () => {
  const say = (n, c) => (/No input is possible any more/.test(c.now || "") ? { action: "blocked", text: "글에서 구조가 두 부분이라는 것은 확인했지만 비용은 나와 있지 않았습니다." } : wheel);
  const r = await run({ pages: () => page(1, lines(1)), report: () => EDGE, say });
  assert.equal(r.answer, "끝내지 못했습니다. 글에서 구조가 두 부분이라는 것은 확인했지만 비용은 나와 있지 않았습니다.");
  assert(r.seen.some((c) => /Stop and think/.test(c.now || "")));
  assert(r.meters.some((m) => m.concluded === "same_scroll"));
  // An input at this point is never sent.
  const bad = await run({ pages: () => page(1, lines(1)), report: () => EDGE, say: () => wheel });
  assert.equal(bad.sent.length, 1); assert.match(bad.answer, /^끝내지 못했습니다/);
  // Nor does a wish become a success.
  const vain = await run({ pages: () => page(1, lines(1)), report: () => EDGE, say: (n, c) => (/No input is possible/.test(c.now || "") ? { action: "result", text: "비용은 화면에서 확인할 수 없었습니다." } : wheel) });
  assert.match(vain.answer, /^끝내지 못했습니다/);
});
test("what is left is written at each step and comes back with the next one", async () => {
  const r = await run({ pages: (n) => page(n, lines(n)), report: () => OK, say: (n) => (n < 3 ? { ...wheel, left: "남은 문단 읽기 " + n, note: "요점 " + n } : { action: "result", text: "요점은 두 가지입니다." }) });
  assert.equal(r.seen[1].leftSoFar, "남은 문단 읽기 1"); assert.equal(r.seen[2].leftSoFar, "남은 문단 읽기 2");
  assert.equal(parse(JSON.stringify({ ...wheel, left: "가".repeat(300) })).summary.left, undefined);
});
test("a summary of a source is not given from its first view, unless all of it is there", async () => {
  const early = { action: "result", text: "이 글은 구조를 설명합니다." };
  const r = await run({ pages: (n) => page(n, lines(n)), report: () => OK, say: (n) => (n === 1 ? { action: "click", label: "구조 설명", x: 300, y: 300, effect: "none" } : n === 2 ? early : n === 3 ? wheel : early) });
  assert.deepEqual(r.meters[1].refused, ["only_top"]); assert.deepEqual(r.sent.map(([s]) => s.action), ["click", "scroll"]);
  const short = await run({ pages: (n) => page(n, lines(n)), report: () => OK, say: (n) => (n === 1 ? { action: "click", label: "구조 설명", x: 300, y: 300, effect: "none" } : n === 2 ? early : { ...early, seen: true }) });
  assert.equal(short.sent.length, 1); assert.equal(short.answer, early.text);
  for (const g of ["글을 찾아서 정리해 줘", "이 글 요약해 줘", "내용 좀 알려 줘", "기사 읽고 핵심만 뽑아 줘"]) assert(wantsContent(g), g);
  for (const g of ["유튜브 열어 줘", "이 화면에서 뭐가 보여?", "소리 꺼 줘"]) assert(!wantsContent(g) && !deep(g), g);
});
test("work that was cut off by new words is handed to the next request, finished work is not", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reading-")), tmp = path.join(dir, "mind.json");
  const click = { action: "click", label: "최신 영상", x: 300, y: 300, effect: "none", left: "영상 재생" };
  let r;
  try {
    const all = { pages: (n) => page(n, lines(n)), report: () => OK };
    r = await run({ ...all, goal: "영상 채널을 찾아서 최신 영상 틀어 줘", say: () => click, most: 1, tmp });
    r.seen.length = 0;
    await run({ ...all, e: r.e, goal: "아니 그 채널 최신 영상 틀라고", most: 1 });
    const c = r.seen.at(-1);
    assert.match(c.justBefore.did.join(), /최신 영상/); assert.equal(c.justBefore.left, "영상 재생"); assert.match(c.justBefore.request, /영상 채널/);
  } finally {
    r?.e.close(); fs.rmSync(dir, { recursive: true, force: true });
  }
});
test("many long notes do not fill the model's window", async () => {
  const r = await run({ pages: (n) => page(n, lines(n)), report: () => OK, most: 18, say: (n) => ({ ...wheel, note: "요점 " + n + " " + "가".repeat(340) }) });
  const notes = r.seen.at(-1).sent.map((s) => s.note.length);
  assert(notes.at(-1) > 300); assert(notes[0] <= 120); assert(notes.reduce((a, b) => a + b) < 4500, String(notes));
});
test("the app too holds back typing only in the box where text did not show", async () => {
  const { Guard } = require("../keyboard0914/app/controls/guard");
  const tries = async (placed) => {
    const guard = new Guard({
      access: { close() {}, async run() { return true; }, async focus() { return { window: "w" }; } },
      inFront: () => "w", front: () => ({ id: "app" }), clicks: () => 0, strokes: () => 0, reviewMode: () => "matters",
      bounds: () => ({ x: 0, y: 0, width: 1000, height: 650 }), patchMatches: () => true, read: async () => "f", delay: async () => {},
    });
    guard.stalled = [{ attempt: null, point: null, place: { x: 300, y: 60 }, action: "type", direction: 0 }];
    guard.placed = placed;
    return guard.before({ action: "type", text: "말", effect: "none" }, () => {}).then(() => "", (e) => e.message);
  };
  assert.match(await tries({ x: 302, y: 61 }), /no visible effect/);
  assert.match(await tries(null), /no visible effect/);
  assert.doesNotMatch(await tries({ x: 600, y: 400 }), /no visible effect/);
});
