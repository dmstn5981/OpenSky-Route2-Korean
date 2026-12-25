"use strict";
// The model has written what is left to do. The one entry of the opened list that it names there is taken without asking it again.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const told = require("../core/told.cjs"),
  lists = require("../core/lists.cjs"),
  { MODEL } = require("../core/decision.cjs"),
  { engine } = require("../core/adapter.cjs"),
  { tool } = require("../upstream-0.9.14/app/commands");
const FORM = ["주문하기", "먹을 것", "몇 그릇", "맵기", "주문 넣기"];
// The box stands to the right of its name in the row, and its list opens under it.
function world(list, left, { row = 1, label = "잔치국수", gap = 32 } = {}) {
  const page = FORM.map((v, i) => ({ v, x: 180, y: 160 + 45 * i, w: 40, h: 16 })),
    box = { v: label, x: 290, y: page[row].y, w: 40, h: 16 },
    open = list.map((v, i) => ({ v, x: 290, y: box.y + 34 + gap * i, w: 40, h: 16 })),
    text = (l) => l.map((o) => o.v).join("\n");
  const last = { action: "click", label, x: 290, y: box.y, left };
  return [{ items: [...page, box, ...open], sent: [last] }, [{ ...last, index: 0, outcome: "changed", size: "some", before: { whole: text([...page, box]) }, after: { whole: text([...page, box, ...open]) } }], last];
}
const pick = (...a) => told.entry(...world(...a))?.v || "";
const MEALS = ["잔치국수", "비빔국수", "들깨국수", "만두"];
test("the entry that is named to be taken is taken", () => {
  assert.equal(pick(MEALS, "비빔국수 선택 후 몇 그릇 2, 덜 맵게로 바꾸고 주문 넣기"), "비빔국수");
  assert.equal(pick(MEALS, "비빔국수 두 그릇 덜 맵게 주문하기"), "비빔국수");
  assert.equal(pick(["안 맵게", "덜 맵게", "보통", "맵게"], "비빔국수 두 그릇, 덜 맵게, 가져가기로 설정하고 주문 넣기", { row: 3, label: "보통" }), "덜 맵게");
  assert.equal(pick(["1월 18일 (월)", "1월 19일 (화)", "1월 20일 (수)"], "날짜 1월 20일(모레), 기간 이틀 설정 후 빌리기", { label: "1월 17일 (일)" }), "1월 20일 (수)");
  assert.equal(pick(["아무 데나", "창가", "통로 쪽"], "먹을 것 창가 먹을 것 선택 후 맡기", { label: "아무 데나" }), "창가");
});
test("a list of two repeats what the box shows, and is a list all the same", () => {
  assert.equal(pick(["배달", "가져가기"], "가져가기로 바꾸고 주문 넣기", { row: 3, label: "배달" }), "가져가기");
  const [p, acts, last] = world(["배달", "가져가기"], "가져가기 선택", { row: 3, label: "배달" });
  assert.deepEqual(lists.open(p, acts).map((o) => o.y), [329, 361]);
  assert.equal(lists.entry(p, acts, "가져가기").y, 361);
  // A counter in a basket: another row shows the same number now.
  const [q, more, step] = world(["11,000원", "1개"], "장조림 1개로 줄이고 총액 확인", { row: 3, label: "1개" });
  const minus = { ...more[0], label: "−" };
  assert.deepEqual(lists.open({ ...q, items: q.items.map((o) => (o.v === "1개" ? { ...o, x: 340 } : o)) }, [{ ...minus, before: { whole: more[0].before.whole + "\n9,000원" } }]).map((o) => o.v), []);
  assert.equal(step.action, "click");
  // One word more on the page is no list.
  assert.deepEqual(lists.open(...world(["가져가기"], "", { row: 3, label: "배달" })), []);
  assert.equal(last.label, "배달");
});
test("an amount belongs to the box that was opened", () => {
  const N = ["2", "3", "4"];
  assert.equal(pick(N, "두 그릇, 3시간으로 설정하고 주문 넣기", { row: 2, label: "1" }), "2");
  assert.equal(pick(N, "그릇 수 3, 맵기 덜 맵게로 변경", { row: 2, label: "1" }), "3");
  assert.equal(pick(N, "드롭다운에서 4 선택 후 담기", { row: 2, label: "1" }), "4");
  assert.equal(pick(["1개", "2개", "3개"], "세 개로 바꾸고 담기", { label: "1개" }), "3개");
  // Two numbers fit, or only a number of something else is there.
  assert.equal(pick(N, "2그릇, 아니면 3그릇으로 설정", { row: 2, label: "1" }), "");
  assert.equal(pick(N, "3시간 뒤에 오는 것으로 하고 주문 넣기", { row: 2, label: "1" }), "");
});
test("an hour without its half of the day is taken where only one fits", () => {
  const H = ["오전 6시", "오전 7시", "오전 8시"];
  assert.equal(pick(H, "시간 7시로 변경, 소리를 라디오로 변경", { label: "오전 5시" }), "오전 7시");
  assert.equal(pick(["오전 8시", "정오", "오후 6시", "오후 8시"], "저녁 6시 선택 후 저장", { label: "오전 9시" }), "오후 6시");
  assert.equal(pick(["오전 7시", "오후 7시"], "7시로 변경", { label: "정오" }), "");
  assert.equal(pick(H, "저녁 7시로 변경", { label: "오전 5시" }), "");
});
test("at any doubt the model looks", () => {
  for (const [list, left, o] of [
    [MEALS, "비빔국수에 고기가 들어가는지 확인"],
    [MEALS, "비빔국수 말고 다른 국수 선택"],
    [MEALS, "비빔국수, 만두 중에 싼 것 선택"],
    [MEALS, "비빔국수 선택됨. 몇 그릇을 정하고 주문 넣기"],
    [MEALS, "산비빔국수 선택"],
    [MEALS, "국수를 고르고 주문 넣기"],
    [["비빔국수 (마감)", "들깨국수"], "비빔국수 (마감) 선택 후 주문 넣기"],
    // It stands in the box already.
    [["잔치국수", "비빔국수"], "잔치국수 선택 후 주문 넣기"],
    // A calendar with its head, and values of one row.
    [["2027년", "3월", "29", "30", "31"], "3월 선택 후 이름 남기기", { label: "날짜를 고르세요" }],
    [["3개", "13,500원"], "3개로 늘린 뒤 확인", { label: "+", gap: 0 }],
    // The boxes of another form, each with its arrow.
    [["비빔국수 ,", "1 ,", "보통 ,"], "비빔국수 선택 후 주문 넣기"],
  ])
    assert.equal(pick(list, left, o), "", left);
  const [p, acts, last] = world(MEALS, "비빔국수 선택");
  for (const change of [{ cover: "x" }, { detail: {} }, { readOnly: true }]) assert.equal(told.entry({ ...p, ...change }, acts, last), null);
  // Another page came, and more than a list's worth of lines went away.
  assert.equal(told.entry(p, [{ ...acts[0], before: { whole: "하나\n둘째\n셋째\n넷째\n다섯째\n여섯째\n일곱째\n여덟째\n아홉째" } }], last), null);
  assert.equal(told.entry(p, [...acts, { action: "fill", outcome: "changed", before: acts[0].after, after: acts[0].after }], last), null);
});
const picture = (data, text) => ({ role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: "data:image/jpeg;base64," + data } }] });
async function run(left, list) {
  const [p] = world(list, left),
    seen = (items, n) => {
      const g = Buffer.alloc(2 + 180 * 101, 200);
      g[0] = 180;
      g[1] = 101;
      g.fill(20, 2, 2 + 30 * n);
      return { text: Promise.resolve({ words: items.map((o) => o.v).join("\n"), targets: [], items }), grid: Promise.resolve(g) };
    },
    views = [seen(p.items.slice(0, FORM.length + 1), 4), seen(p.items, 20)],
    asked = [], rows = [];
  let look = 0;
  const e = engine({
    meter: (r) => rows.push(r),
    look: () => views[Math.min(look++, 1)],
    infer: async (b, signal, mark, watch) => {
      asked.push(b);
      const text = asked.length === 1 ? JSON.stringify({ action: "click", label: "잔치국수", x: 290, y: 205, effect: "none", left }) : '{"action":"click","label":"맵기","x":180,"y":295,"effect":"none","left":"주문 넣기"}';
      watch?.(text);
      return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: text } }] };
    },
  });
  const b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, picture("AQID", "비빔국수 주문해 줘.")] };
  const one = (await e.chat(b)).choices[0].message;
  b.messages.at(-1).content.splice(1);
  b.messages.push(one, { role: "tool", tool_call_id: one.tool_calls[0].id, content: "The screen changed." }, picture("BAUG", "next"));
  const two = (await e.chat(b)).choices[0].message;
  e.close();
  return { asked: asked.length, step: JSON.parse(two.tool_calls[0].function.arguments).steps[0], told: !!rows.at(-1).told };
}
test("the whole way: one answer of the model, two presses", async () => {
  const r = await run("비빔국수 선택 후 주문 넣기", MEALS);
  assert.deepEqual([r.asked, r.told, r.step.action, r.step.x, r.step.y], [1, true, "click", 290, 271]);
});
test("what deletes or sends is never taken this way", async () => {
  const r = await run("모두 삭제 선택 후 확인", ["새로 만들기", "모두 삭제", "이름 바꾸기"]);
  assert.deepEqual([r.asked, r.told], [2, false]);
});
