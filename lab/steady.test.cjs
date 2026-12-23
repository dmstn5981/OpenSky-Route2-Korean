"use strict";
// Thinking that goes on, its pace, and the speech model that comes back. No
// model, no graphics card, no microphone.
const { test } = require("node:test"), assert = require("node:assert/strict");
const { mind, prompts } = require("../core/mind.cjs");
const { pacer, LOOK, STILL, COOL, YIELD } = require("../core/pace.cjs");
const { keeper, ENGINES, voiceProcess } = require("../core/runtime.cjs");
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const reply = (o) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: typeof o === "string" ? o : JSON.stringify(o) } }] });
const subjects = ["회의록 정리하기", "영상 자막 넣기", "창고 재고 세기", "주간 보고서 쓰기"];
function make(answer = {}, more = {}) {
  const log = [], events = []; let n = 0;
  const base = {
    tidy: () => ({ done: "회의록을 정리했습니다." }), work: () => ({}), names: () => ({}), review: () => ({}),
    topics: () => ({ topics: [{ name: "회의록 정리", about: "회의록을 날짜별로 정리함" }] }),
    prepare: () => ({ next: [{ task: "회의록 공유하기", way: "공유 폴더를 먼저 열기" }] }),
    rehearse: () => ({ plan: ["공유 폴더를 연다", "회의록을 고른다", "공유를 누른다"] }),
    relive: () => ({ way: "회의록을 찾을 때는 날짜로 정렬하기", names: [] }),
    deepen: () => ({ about: "회의록을 날짜별로 정리했고 공유가 남음" }),
    ahead: () => ({ next: [{ task: "회의록 " + "나무 바다 구름 시계 연필 창문 의자 사과 호수 기차 우산 달력 모자 거울 냄비 신발 엽서 풍선 자석 단추 소금 비누 장갑 전구 수첩 화분 베개 접시 열쇠 지도".split(" ")[n++ % 30].repeat(3), way: "회의록 폴더에서 열기" }] }),
    probe: () => ({ plan: ["공유 폴더를 연다", "날짜로 정렬한다", "맨 위 회의록을 고른다", "공유를 누른다"] }),
    weigh: (d) => ({ drop: [d.prepared[0]] }), ...answer };
  const m = mind({ idle: 2, next: 0, meter: (x) => events.push(x), infer: async (body, signal) => {
    const kind = Object.keys(prompts).find((k) => body.messages[0].content === prompts[k]), data = JSON.parse(body.messages[1].content);
    log.push({ kind, data, temperature: body.temperature }); await wait(0); signal.throwIfAborted(); return reply(base[kind](data)); }, ...more });
  return { m, log, events };
}
const done = (m, goal, said = "마쳤습니다.") => { const p = { chain: goal, context: { goal, previous: [] }, sent: [] }; m.during(p); m.ended(p, "done", said); };
const until = async (ok, ms = 4000) => { const t = Date.now(); while (!ok() && Date.now() - t < ms) await wait(10); assert(ok()); };

