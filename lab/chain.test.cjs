"use strict";
// A box whose list is opened with the entry already known: the entry is taken without asking the model, and only if it is surely there.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { MODEL } = require("../core/decision.cjs"),
  { engine } = require("../core/adapter.cjs"),
  { tool } = require("../upstream-0.9.14/app/commands");
const picture = (data, text) => ({ role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: "data:image/jpeg;base64," + data } }] });
const FORM = ["깨우기", "시간 정하기", "들을 것", "맞춰 두기", "오전 6시"];
const at = (v, i) => ({ v, x: 400, y: 200 + 40 * i, w: 60, h: 20 });
const read = (list, n) => {
  const items = [...FORM.map((v, i) => at(v, i)), ...list.map((v, i) => ({ v, x: 402, y: 390 + 24 * i, w: 60, h: 20 }))],
    g = Buffer.alloc(2 + 180 * 101, 200);
  g[0] = 180;
  g[1] = 101;
  g.fill(20, 2, 2 + 30 * n);
  return { text: Promise.resolve({ words: items.map((o) => o.v).join("\n"), targets: [], items }), grid: Promise.resolve(g) };
};
async function run(step, list, goal = "내일 아침 7시에 깨워 줘.") {
  const asked = [], rows = [], views = [read([], 4), read(list, 20)];
  const e = engine({
    meter: (r) => rows.push(r),
    look: () => views[Math.min(asked.look++ || 0, 1)],
    infer: async (b, signal, mark, watch) => {
      // The short question about the entries has tests of its own. Here nothing fits.
      if (JSON.stringify(b.messages.at(-1).content).includes("openedList")) return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: '{"why":"-","n":0,"same":false}' } }] };
      asked.push(b);
      const text = asked.length === 1 ? JSON.stringify(step) : '{"action":"click","label":"맞춰 두기","x":400,"y":320,"effect":"none","left":"저장"}';
      watch?.(text);
      return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: text } }] };
    },
  });
  asked.look = 0;
  const b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, picture("AQID", goal)] };
  const one = (await e.chat(b)).choices[0].message;
  b.messages.at(-1).content.splice(1);
  b.messages.push(one, { role: "tool", tool_call_id: one.tool_calls[0].id, content: "The screen changed." }, picture("BAUG", "next"));
  const two = (await e.chat(b)).choices[0].message;
  e.close();
  return { asked: asked.length, step: JSON.parse(two.tool_calls[0].function.arguments).steps[0], rows };
}
const box = (pick) => ({ action: "click", label: "오전 6시", x: 400, y: 360, effect: "none", ...(pick ? { then: "> " + pick } : {}), left: pick ? "오전 7시 고르고 맞춰 두기" : "깨우는 시간을 정하고 맞춰 두기" });
const HOURS = ["오전 5시", "오전 6시", "오전 7시", "오전 8시"];
test("the known entry of the opened list is taken at once", async () => {
  const r = await run(box("오전 7시"), HOURS);
  assert.equal(r.asked, 1);
  assert.deepEqual([r.step.action, r.step.x, r.step.y], ["click", 402, 438]);
  assert.equal(r.rows.at(-1).then, true);
});
test("without the exact words the model is asked as always", async () => {
  // Nothing was named, it is not there, it stands there twice, or two entries fit.
  for (const [pick, list] of [["", HOURS], ["오전 9시", HOURS], ["오전 7시", ["오전 7시", "오전 7시", "오전 8시"]], ["7시", ["오전 7시", "정오", "오후 7시"]], ["오전 7시", []]]) {
    const r = await run(box(pick), list);
    assert.equal(r.asked, 2, pick + " in " + list);
    assert.equal(r.step.y, 320);
  }
});
test("an entry in other words is taken where only one can be meant", async () => {
  const r = await run(box("7시"), HOURS);
  assert.deepEqual([r.asked, r.step.y], [1, 438]);
  // The very words stand there once. A longer entry beside it is another one.
  const s = await run(box("오전 7시"), ["오전 7시", "오전 7시 30분", "오전 8시"]);
  assert.deepEqual([s.asked, s.step.y], [1, 390]);
});
test("a day alone in a calendar and an entry with an effect stay with the model", async () => {
  assert.equal((await run(box("17"), Array.from({ length: 12 }, (_, i) => String(i + 10)))).asked, 2);
  assert.equal((await run(box("모두 삭제"), ["새로 만들기", "모두 삭제", "이름 바꾸기"], "목록을 열어 줘.")).asked, 2);
});
const chain = require("../core/chain.cjs"),
  { parse } = require("../core/decision.cjs");
