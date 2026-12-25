"use strict";
// These replies are counted. The short look before the check has its own test.
process.env.LAB_LONG_CHECK = "1";
// Doubtful spelling is settled inside the final check, without one more picture. And the rules in front of a picture that is
// read ahead have to be the ones of the real question, or the engine reads the whole picture twice.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { engine } = require("../core/adapter.cjs"), { MODEL } = require("../core/decision.cjs"), { conflicts } = require("../core/observations.cjs"), { tool } = require("../keyboard0914/app/commands");
const reply = (o) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(o) } }] });
const context = (q) => JSON.parse(q.messages[1].content.filter((c) => c.type === "text").at(-1).text.split("\n")[0]);
const pic = (n) => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + Buffer.from("v" + n).toString("base64") } });
async function play(goal, say, ahead = []) {
  const asked = []; let view = "모임 안내\n받는 곳 푸른숲나능터";
  const e = engine({ effort: "medium", meter() {}, early: async (q) => { ahead.push([q.reasoning_effort, q.messages[0].content]); return {}; },
    look: () => ({ text: Promise.resolve({ words: view, targets: [], items: view.split("\n").map((v, i) => ({ v, x: 500, y: 300 + 40 * i, w: 160, h: 20 })) }), grid: Promise.resolve([4, 1, view.length, 2, 3, 4]) }),
    infer: async (q) => { if (!q.opensky_decision) return reply({}); const c = context(q); asked.push(c); ahead.push(["real " + q.reasoning_effort, q.messages[0].content]); return reply(say(c, asked.length)); } });
  const b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "p" }, { role: "user", content: [{ type: "text", text: goal }, pic(0)] }] };
  let answer, waits = 0;
  for (let k = 0; k < 8 && !answer; k++) { const m = (await e.chat(b)).choices[0].message; if (!m.tool_calls) { answer = m.content; break; } const steps = JSON.parse(m.tool_calls[0].function.arguments).steps; if (steps[0].action === "wait") waits++; else view = "신청 안내\n받는 곳 푸른숲나능터\n날짜 3월 4일";
    b.messages.at(-1).content.splice(1); b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: steps[0].action === "wait" ? "Waited." : "The screen changed. Check the result in the new image before continuing." }, { role: "user", content: [{ type: "text", text: "u" }, pic(k + 1)] }); }
  e.close(); return { asked, answer, waits, ahead };
}
const press = { action: "click", label: "모임 안내", x: 500, y: 300, effect: "none" };
test("the pairs name the word of the answer and the one that was read", () => {
  const p = { words: "받는 곳 푸른숲나능터", sent: [], context: { goal: "어디서 받아" } };
  assert.deepEqual(conflicts(p, "받는 곳은 푸른숲나눔터 입니다."), [["푸른숲나눔터", "푸른숲나능터"]]); assert.deepEqual(conflicts(p, "받는 곳은 푸른숲나능터 입니다."), []);
});
test("one check settles the goal and the spelling", async () => {
  const answer = "받는 곳은 푸른숲나눔터 1층이고 날짜는 3월 4일입니다.";
  const r = await play("모임 안내 열고 어디서 받는지 알려 줘", (c, n) => (n === 1 ? press : c.refused ? { action: "result", text: "same" } : { action: "result", text: answer }));
  assert.equal(r.waits, 0); assert.equal(r.asked.length, 3); assert.deepEqual(r.asked[2].spelling.pairs, [["푸른숲나눔터", "푸른숲나능터"]]); assert.match(r.answer, /푸른숲나눔터/);
});
test("a word corrected in that check is what the person hears", async () => {
  const r = await play("모임 안내 열고 어디서 받는지 알려 줘", (c, n) => (n === 1 ? press : { action: "result", text: c.refused ? "받는 곳은 푸른숲나능터 입니다. 3월 4일입니다." : "받는 곳은 푸른숲나눔터 입니다. 3월 4일입니다." }));
  assert.equal(r.waits, 0); assert.match(r.answer, /푸른숲나능터/);
});
test("the picture is always read ahead under the rules of the question that follows", async () => {
  const r = await play("이 화면에 적힌 받는 곳을 읽어 줘", () => ({ action: "result", text: "받는 곳은 푸른숲나눔터 입니다." }));
  assert.equal(r.waits, 1, "without a check the closer look stays");
  let last; for (const [effort, rules] of r.ahead) { if (effort.startsWith("real ")) assert.deepEqual([effort.slice(5), rules], last); else last = [effort, rules]; }
});
test("a syllable left out of a short word shows by the same words around it, a particle does not", () => {
  const p = { words: "남은 자리 5\n준비물은 쓰던 붓던 한 자루입니다.\n수업 시간 오후 3시", sent: [], context: { goal: "준비물 알려 줘" } };
  assert.deepEqual(conflicts(p, "준비물은 **쓰던 붓 한 자루**입니다."), [["붓", "붓던"]]);
  assert.deepEqual(conflicts(p, "준비물은 쓰던 붓던 한 자루입니다."), []); assert.deepEqual(conflicts(p, "수업 시간은 오후 3시"), []);
  assert.deepEqual(conflicts({ ...p, context: { goal: "붓 있는지 알려 줘" } }, "쓰던 붓 한 자루"), []);
});
test("a doubtful short word is enlarged at its place, once, before the answer is checked", async () => {
  const { unclear } = require("../core/observations.cjs");
  const p = { canZoom: true, whole: "남은 자리 5\n준비물은 쓰던 붓던 한 자루입니다.", items: [{ v: "준비물은 쓰던 붓던 한 자루입니다.", x: 500, y: 300, w: 200, h: 20 }], sent: [], context: { goal: "준비물 알려 줘" } };
  const at = unclear(p, "준비물은 쓰던 붓 한 자루입니다."); assert.deepEqual([at.said, at.seen, at.y], ["붓", "붓던", 300]); assert(Math.abs(at.x - 490) < 15, at.x);
  assert.equal(unclear({ ...p, sent: [{ action: "zoom", x: at.x, y: 300 }] }, "준비물은 쓰던 붓 한 자루입니다."), null); assert.equal(unclear(p, "준비물은 쓰던 붓던 한 자루입니다."), null); assert.equal(unclear({ ...p, detail: {} }, "준비물은 쓰던 붓 한 자루입니다."), null);
});
test("what is kept of a visited page are the lines that only this page had", () => {
  const { visit } = require("../core/observations.cjs"), menu = ["구름골 버스", "시간표 보기", "노선도 보기", "이용 안내", "점검 안내"], v = (...own) => { const l = [...menu, ...own, "본 화면은 연습용입니다."]; return { action: "click", whole: l.join("\n"), words: [l[0], l[1], ...l.slice(-3)].join(" · ") }; };
  const p = { whole: v("검색 결과가 없습니다.").whole, sent: [v("9번 버스 시간표", "정류장 옮김 안내"), v("교통 카드 쓰는 법", "화면이 열리지 않을 때", "잃어버린 물건"), v("노선 그림 크게")] };
  assert.equal(visit(p, 1), "구름골 버스 · 교통 카드 쓰는 법 · 화면이 열리지 않을 때 · 잃어버린 물건"); assert.match(visit(p, 0), /9번 버스 시간표 · 정류장 옮김 안내/);
  assert.equal(visit({ whole: "", sent: [p.sent[1]] }, 0), p.sent[1].words, "with one view alone nothing can be told apart");
});
test("the whole text of a view is kept, not its short form", () => {
  const { addObservation, unclear } = require("../core/observations.cjs"), list = ["물빛 배움터", "손글씨 엽서", "토요일 오후 3시", "남은 자리 5", "준비물은 쓰던 붓던 한 자루입니다.", "오시는 길 안내", "문 여는 시간"];
  const p = { canZoom: true, sent: [], context: { goal: "준비물 알려 줘" } };
  addObservation(p, { words: list.join("\n"), focus: "손글씨 엽서\n토요일 오후 3시\n남은 자리 5", targets: [], items: list.map((v, i) => ({ v, x: 500, y: 200 + 40 * i, w: 200, h: 20 })) });
  assert.match(p.whole, /붓던 한 자루/); assert.equal(unclear(p, "준비물은 쓰던 붓 한 자루입니다.").seen, "붓던"); assert.deepEqual(conflicts(p, "준비물은 쓰던 붓 한 자루입니다."), [["붓", "붓던"]]);
});
test("a doubtful word in a note is enlarged before that page is left, and only once", async () => {
  const list = ["손글씨 엽서", "남은 자리 5", "준비물은 쓰던 붓던 한 자루입니다."], wide = structuredClone(tool); wide.parameters.properties.steps.items.properties.action.enum.push("zoom");
  const seen = [], e = engine({ effort: "medium", meter() {}, early: async () => ({}), look: () => ({ text: Promise.resolve({ words: list.join("\n"), targets: [], items: list.map((v, i) => ({ v, x: 500, y: 300 + 40 * i, w: 260, h: 20 })) }), grid: Promise.resolve([4, 1, seen.length, 2, 3, 4]) }),
    infer: async (q) => { if (!q.opensky_decision) return reply({}); seen.push(context(q)); return reply({ action: "click", label: "강좌", x: 113, y: 32, effect: "none", note: seen.length > 1 ? "준비물은 쓰던 붓펜 한 자루" : "준비물은 쓰던 붓 한 자루", left: "나머지 강좌 확인" }); } });
  const b = { model: MODEL, tools: [{ type: "function", function: wide }], messages: [{ role: "system", content: "p" }, { role: "user", content: [{ type: "text", text: "토요일 강좌 준비물 알려 줘" }, pic(0)] }] };
  const m = (await e.chat(b)).choices[0].message, a = JSON.parse(m.tool_calls[0].function.arguments).steps[0]; assert.equal(a.action, "zoom");
  b.messages.at(-1).content.splice(1); b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: "Zoomed in." }, { role: "user", content: [{ type: "text", text: "u" }, pic(1)] });
  const n = (await e.chat(b)).choices[0].message; e.close();
  assert.equal(JSON.parse(n.tool_calls[0].function.arguments).steps[0].action, "click"); assert.match(seen[1].leftSoFar, /붓\(\?\).*붓던.*나머지 강좌 확인/u);
});
