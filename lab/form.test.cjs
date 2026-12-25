"use strict";
// A form: the list that a choice closed, the boxes nobody chose, and what a page showed that was opened before.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { refuse, history } = require("../core/progress.cjs"),
  lists = require("../core/lists.cjs"),
  form = require("../core/form.cjs");
const grid = (n) => { const g = Buffer.alloc(2 + 180 * 101, 200); g[0] = 180; g[1] = 101; return g.fill(20, 2, 2 + 30 * n); };
const L = 268, // where the boxes begin
  item = (v, left, y) => ({ v, x: left + v.length * 5, y, w: v.length * 10, h: 14 });
const ROWS = [["날짜", "2월 11일"], ["시각", "오전 10시"], ["동물", "개"], ["까닭", "예방 주사"], ["선생님", "아무나"], ["동물 이름", ""]];
const page = (set, open) => {
  const out = [item("이음 동물병원", 40, 20), item("오실 날 잡기", 160, 120), item("날 잡기", 160, 460)];
  ROWS.forEach(([name, v], i) => { const y = 165 + 46 * i; out.push(item(name, 160, y)); const now = set[name] ?? v; if (now && !(open && y > open.y && y < open.y + 24 * open.of.length + 20)) out.push(item(now, L, y)); });
  if (open) open.of.forEach((o, i) => out.push(item(o, L - 4, open.y + 34 + 24 * i)));
  return out;
};
const PETS = ["개 하나", "고양이", "토끼", "새들"], at = (name) => 165 + 46 * ROWS.findIndex(([n]) => n === name);
const text = (items) => items.map((o) => o.v).join("\n");
const step = (label, x, y, items, n, more = {}) => ({ action: "click", label, x, y, effect: "none", frame: "f" + n, grid: grid(n), whole: text(items), feedbackInfo: { confirmed: true }, feedback: "The screen changed.", ...more });
const now = (sent, items, n) => ({ sent, frame: "end", grid: grid(n), whole: text(items), items, context: { goal: "토끼로 잡아 줘." }, asked: [], marks: [], actions: ["click"] });
const opened = page({}, { y: at("동물"), of: PETS }), chosen = page({ 동물: "토끼" });
const two = [step("개", 272, at("동물"), page({}), 3), step("토끼", 276, at("동물") + 82, opened, 6)];
test("what lay under a list opens nothing when a choice closes it", () => {
  const p = now(two, chosen, 9);
  assert.deepEqual(lists.open(p, history(p)), []);
  // The next box lies right under the entry that was taken.
  assert.equal(refuse(p, { a: "click", summary: { action: "click", label: "예방 주사", x: 280, y: at("까닭") + 30, effect: "none" } }), "");
  const still = now(two.slice(0, 1), opened, 6);
  assert.deepEqual(lists.open(still, history(still)).map((o) => o.v), PETS);
});
test("taking the entry again that is chosen already closes the list and undoes nothing", () => {
  // Words of the page beside the list ran into the entry: "저장됨 토끼".
  const over = page({ 동물: "토끼" }, { y: at("동물"), of: ["개 하나", "고양이", "저장됨 토끼", "새들"] }), again = [...two.map((x, i) => ({ ...x, frame: "a" + i })), step("토끼", 272, at("동물"), chosen, 9)];
  const p = now(again, over, 12), entry = over.find((o) => o.v === "저장됨 토끼");
  assert.equal(lists.open(p, history(p)).length, 4);
  assert.notEqual(refuse(p, { a: "click", summary: { action: "click", label: "토끼", x: 276, y: entry.y, effect: "none" } }), "undo");
});
test("boxes that nobody chose are named with what stands in them", () => {
  const p = now(two, chosen, 9);
  assert.deepEqual(form.untouched(p, history(p)), [{ name: "날짜", value: "2월 11일" }, { name: "시각", value: "오전 10시" }, { name: "까닭", value: "예방 주사" }, { name: "선생님", value: "아무나" }]);
  // As long as a list stands open, on another page, or without any box there is nothing to say.
  const still = now(two.slice(0, 1), opened, 6);
  assert.deepEqual(form.untouched(still, history(still)), []);
  const plain = now([step("오실 날 잡기", 180, 31, [item("첫 화면", 40, 20)], 3)], page({}), 40);
  assert.deepEqual(form.untouched(plain, history(plain)), []);
});
test("a page that was opened before is told instead of opened again", () => {
  const menu = [item("동물병원", 40, 20), item("선생님", 170, 31), item("오실 날 잡기", 120, 60)],
    who = [...menu, item("도하늘", 160, 200), item("개와 고양이를 봅니다.", 160, 220), item("마은결", 160, 250), item("토끼와 새를 봅니다.", 160, 270), item("반시우", 160, 300)],
    form1 = [...menu, item("날짜", 160, 200), item("시각", 160, 240), item("동물", 160, 280), item("까닭", 160, 320), item("이름", 160, 360)];
  const p = now([step("선생님", 185, 31, menu, 2), step("오실 날 잡기", 170, 60, who, 60)], form1, 30);
  const again = { action: "click", label: "선생님", x: 186, y: 31 };
  assert.match(form.showed(p, history(p), again), /도하늘 \/ 개와 고양이를 봅니다\. \/ 마은결 \/ 토끼와 새를 봅니다\./);
  assert.equal(form.showed(p, history(p), { action: "click", label: "동물", x: 170, y: 280 }), "");
  assert.equal(form.showed(p, history(p), { action: "scroll", x: 186, y: 31 }), "");
});
test("a calendar over the page and a look at another page do not make a box forgotten", () => {
  const cal = [item("이음 동물병원", 40, 20), item("오실 날 잡기", 160, 120), item("2027년 2월", 300, 200), ...Array.from({ length: 28 }, (_, i) => item(String(i + 1), 280 + 30 * (i % 7), 230 + 24 * Math.floor(i / 7)))],
    doctors = [item("이음 동물병원", 40, 20), item("선생님 안내", 160, 120), item("도하늘", 160, 200), item("개와 고양이", 700, 200), item("마은결", 160, 240), item("토끼와 새", 700, 240)],
    before = page({ 날짜: "날짜를 고르세요 ," });
  const p = now([step("날짜를 고르세요", 300, at("날짜"), before, 3), step("11", 392, 254, cal, 60), ...two.map((x, i) => ({ ...x, frame: "g" + i })), step("선생님", 186, 31, chosen, 9), step("이전 화면으로", 430, 300, doctors, 45)], chosen.map((o) => (o.v === "아무나" ? { ...o, v: "아무나 ," } : o)), 9);
  assert.deepEqual(form.untouched(p, history(p)).map((o) => o.name + "=" + o.value), ["시각=오전 10시", "까닭=예방 주사", "선생님=아무나"]);
  // The numbers of the calendar were not read, and the day that was pressed lay in the row of another box.
  const poor = [...before.filter((o) => o.y < 200 || o.y > 330), item("2027년 2월", 300, 200)];
  const r = now([step("날짜를 고르세요", 300, at("날짜"), before, 3), step("11", 391, at("까닭"), poor, 60), ...two.map((x, i) => ({ ...x, frame: "g" + i }))], chosen, 42);
  assert.deepEqual(form.untouched(r, history(r)).map((o) => o.name + "=" + o.value), ["시각=오전 10시", "까닭=예방 주사", "선생님=아무나"]);
  // The doctors' page itself has no box that was opened.
  const q = now(p.sent.slice(0, 5), doctors, 45);
  assert.deepEqual(form.untouched(q, history(q)), []);
});
// The whole way with a pretended model: a time is taken, a name is written, and then the form is to be sent.
const { MODEL } = require("../core/decision.cjs"),
  { engine } = require("../core/adapter.cjs"),
  { tool } = require("../upstream-0.9.14/app/commands");