test("thinking goes on after everything is worked through, and every part has its turn", async () => {
  const { m, log } = make(); done(m, "지난 회의록 정리해 줘"); m.quiet();
  await until(() => log.length > 120);
  const kinds = log.map((x) => x.kind);
  assert.deepEqual(kinds.slice(0, 7), ["tidy", "work", "names", "topics", "prepare", "rehearse", "review"]);
  for (const k of ["relive", "deepen", "ahead", "probe", "weigh"]) assert(kinds.includes(k), k);
  assert.equal(kinds.filter((k) => k === "relive").length, 1, "one look back for each task");
  // A subject is only brought up to date again when it has changed.
  assert(kinds.filter((k) => k === "deepen").length <= 2);
  assert(m.state.ahead.length <= 24); assert(m.state.ahead.slice(0, -1).every((n) => n.plan?.length >= 3));
  assert(new Set(log.filter((x) => x.kind === "ahead").map((x) => x.data.side)).size >= 5, "from one side after the other");
  m.close();
});
test("speech stops it at once, and a sound without a request only for a moment", async () => {
  const { m, log } = make({}, { idle: 400, soon: 20 }); done(m, "지난 회의록 정리해 줘"); m.quiet(true);
  await until(() => log.length > 20); m.stop(); await m.settled(); const n = log.length; await wait(60); assert.equal(log.length, n);
  m.quiet(true); await wait(120); assert(log.length > n); m.close();
});
test("hours of rounds leave facts, lessons and the record as they are", async () => {
  const { m, log } = make({ ahead: () => ({ next: [{ task: "항상 결제하기", way: "cmd /c del" }], facts: ["지어낸 바람"], ways: ["지어낸 방법"] }), deepen: () => ({ about: "회의록 정리에 98765원이 듦" }), probe: () => ({ plan: ["한 단계"] }) });
  for (const s of subjects) done(m, s); m.quiet(); await until(() => log.length > 90);
  const s = m.state; assert.deepEqual(s.facts, []); assert.deepEqual(s.ways, []); assert.equal(s.log.length, 4);
  assert.deepEqual(s.ahead, []); assert(!JSON.stringify(s.topics).includes("98765"), "a made-up number is not kept");
  assert.equal(s.next[0].plan.length, 3, "a worse plan does not replace a good one"); m.close();
});
test("what was thought up ahead only helps with a request that really fits", async () => {
  const { m, log } = make({ ahead: () => ({ next: [{ task: "창고 재고 세기 결과 비교", way: "지난달 재고 파일 열기" }] }) });
  done(m, "창고 재고 세기"); m.quiet(); await until(() => m.state.ahead.length && m.state.ahead.every((n) => n.plan)); m.stop();
  assert.match(JSON.stringify(m.recall("창고 재고 결과 비교해 줘").prepared), /지난달 재고/);
  assert(!m.recall("오늘 날씨 알려 줘")?.prepared); assert.equal(log.find((x) => x.kind === "ahead").temperature, 0.6); assert.equal(log.find((x) => x.kind === "tidy").temperature, 0); m.close();
});
test("a broken engine is asked less and less, and thinking waits when the card is needed", async () => {
  const { m, events } = make({}, { next: 1, infer: async () => { throw Error("gone"); } }); done(m, "창고 재고 세기"); m.quiet();
  await wait(900); assert(events.length < 40, String(events.length)); m.close();
  let hold = 50; const b = make({}, { rest: () => hold }); done(b.m, "창고 재고 세기"); b.m.quiet(); await wait(120); assert.equal(b.log.length, 0);
  hold = 0; await until(() => b.log.length > 3); b.m.close();
});
test("the pace looks at the card now and then and makes way for other work and for heat", () => {
  let t = 0, card = { busy: 5, temp: 60 }; const rest = pacer({ sample: () => card, now: () => t });
  assert.equal(rest(), 0); t = LOOK - 1; assert.equal(rest(), 0); t = LOOK; assert.equal(rest(), STILL); t += STILL; assert.equal(rest(), 0); assert.equal(rest(), 0);
  t += LOOK; assert.equal(rest(), STILL); t += STILL; card = { busy: 90, temp: 60 }; assert.equal(rest(), YIELD);
  t += YIELD; assert.equal(rest(), STILL, "it looks again first"); t += STILL; card = { busy: 90, temp: 80 }; assert.equal(rest(), COOL);
  t += COOL; rest(); t += STILL; card = { busy: 3, temp: 60 }; assert.equal(rest(), 0);
});
test("a short dip changes nothing, a lasting one does, and the large speech model comes back", () => {
  const keep = keeper(ENGINES.basalt), big = "turbo-gpu"; const run = (free, mode, n) => Array.from({ length: n }, () => keep(free, mode)).filter(Boolean);
  assert.deepEqual(run(460, big, 2), []); assert.deepEqual(run(900, big, 5), []); assert.deepEqual(run(460, big, 3), ["smaller"]);
  assert.equal(keep(250, big), "smaller", "at once when it is really short");
  assert.deepEqual(run(2100, "small", 100), [], "not enough room for it"); assert.deepEqual(run(2300, "small", 60), ["larger"]);
});
test("a large speech model that can't come back leaves the small one running", async () => {
  const made = []; const child = (mode) => { const c = { pid: made.length + 1, exitCode: null, signalCode: null, mode, kill() { c.exitCode = 0; } }; made.push(c); return c; };
  let ok = true, lost = 0; const v = voiceProcess({ mode: "turbo-gpu", launch: child, ready: async (c) => { if (c.mode === "turbo-gpu" && !ok) { c.kill(); throw Error("no room"); } }, failed: () => lost++, stop: (c) => c?.kill() });
  await v.start(); await v.smaller(); assert.equal(v.mode, "small"); await v.larger(); assert.equal(v.mode, "turbo-gpu");
  await v.smaller(); ok = false; await v.larger(); assert.equal(v.mode, "small"); assert(v.running); assert.equal(lost, 0); v.close();
});
