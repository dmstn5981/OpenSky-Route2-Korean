"use strict";
// A switch that stands right already is not turned over on a misreading, and an answer about switches is held against what
// was read there. No model, screen or input.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { engine } = require("../core/adapter.cjs"), { MODEL } = require("../core/decision.cjs"), panel = require("../core/panel.cjs"), { refuse } = require("../core/progress.cjs");
const tool = structuredClone(require("../keyboard0914/app/commands").tool); tool.parameters.properties.steps.items.properties.action.enum.push("zoom");
const line = (v, x, y) => ({ v, x, y, w: 40, h: 13, words: [{ v, l: x - 20, w: 40 }] });
const page = (...on) => ["거실 조명", "부엌 조명", "현관 조명"].flatMap((v, i) => [line(v, 190, 200 + 47 * i), line(on[i], 739, 200 + 47 * i)]);
const pic = (n) => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + Buffer.from("w" + n).toString("base64") } });
const context = (q) => JSON.parse(q.messages[1].content.filter((c) => c.type === "text").at(-1).text.split("\n")[0]);
async function play(goal, rows, say) {
  const s = { rows, n: 0 }, asked = [], sent = [], meters = [];
  const e = engine({ effort: "medium", meter: (m) => meters.push(m), early: async () => ({}),
    look: () => { const g = [180, 101]; for (let i = 0; i < 18180; i++) g.push((i * 7 + s.n * 911) % 97 < 2 ? 200 : 10); const items = page(...s.rows); return { grid: Promise.resolve(Buffer.from(g)), text: Promise.resolve({ words: "조명 누르면 바로 바뀝니다 거실 부엌 현관", targets: [], items, rows: [] }) }; },
    infer: async (q) => { if (!q.opensky_decision) return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: "{}" } }] }; const c = context(q); asked.push(c); return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(say(c, asked.length)) } }] }; } });
  const b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "p" }, { role: "user", content: [{ type: "text", text: goal }, pic(0)] }] };
  let answer = "";
  for (let k = 1; k < 9; k++) {
    const m = (await e.chat(b)).choices[0].message; if (!m.tool_calls) { answer = m.content; break; }
    const { steps } = JSON.parse(m.tool_calls[0].function.arguments); sent.push(steps[0]);
    if (steps[0].action === "click") { const i = Math.round((steps[0].y - 200) / 47); s.rows = s.rows.map((r, j) => (j === i ? (/꺼/.test(r) ? "켜짐" : "꺼짐") : r)); s.n++; }
    b.messages.at(-1).content.splice(1);
    b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: steps[0].action === "wait" ? "Waited." : steps[0].action === "zoom" ? "Zoomed in." : "The screen changed. Check the result in the new image before continuing." }, { role: "user", content: [{ type: "text", text: "u" }, pic(k)] });
  }
  e.close(); return { sent, asked, meters, answer, rows: s.rows };
}
const press = (row, y, label = "켜짐") => ({ action: "click", row, label, x: 739, y, effect: "none" });
test("a switch whose word was read otherwise is looked at from close by before it is pressed", async () => {
  const r = await play("불 다 꺼 줘", ["꺼짐", "꺼짐", "꺼장"], () => press("현관 조명", 294));
  assert.deepEqual(r.meters[0].refused, ["off_target", "look_closer"]); assert.equal(r.sent[0].action, "zoom");
});
test("the final check holds the answer against every switch that was pressed", async () => {
  let turned = false;
  const r = await play("거실 불 꺼 줘", ["켜짐", "켜짐", "꺼짐"], (c) => (!turned ? ((turned = true), press("거실 조명", 200)) : { action: "result", text: c.refused ? "same" : "거실 불을 껐습니다." }));
  const check = r.asked.find((c) => c.switchedSoFar); assert(check); assert.deepEqual(check.switchedSoFar.rows, [{ item: "거실 조명", was: "켜짐", now: "꺼짐" }]);
  assert.match(r.answer, /껐습니다/); assert(!r.asked[0].switchedSoFar);
});
test("a switch that went the wrong way can be turned back, a misread one cannot", () => {
  const at = (on, sent = []) => ({ items: page(...on), words: "조명 누르면 바로 바뀝니다 거실 부엌 현관", heading: "조명", marks: [], context: { goal: "불 다 꺼 줘", sent: [] }, sent, actions: ["click"], asked: [] });
  const did = (p, label) => { const s = press("현관 조명", 294, label); return { ...s, words: p.words, frame: "f", control: panel.remember(p, s), feedback: "The screen changed.", feedbackInfo: { confirmed: true, feedback: "The screen changed." } }; };
  const d = (label) => ({ a: "click", summary: press("현관 조명", 294, label) });
  // Read 꺼장 before and 켜장 now: the model names what stands there now.
  assert.notEqual(refuse(at(["꺼짐", "켜짐", "켜장"], [did(at(["꺼짐", "켜짐", "꺼장"]), "켜짐")]), d("켜짐")), "undo");
  // It was on, it is off, and the model still reads it as on.
  assert.equal(refuse(at(["꺼짐", "켜짐", "꺼짐"], [did(at(["꺼짐", "켜짐", "켜짐"]), "켜짐")]), d("켜짐")), "undo");
});
test("a switch pressed twice stands once in the record, with its last words", () => {
  const p = { items: page("꺼짐", "켜짐", "꺼짐"), words: "조명 누르면 바로 바뀝니다 거실 부엌 현관", heading: "", marks: [], context: {}, sent: [], turns: [{ item: "거실 조명", was: "꺼짐", now: "켜짐" }], frame: "n" };
  const before = { items: page("켜짐", "켜짐", "꺼짐"), words: "조명 누르면 바로 바뀝니다 거실 부엌 현관", heading: "", marks: [], context: {}, sent: [] }, s = press("거실 조명", 200);
  p.sent.push({ ...s, words: p.words, frame: "f", control: panel.remember(before, s), feedback: "The screen changed.", feedbackInfo: { confirmed: true, feedback: "The screen changed." } });
  panel.watch(p, []); assert.deepEqual(p.turns, [{ item: "거실 조명", was: "켜짐", now: "꺼짐" }]);
});
test("a title that was read badly is still found when only the site's name in it was read well elsewhere", () => {
  const { aim } = require("../core/aim.cjs"), wide = (v, x, y) => ({ v, x, y, w: v.length * 8, h: 14, words: [{ v, l: x - v.length * 4, w: v.length * 8 }] });
  const items = [wide("판짜기 도구", 51, 107), wide("웹 검색: 판짜기 도구 자동 저장 켜는 방법", 250, 200), wide("말싸기 도구 기능 이류표", 215, 274), wide("쓰는 법 굴", 430, 274), wide("이전 화면으로", 463, 359)];
  const p = { items, words: "", context: {}, sent: [], marks: [] };
  const to = aim(p, { action: "click", label: "판짜기 도구 기능 이음표", x: 214, y: 255 }, "click"); assert.deepEqual([to.x, to.y], [215, 274]);
  // The site's own name is still pressed where it stands.
  assert.equal(aim(p, { action: "click", label: "판짜기 도구", x: 51, y: 107 }, "click"), null);
});