const reads = (items, n) => ({ text: Promise.resolve({ words: items.map((o) => o.v).join("\n"), targets: [], items }), grid: Promise.resolve(grid(n)) });
const shot = (data, text) => ({ role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: "data:image/jpeg;base64," + data } }] });
async function book(...later) {
  const HOURS = ["오전 10시", "오전 11시", "오후 2시"], views = [page({}), page({}, { y: at("시각"), of: HOURS }), page({ 시각: "오후 2시" }), page({ 시각: "오후 2시", "동물 이름": "콩이" })];
  const said = [{ action: "click", label: "오전 10시", x: 290, y: at("시각"), effect: "none" }, { action: "click", label: "오후 2시", x: 290, y: at("시각") + 82, effect: "none" }, { action: "fill", x: 330, y: at("동물 이름"), text: "콩이", submit: false, effect: "none" }, { action: "click", label: "날 잡기", x: 180, y: 460, effect: "none" }, ...later];
  let look = 0;
  const bodies = [], e = engine({ effort: "low", look: () => reads(views[look], 4 + 3 * look++), infer: async (b, signal, mark, watch) => { if (JSON.stringify(b.messages.at(-1).content).includes("openedList")) return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: '{"why":"-","n":0}' } }] }; bodies.push(b); const text = JSON.stringify(said[bodies.length - 1]); watch?.(text); return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: text } }] }; } });
  const b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, shot("AQID", "오후 2시로 토끼 콩이 잡아 줘.")] };
  let m;
  for (const data of ["BAUG", "BAUH", "BAUI", ""]) {
    m = (await e.chat(b)).choices[0].message;
    if (!data) break;
    b.messages.at(-1).content.splice(1);
    b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: "The screen changed. Check the result in the new image before continuing." }, shot(data, "Latest screen."));
  }
  e.close();
  return { bodies, step: JSON.parse(m.tool_calls[0].function.arguments).steps[0] };
}
const last = (b) => b.messages.at(-1).content.at(-1).text;
test("before a form is sent, a short look goes over the boxes nobody chose", async () => {
  const fine = await book({ boxes: "까닭 예방 주사: ok | 선생님 아무나: ok", change: "" });
  assert.equal(fine.step.y, 460);
  assert.equal(fine.bodies.length, 5);
  assert.equal(fine.bodies[4].chat_template_kwargs.enable_thinking, false);
  assert.match(last(fine.bodies[4]), /stillAsThePageSetIt[^]*동물: 개[^]*까닭: 예방 주사[^]*선생님: 아무나/u);
  assert.doesNotMatch(last(fine.bodies[4]), /시각: 오후 2시"/u);
  const wrong = await book({ boxes: "동물 개: wrong", change: "동물: 토끼" }, { action: "click", label: "개", x: 273, y: at("동물"), effect: "none" });
  assert.equal(wrong.step.y, at("동물"));
  assert.equal(wrong.bodies.length, 6);
  assert.match(last(wrong.bodies[5]), /동물: 토끼/u);
});
