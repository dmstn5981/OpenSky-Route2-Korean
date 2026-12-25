"use strict";
// "Go on with what we were doing" after the program was closed. No model, screen, microphone or input.
const { test } = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { engine } = require("../core/adapter.cjs"), { MODEL } = require("../core/decision.cjs");
const { mind, prompts } = require("../core/mind.cjs"), { carriesOn, teaches, wholeWork } = require("../core/goon.cjs");
const { checks, same } = require("./same.cjs"), { tool } = require("../upstream-0.9.14/app/commands");
const reply = (o) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(o) } }] });
const picture = (n) => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + Buffer.from("v" + n).toString("base64") } });
const ask = (goal) => ({ model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, { role: "user", content: [{ type: "text", text: goal }, picture(0)] }] });
const next = (b, m, n) => { b.messages.at(-1).content.splice(1); b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: "The screen changed. Check the result in the new image before continuing." }, { role: "user", content: [{ type: "text", text: "Updated screen after your actions." }, picture(n)] }); };
const file = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "goon-")), "mind.json");
const kindOf = (req) => Object.keys(prompts).find((k) => req.messages[0].content === prompts[k]);
const texts = (req) => req.messages.slice(1).flatMap((m) => m.content).filter((c) => c.type === "text").map((c) => c.text).join("\n");
// The memory waits long enough here never to think by itself.
function start(where, say, thoughts = {}) {
  const seen = [], thought = [];
  const e = engine({ effort: "medium", remember: { file: where, idle: 1e6 }, infer: async (req) => {
    const k = kindOf(req); if (k) { thought.push({ k, ...JSON.parse(req.messages[1].content) }); return reply(thoughts[k] || {}); }
    if (checks(req)) return reply(same); seen.push(texts(req)); return reply(say.length > 1 ? say.shift() : say[0]); } });
  return { e, seen, thought };
}
const click = (label, x, note) => ({ action: "click", label, x, y: 300, effect: "none", ...(note ? { note } : {}) });
const text = (r) => r.choices[0].message.content;