test("a row of parts is read, and what cannot be read ends it", () => {
  assert.deepEqual(chain.read("> 많이 | 280,290 아니요 > 예 | (330, 340) 이름 = 홍길동 | 300,390 문자 받기"), [
    { entry: "많이", opened: true },
    { x: 280, y: 290, words: "아니요", entry: "예" },
    { x: 330, y: 340, words: "이름", text: "홍길동" },
    { x: 300, y: 390, words: "문자 받기" },
  ]);
  assert.equal(chain.read("280,290 아니요 | 저장 누르기 | 300,390 문자").length, 1);
  assert.equal(chain.read("저장 누르기").length, 0);
  assert.equal(chain.read("280,1290 아니요").length, 0);
  assert.equal(parse('{"action":"scroll","x":5,"y":5,"dy":300,"effect":"none"}').summary.then, undefined);
});
const screen = (rows) => rows.map(([v, y, x = 200]) => ({ v, x, y, w: 60, h: 20 }));
const ROWS = [["거실", 200], ["부엌", 240], ["안방", 280], ["현관", 320]];
const world = (items) => ({ items, context: {}, sent: [] });
const did = { outcome: "changed", size: "some", action: "click", before: "거실", after: "거실" };
test("the next part waits for a trace, for its page and for its own place", () => {
  const p = world(screen(ROWS)), last = { left: "불 끄기", then: "600,240 부엌 | 600,320 현관" };
  last.queue = chain.plan(p, last);
  const on = chain.next(p, [did], last);
  assert.deepEqual(on.step, { action: "click", effect: "none", left: "불 끄기", label: "부엌", x: 600, y: 240 });
  assert.equal(on.rest.length, 1);
  assert.equal(chain.next(p, [{ ...did, outcome: "none" }], last), null);
  assert.equal(chain.next(p, [{ ...did, size: "page" }], last), null);
  assert.equal(chain.next({ ...p, cover: {} }, [did], last), null);
  // A line that came in above moves everything down by the same amount.
  assert.equal(chain.next(world([...screen([["바꿨습니다", 180]]), ...screen(ROWS.map(([v, y]) => [v, y + 30]))]), [did], last).step.y, 270);
  // Another page, or places that no longer fit together.
  assert.equal(chain.next(world(screen([["소식", 200], ["사진", 240]])), [did], last), null);
});
test("a form of four boxes needs one answer of the model", async () => {
  const form = { items: [["크기", 200], ["보통", 240, 280], ["얼음", 270], ["아니요", 290, 280], ["이름", 320], ["문자 알림", 390, 330], ["저장", 440, 300]] };
  const sees = (list, n) => { const items = screen(list), g = Buffer.alloc(2 + 180 * 101, 200); g[0] = 180; g[1] = 101; g.fill(20, 2, 2 + 30 * n); return { text: Promise.resolve({ words: items.map((o) => o.v).join("\n"), targets: [], items }), grid: Promise.resolve(g) }; };
  const put = (o) => form.items.map(([v, y, x]) => [o[v] || v, y, x]);
  const views = [put({}), [...put({}), ["적게", 262, 282], ["많이", 284, 282]], put({ 보통: "많이" }), [...put({ 보통: "많이" }), ["예", 312, 282], ["아주 많이", 334, 282]], put({ 보통: "많이", 아니요: "예" }), [...put({ 보통: "많이", 아니요: "예" }), ["홍길동", 341, 330]], [...put({ 보통: "많이", 아니요: "예", "문자 알림": "문자 알림 ✓" }), ["홍길동", 341, 330]]];
  let look = 0, asked = 0;
  const e = engine({
    look: () => sees(views[look], 4 + 3 * look++),
    infer: async (b, signal, mark, watch) => {
      const text = asked++ ? '{"action":"result","text":"모두 골랐습니다."}' : '{"action":"click","label":"보통","x":280,"y":240,"effect":"none","then":"> 많이 | 280,290 아니요 > 예 | 330,340 이름 = 홍길동 | 330,390 문자 알림","left":"저장 누르기"}';
      watch?.(text);
      return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: text } }] };
    },
  });
  const b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, picture("AQID", "크기는 많이, 얼음 넣고, 이름은 홍길동, 문자도 받게 골라 줘.")] };
  const did = [];
  for (const data of ["BAUG", "BAUH", "BAUI", "BAUJ", "BAUK", "BAUL"]) {
    const m = (await e.chat(b)).choices[0].message;
    assert(m.tool_calls, did.join(" / ") + " then: " + m.content);
    did.push(JSON.parse(m.tool_calls[0].function.arguments).steps.map((s) => [s.action, s.x ?? s.text, s.y].filter((x) => x !== undefined).join(" ")).join("+"));
    b.messages.at(-1).content.splice(1);
    b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: "The screen changed. The screen changed." }, picture(data, "next"));
  }
  assert.deepEqual(did, ["click 280 240", "click 282 284", "click 280 290", "click 282 312", "click 330 340+type 홍길동", "click 330 390"]);
  assert.equal(asked, 1);
  await e.chat(b);
  assert(asked > 1);
  e.close();
});
test("what sends or keeps the form is left to the model", async () => {
  const { sendsOff } = require("../core/progress.cjs");
  const g = (n) => { const b = Buffer.alloc(2 + 180 * 101, 200); b[0] = 180; b[1] = 101; return b.fill(20, 2, 2 + 30 * n); };
  const sent = [{ action: "fill", x: 330, y: 340, text: "홍길동", submit: false, effect: "none", frame: "a", grid: g(4), whole: "주문서 쓰기\\n이름을 적으세요", feedbackInfo: { confirmed: true }, feedback: "The screen changed. The screen changed." }];
  const p = { sent, frame: "b", grid: g(8), whole: "주문서 쓰기\\n홍길동 적음", context: { goal: "주문해 줘" }, items: [] };
  for (const label of ["저장", "주문하기", "빌리기"]) assert(sendsOff(p, { action: "click", label, x: 300, y: 440, effect: "none" }), label);
  assert(!sendsOff(p, { action: "click", label: "얼음", x: 280, y: 290, effect: "none" }));
});
test("the box of the step named once more with its entry means the entry of the list it opens", () => {
  const p = { items: [{ v: "시각", x: 170, y: 210, w: 30 }, { v: "오전 10시", x: 289, y: 211, w: 40 }, { v: "동물", x: 170, y: 256, w: 30 }, { v: "개", x: 276, y: 256, w: 10 }] };
  const row = chain.plan(p, { action: "click", x: 289, y: 211, then: "289,211 오전 10시 > 오후 4시 | 276,256 개 > 토끼" });
  assert.deepEqual(row[0], { entry: "오후 4시", opened: true });
  assert.equal(row[1].entry, "토끼");
  // Another box first stays another box.
  assert.equal(chain.plan(p, { action: "click", x: 289, y: 211, then: "276,256 개 > 토끼" })[0].x, 276);
});
test("a box that is written down with its name is opened by the words that stand in it", () => {
  const it = (v, x, y, w = 40) => ({ v, x, y, w, h: 12 }),
    items = [it("양", 164, 211, 12), it("한 되, 열 명 ,", 292, 211, 70), it("싸는 종이", 176, 257), it("흰색 ,", 280, 256)],
    p = { items, context: { goal: "x" }, sent: [] },
    acts = [{ action: "click", outcome: "changed", size: "part", before: { whole: "" }, after: { whole: "" }, x: 1, y: 1 }],
    go = (then) => chain.next(p, acts, { queue: chain.plan(p, { x: 1, y: 1, then }) })?.step.label;
  assert.equal(go("292,211 양 > 서른 명"), "한 되, 열 명");
  assert.equal(go("292,211 한 되, 열 명 > 서른 명"), "한 되, 열 명");
  // The name of another line, or a plain press, stays as it was written.
  assert.equal(go("292,211 싸는 종이 > 흰색"), "싸는 종이");
  assert.equal(go("292,211 양"), "양");
});