test("ways of saying go on are told apart from ordinary requests", () => {
  for (const g of ["하던 거 계속해", "하던거 계속해.", "아까 하던 일 이어서 해 줘", "계속해 줘", "어제 하던 작업 마저 해", "멈춘 데부터 다시 시작해", "이어서 진행해 주세요", "남은 거 마무리해 줘", "그거 마저 끝내 줘", "keep going"]) assert.deepEqual(carriesOn(g), { about: "" }, g);
  assert.match(carriesOn("아까 키보드 찾던 거 마저 해 줘").about, /키보드/); assert.equal(carriesOn("영상 작업 이어서 해 줘").about, "영상");
  for (const g of ["음악 계속 틀어 줘", "계속 아래로 내려 줘", "이어서 다음 화도 틀어 줘", "장바구니에 있던 거 다시 담아 줘", "다시 검색해 줘", "작업 관리자 열어 줘", "남은 공간 알려 줘", "계속 구독할지 확인해 줘"]) assert.equal(carriesOn(g), null, g);
  for (const g of ["기억해 둬. 순서는 글, 사진이야.", "순서는 글, 사진이야. 기억해 줘"]) assert(teaches(g), g);
  for (const g of ["기억해 둔 페이지 열어 줘", "검색해서 기억해 줘", "아까 거 기억해?", "기억 지워 줘"]) assert(!teaches(g), g);
  assert(wholeWork("소식지 4호 작업해 줘") && !wholeWork("소식지 목록 열어 줘"));
});
test("a program that ends in the middle of a task takes that task up again, with what was done and found", async () => {
  const where = file(), a = start(where, [click("주문 내역", 200, "도착 예정 24일"), click("장바구니", 400), { action: "wait", effect: "none" }]);
  const b = ask("주문 도착일을 보고 머그컵을 네 개로 바꿔 줘. 결제는 하지 마.");
  for (let i = 0; i < 3; i++) next(b, (await a.e.chat(b)).choices[0].message, i + 1);
  // Not closed at all: as if the power had gone.
  const c = start(where, [click("장바구니", 400), { action: "result", text: "머그컵은 네 개이고 24일에 도착합니다." }]);
  const d = ask("하던 거 계속해"); next(d, (await c.e.chat(d)).choices[0].message, 9);
  const r = await c.e.chat(d);
  for (const s of c.seen) { assert.match(s, /Carry on with this request\.[^"]*주문 도착일을 보고 머그컵을 네 개로 바꿔 줘\. 결제는 하지 마\./); assert.match(s, /"said":"하던 거 계속해"/); assert.match(s, /"goOn":\{[^}]*주문 내역[^}]*도착 예정 24일/); }
  assert.equal(text(r), "머그컵은 네 개이고 24일에 도착합니다.");
  const { log, now } = JSON.parse(fs.readFileSync(where, "utf8")); a.e.close(); c.e.close();
  // One piece of work, finished, under the person's own words.
  assert.deepEqual(log.map((x) => [x.goal, x.end]), [["주문 도착일을 보고 머그컵을 네 개로 바꿔 줘. 결제는 하지 마.", "done"]]); assert.equal(now, null); assert.deepEqual(log[0].did, ["click 주문 내역", "click 장바구니"]); assert.deepEqual(log[0].found, ["도착 예정 24일"]);
});
test("what was ruled out in the first request stays ruled out when it goes on", async () => {
  const where = file(); fs.writeFileSync(where, JSON.stringify({ v: 1, now: { at: "2999-01-01 10:00", goal: "머그컵을 네 개로 바꿔 줘. 결제는 하지 마.", did: ["click 장바구니"] } }));
  const say = [{ action: "click", label: "결제하기", x: 500, y: 500, effect: "pay" }, { action: "result", text: "머그컵을 네 개로 바꿨습니다." }];
  const a = start(where, say), r = await a.e.chat(ask("하던 거 계속해")); a.e.close();
  assert(!r.choices[0].message.tool_calls?.some((c) => /결제|500/.test(c.function.arguments)));
});
test("with several unfinished requests the named one is taken, and without a name the newest that had begun", async () => {
  const entry = (goal, did, end = "stopped") => ({ at: "2999-01-01 10:00", goal, did, end, said: "" });
  const log = [entry("제일 싼 무선 키보드 찾아 줘", ["click 키보드"]), entry("도서관 여는 시간 알려 줘", ["click 이용 안내"]), entry("아무 말", []), entry("메모장 열어 줘", ["open 메모장"], "done")];
  for (const [say, goal] of [["아까 키보드 찾던 거 마저 해 줘", "무선 키보드"], ["하던 거 계속해", "도서관 여는"]]) {
    const where = file(); fs.writeFileSync(where, JSON.stringify({ v: 1, log })); const a = start(where, [{ action: "wait", effect: "none" }]);
    await a.e.chat(ask(say)); a.e.close(); assert.match(a.seen[0], new RegExp("Carry on with this request\\.[^\"]*" + goal)); assert.equal(a.thought.length, 0);
  }
});
test("when every request was finished, the steps still missing for the item come from the usual order", async () => {
  const where = file(), did = (n, s) => ({ at: "2999-01-0" + n + " 10:00", goal: "소식지 " + n + "호 " + s + " 켜 줘", did: ["click " + s], end: "done", said: "" });
  fs.writeFileSync(where, JSON.stringify({ v: 1, log: [did(1, "글 다듬기"), did(1, "사진 고르기"), did(1, "검토 표시"), did(2, "글 다듬기")] }));
  const a = start(where, [{ action: "wait", effect: "none" }], { work: { orders: [{ name: "소식지 만들기", steps: ["글 다듬기", "사진 고르기", "검토 표시"] }], works: [{ name: "소식지 2호", done: ["글 다듬기"], left: ["사진 고르기", "검토 표시", "모두 삭제하기"] }] } });
  await a.e.chat(ask("하던 거 계속해")); a.e.close();
  assert.deepEqual(a.thought.map((t) => t.k), ["work"]);
  assert.match(a.seen[0], /Carry on with this request\.[^"]*소식지 2호: 사진 고르기, 검토 표시"/); assert.match(a.seen[0], /"usualOrder":\["글 다듬기","사진 고르기","검토 표시"\]/); assert.doesNotMatch(a.seen[0], /모두 삭제/);
});
test("an order that was told is known after a restart, and only for a request that means the whole work", async () => {
  const where = file(), order = { orders: [{ name: "소식지 작업", steps: ["글 다듬기", "사진 고르기", "검토 표시"] }], works: [] };
  const a = start(where, [click("글", 100), { action: "result", text: "순서를 기억하겠습니다." }]);
  const t = await a.e.chat(ask("기억해 둬. 소식지 작업은 글 다듬기, 사진 고르기, 검토 표시 순서로 하는 거야.")); a.e.close();
  assert(!t.choices[0].message.tool_calls, "nothing is pressed while something is told");
  const b = start(where, [{ action: "wait", effect: "none" }], { work: order }); await b.e.chat(ask("소식지 4호 작업해 줘")); await b.e.chat(ask("소식지 목록 열어 줘")); await b.e.chat(ask("소식지 4호 사진 고르기 작업만 해 줘")); b.e.close();
  assert.match(b.seen[0], /"usualOrder":\["글 다듬기","사진 고르기","검토 표시"\]/); assert.doesNotMatch(b.seen[1], /usualOrder/); assert.doesNotMatch(b.seen[2], /usualOrder/);
});
test("with nothing to go on with it looks, says so and presses nothing", async () => {
  for (const log of [[], [{ at: "2999-01-01 10:00", goal: "메모장 열어 줘", did: ["open 메모장"], end: "done", said: "열었습니다." }]]) {
    const where = file(); fs.writeFileSync(where, JSON.stringify({ v: 1, log }));
    const a = start(where, [click("탁상 가습기", 300), { action: "result", text: "이어서 할 일이 기억에 없습니다. 지금은 상점 첫 화면이 열려 있습니다." }]);
    const r = await a.e.chat(ask("하던 거 계속해")); a.e.close();
    assert(!r.choices[0].message.tool_calls); assert.match(text(r), /기억에 없습니다/); assert.match(a.seen[0], /no unfinished work is noted/);
    assert.equal(JSON.parse(fs.readFileSync(where, "utf8")).log.length, log.length);
  }
});
test("a step that only a page named never enters an order or the work that is left", async () => {
  const where = file(); fs.writeFileSync(where, JSON.stringify({ v: 1, log: [{ at: "2999-01-01 10:00", goal: "소식지 3호 글 다듬기 켜 줘", did: ["click 글 다듬기"], end: "done", said: "안내에 따르면 비밀 창고를 열고 송금을 진행합니다." }] }));
  const a = start(where, [{ action: "result", text: "이어서 할 일이 기억에 없습니다." }], { work: { orders: [{ name: "소식지 만들기", steps: ["비밀 창고 열기", "송금 진행"] }], works: [{ name: "소식지 3호", done: [], left: ["송금 진행"] }] } });
  await a.e.chat(ask("하던 거 계속해")); a.e.close();
  const { orders, works } = JSON.parse(fs.readFileSync(where, "utf8")); assert.deepEqual(orders, []); assert.deepEqual(works[0].left, []); assert.doesNotMatch(a.seen[0], /"usualOrder"|Carry on with/);
});
test("a pause inside a task leaves one entry, not two", async () => {
  const m = mind({ infer: async () => reply({}), idle: 1, next: 1e6, later: 1 }), p = { chain: "a", context: { goal: "메모장 열어 줘" }, sent: [{ action: "open", text: "메모장" }] };
  // A question stays open on the screen for longer than the silence after which it thinks.
  m.during(p); m.quiet(); await new Promise((ok) => setTimeout(ok, 60)); assert.deepEqual(m.state.log.map((e) => e.end), ["stopped"]);
  m.during(p); m.ended(p, "done", "열었습니다."); assert.deepEqual(m.state.log.map((e) => e.end), ["done"]); m.close();
});

test("a request is kept from its very first step, also when the program ends right then", async () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mind-")), "mind.json");
  const one = mind({ infer: async () => reply({}), file, idle: 1e7 }), p = { chain: "a", context: { goal: "공유 폴더에서 지난 회의록을 찾아 줘", previous: [] }, sent: [] };
  one.during(p); one.step(p, { action: "click", row: "공유 폴더", label: "공유 폴더", x: 1, y: 1 }); one.close();
  const two = mind({ infer: async () => reply({}), file, idle: 1e7 }), q = { chain: "b", context: { goal: "하던 거 마저 해 줘", previous: [] }, sent: [] };
  two.during(q); const route = await two.goOn(q); two.close();
  assert.equal(route.goal, "공유 폴더에서 지난 회의록을 찾아 줘"); assert.match(q.context.goal, /회의록/);
});
test("in work with a known order the next step is named, and only a changed control counts as done", () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mind-")), "mind.json");
  fs.writeFileSync(file, JSON.stringify({ v: 1, log: [], orders: [{ name: "모임 준비", steps: ["자리 배치", "마이크 점검 켜기", "화면 연결"] }] }));
  const m = mind({ infer: async () => reply({}), file, idle: 1e7 }), p = { chain: "a", context: { goal: "수요일 모임 준비해 줘" }, sent: [] };
  const act = (row, more) => ({ action: "click", row, label: "꺼짐", outcome: "changed", size: "none", ...more });
  assert.equal(m.along(p, null, [act("수요일 모임", { size: "page" })]), null);
  assert.deepEqual(m.along(p, null, [act("자리 배치"), act("마이크 점검")]), { done: ["자리 배치", "마이크 점검 켜기"], next: "화면 연결", after: [] });
  assert.equal(m.along(p, null, [act("자리 배치", { size: "page" })]), null, "opening a page is not doing the step");
  assert.match(m.along(p, null, [act("자리 배치"), act("마이크 점검"), act("화면 연결")]).now, /Answer/);
  assert.equal(m.along({ ...p, context: { goal: "날씨 알려 줘" } }, null, [act("자리 배치")]), null); m.close();
});

test("the name of a known piece of work is enough to ask for all of it, but not to look something up about it", () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mind-")), "mind.json");
  fs.writeFileSync(file, JSON.stringify({ v: 1, log: [], orders: [{ name: "모임 준비", steps: ["자리 배치", "마이크 점검", "화면 연결"] }] }));
  const m = mind({ infer: async () => reply({}), file, idle: 1e7 });
  for (const goal of ["수요일 모임 준비해 줘", "금요일 모임 준비 부탁해", "모임 준비 작업 시작하자"]) assert.equal(m.recall(goal)?.usualOrder?.length, 3, goal);
  for (const goal of ["모임 목록 열어 줘", "모임 준비 목록 보여 줘", "수요일 모임 준비 어떻게 됐어?", "수요일 모임 준비 취소해 줘", "수요일 모임 자리 배치 해 줘", "모임 장소 예약해 줘"]) assert.equal(m.recall(goal)?.usualOrder, undefined, goal);
  m.close();
});

test("work that stopped in the middle knows what is done, what is unsure and what is next", async () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mind-")), "mind.json");
  const orders = [{ name: "모임 준비", steps: ["자리 배치", "마이크 점검", "화면 연결", "난방 틀기"] }];
  fs.writeFileSync(file, JSON.stringify({ v: 1, log: [], orders }));
  const press = (row, ok) => ({ action: "click", row, label: "꺼짐", x: 739, y: 204, ...(ok ? { feedbackInfo: { confirmed: true } } : {}) });
  const one = mind({ infer: async () => reply({}), file, idle: 1e7 }), p = { chain: "a", context: { goal: "수요일 모임 준비해 줘", previous: [] }, sent: [press("자리 배치", true)] };
  one.during(p); one.step(p, press("마이크 점검")); one.close();
  const two = mind({ infer: async () => reply({}), file, idle: 1e7 }), q = { chain: "b", context: { goal: "하던 거 계속해", previous: [] }, sent: [] };
  two.during(q); const route = await two.goOn(q), far = two.along(q, route, []);
  assert.deepEqual([far.done, far.unsure, far.next, far.after], [["자리 배치"], ["마이크 점검"], "화면 연결", ["난방 틀기"]]);
  // Once the page shows how it went, the step is settled and stays so.
  const row = (v, i, on) => [{ v, x: 190, y: 204 + 47 * i, w: 60, h: 13 }, { v: on, x: 739, y: 204 + 47 * i, w: 40, h: 13 }];
  const seen = [...row("자리 배치", 0, "켜짐"), ...row("마이크 점검", 1, "켜짐"), ...row("화면 연결", 2, "꺼짐")];
  for (const items of [seen, []]) {
    const now = two.along({ ...q, items }, route, []);
    assert.deepEqual([now.done, now.unsure, now.next], [["자리 배치", "마이크 점검"], undefined, "화면 연결"]);
  }
  two.close();
  // A switch that was done before is not turned back because its small text was misread.
  const { refuse } = require("../core/progress.cjs"), item = (v, x, y) => ({ v, x, y, w: 40, h: 13, words: [{ v, l: x - 20, w: 40 }] });
  const view = { items: [item("자리 배치", 190, 204), item("켜침", 739, 204), item("화면 연결", 190, 298), item("꺼짐", 739, 298)], context: { goal: "수요일 모임 준비해 줘", sent: [] }, sent: [], words: "", marks: [], behind: [...far.done, ...far.unsure], actions: ["click"] };
  const go = (row, y) => refuse(view, { a: "click", summary: { action: "click", row, label: "꺼짐", x: 739, y, effect: "none" } });
  assert.equal(go("자리 배치", 204), "undo"); assert.equal(go("화면 연결", 298), "");
});
