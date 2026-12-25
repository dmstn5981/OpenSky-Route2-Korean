"use strict";
// These replies are counted. The short look before the check has its own test.
process.env.LAB_LONG_CHECK = "1";
// The new stop rules, checked against the app's own guard. No model, screen,
// port or input. Pictures are small brightness grids made here.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { engine } = require("../core/adapter.cjs");
const { MODEL } = require("../core/decision.cjs");
const { risk } = require("../core/entry.cjs");
const { reasons, other, LONG, plainly, message } = require("../core/asks.cjs");
const { checks, same } = require("./same.cjs");
const packaged = require("../upstream-0.9.14/app/commands").tool;
// The app adds close-ups to the list when the picture allows them.
const tool = structuredClone(packaged);
tool.parameters.properties.steps.items.properties.action.enum.push("zoom");
const { Guard } = require("../keyboard0914/app/controls/guard");
const OK =
  "The screen changed. Check the result in the new image before continuing.";
const NEAR =
  "No visible change near the click. Inspect the new image for effects elsewhere. Do not repeat the click or assume it worked.";
const NONE =
  "No visible change. Inspect the next image. Do not repeat this input or assume it worked.";
// share: how much of the picture differs from the plain one.
const grid = (share = 0, seed = 0) => {
  const g = Buffer.alloc(2 + 180 * 101, 200);
  g[0] = 180;
  g[1] = 101;
  for (let i = 0; i < share * 18180; i++) g[2 + ((i * 7 + seed) % 18180)] = 90;
  return g;
};
const url = (n) =>
  "data:image/jpeg;base64," + Buffer.from("view-" + n).toString("base64");
const click = (label, x, y, more = {}) => ({
  action: "click",
  label,
  x,
  y,
  effect: "none",
  ...more,
});
const fill = (text, more = {}) => ({
  action: "fill",
  label: "검색",
  x: 500,
  y: 60,
  text,
  submit: true,
  effect: "none",
  ...more,
});
// rounds: what is on screen, what the model says (one or several tries) and
// what the app reports after an input.
async function play(rounds, { goal = "끝까지 찾아 줘", text = true } = {}) {
  const sent = [],
    asked = [],
    meters = [];
  let i = 0,
    k = 0,
    reads = 0;
  const e = engine({
    effort: "medium",
    meter: (r) => meters.push(r),
    look: () => {
      reads++;
      const r = rounds[i];
      return {
        grid: Promise.resolve(r.grid || null),
        text: Promise.resolve(
          text && r.words
            ? { words: r.words, focus: r.words, targets: r.targets || [], rows: [] }
            : "",
        ),
      };
    },
    infer: async (req) => {
      if (checks(req))
        return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(same) } }] };
      asked.push(JSON.parse(req.messages[1].content[1].text));
      const say = [].concat(rounds[i].say);
      const o = say[Math.min(k++, say.length - 1)];
      return {
        choices: [
          {
            finish_reason: "stop",
            message: { role: "assistant", content: JSON.stringify(o) },
          },
        ],
      };
    },
  });
  const messages = [
    { role: "system", content: "policy" },
    {
      role: "user",
      content: [
        { type: "text", text: goal },
        { type: "image_url", image_url: { url: url(rounds[0].at ?? 0) } },
      ],
    },
  ];
  let answer = "";
  try {
    for (i = 0; i < rounds.length; i++) {
      k = 0;
      const m = (
        await e.chat({
          model: MODEL,
          tools: [{ type: "function", function: tool }],
          messages,
        })
      ).choices[0].message;
      if (!m.tool_calls) {
        answer = m.content;
        break;
      }
      const { steps } = JSON.parse(m.tool_calls[0].function.arguments);
      sent.push(steps[0].action === "wait" ? "wait" : steps);
      if (!rounds[i + 1]) break;
      messages.at(-1).content.splice(1);
      messages.push(
        m,
        {
          role: "tool",
          tool_call_id: m.tool_calls[0].id,
          content: steps[0].action === "wait" ? "Executed" : rounds[i].report,
        },
        {
          role: "user",
          content: [
            { type: "text", text: "Updated screen after your actions." },
            { type: "image_url", image_url: { url: url(rounds[i + 1].at ?? i + 1) } },
          ],
        },
      );
    }
  } finally {
    e.close();
  }
  return { sent, asked, meters, answer, reads };
}
for (const text of [true, false])
  test("turning pages with one button is never held back, text readable: " + text, async () => {
    const rounds = [0, 1, 2, 3, 4].map((n) => ({
      grid: grid(0.05, n * 2000),
      words: "자료 목록\n자료 " + n + "가 안내\n이전 다음",
      say: click("다음", 900, 900),
      report: OK,
    }));
    const r = await play(rounds, { text });
    assert.equal(r.sent.length, 5);
    assert.equal(r.asked.length, 5);
    assert(!r.sent.includes("wait"));
  });
test("pressing a switch again on the same page is questioned, and done only when confirmed", async () => {
  const start = { grid: grid(), say: click("도구 표시", 700, 350), report: OK };
  const same = { grid: grid(0.003), report: OK };
  const undo = await play([
    start,
    { ...same, say: [click("도구 표시", 700, 350), { action: "result", text: "도구 표시를 켰고 화면에 표시되어 있습니다." }] },
  ]);
  assert.equal(undo.sent.length, 1);
  assert.match(undo.answer, /켰고/);
  assert.match(undo.asked[2].refused[0].why, /may undo/);
  const more = await play([
    { ...start, say: click("수량 더하기", 700, 350) },
    { ...same, say: [click("수량 더하기", 700, 350), click("수량 더하기", 700, 350, { again: true })] },
    { grid: grid(0.004), say: click("수량 더하기", 700, 350), report: OK },
  ]);
  assert.equal(more.sent.length, 3);
  // Once confirmed, the same button is not questioned every time.
  assert.equal(more.asked.length, 4);
});
test("a self-declared repeat without a question gives no permission", async () => {
  const r = await play([
    { grid: grid(), say: click("켜기", 700, 350, { again: true }), report: OK },
    { grid: grid(0.003), say: click("켜기", 700, 350, { again: true }), report: OK },
  ]);
  assert.equal(r.asked.length, 3);
});
test("a switch that changed but is still named by its old word is looked at closely, not pressed", async () => {
  const off = (row) => click("꺼짐", 739, 350, { row });
  const r = await play([
    { grid: grid(), say: off("마이크 점검"), report: OK },
    { grid: grid(0.003), say: off("마이크 점검"), report: OK },
  ]);
  // The corner of a close-up whose middle is the switch.
  assert.deepEqual([r.sent[1][0].action, r.sent[1][0].x, r.sent[1][0].y], ["zoom", 739 - 250, 350 - 250]);
  // The closer look costs no second question.
  assert.equal(r.asked.length, 2);
  assert.deepEqual(r.meters[1].refused, ["look_closer"]);
});
test("a different control after a refusal keeps the task going", async () => {
  const r = await play([
    { grid: grid(), say: click("목록", 300, 300), report: NONE },
    { grid: grid(), say: [click("목록", 300, 300), click("전체 보기", 600, 300)], report: OK },
    { grid: grid(0.1), say: { action: "result", text: "전체 목록이 화면에 열려 있습니다." } },
  ]);
  assert.equal(r.sent.length, 2);
  assert.match(r.answer, /열려/);
  assert.deepEqual(r.meters[1].refused, ["same_control"]);
});
test("a refused text leads to another text, not to the end of the task", async () => {
  const r = await play([
    { grid: grid(), say: [fill("https://a.example/x?y=1"), fill("자료 이름")], report: OK },
  ]);
  assert.equal(r.sent[0][1].text, "자료 이름");
  assert.deepEqual(r.meters[0].refused, ["address"]);
});
const inputs = (r) => r.sent.filter((s) => s !== "wait");
test("a question to the person is never the end: the model decides and goes on", async () => {
  const r = await play([
    { grid: grid(), say: [{ action: "result", text: "두 가지가 있습니다. 어느 쪽을 열까요?" }, click("첫 번째", 300, 300)], report: OK },
    { grid: grid(0.1), say: [{ action: "blocked", text: "원하는 날짜를 말씀해 주세요." }, click("오늘", 500, 300)], report: OK },
    { grid: grid(0.1, 5000), say: { action: "result", text: "오늘 자료를 열었습니다. 첫 번째 항목으로 보았습니다." } },
  ]);
  assert.equal(inputs(r).length, 2);
  assert.match(r.answer, /열었습니다/);
  assert.deepEqual(r.meters.map((m) => m.refused?.[0]), ["asks_person", "gave_up", "check"]);
});
test("giving up early brings up the ways that are left, the real end is a report", async () => {
  const give = { action: "blocked", text: "목록에 없습니다." };
  const r = await play([
    { grid: grid(), say: [give, { action: "scroll", dy: 450, effect: "none" }], report: OK },
    { grid: grid(0.1), say: [give, click("다른 분류", 200, 300)], report: OK },
    ...Array(4).fill({ grid: grid(0.1, 5000), say: give, report: OK }),
  ]);
  assert.equal(inputs(r).length, 2);
  assert(r.asked[1].untried.some((w) => /scroll down/.test(w)));
  assert(!r.asked[3].untried.some((w) => /scroll down/.test(w)) || r.asked[3].sent.length);
  // The model's own words, not a list of counts.
  assert.match(r.answer, /^끝내지 못했습니다\. 목록에 없습니다\./);
  assert.doesNotMatch(r.answer, /지금까지 한 일|\d번/);
  assert.doesNotMatch(r.answer, /[?？]|주세요|까요/);
});
test("a wall only the person can pass ends the task on the second statement", async () => {
  const wall = { action: "blocked", needs: "person", text: "이 사이트의 로그인이 필요합니다." };
  const r = await play([{ grid: grid(), say: wall, report: OK }]);
  assert.equal(r.asked.length, 2);
  assert.match(r.answer, /로그인이 필요합니다/);
});
test("a request that wants a question first gets one", async () => {
  const r = await play(
    [{ grid: grid(), say: { action: "blocked", text: "두 부서에 같은 이름이 있습니다. 어느 부서인가요?" } }],
    { goal: "같은 이름이 있으면 부서를 먼저 물어봐. 자료를 열어 줘." },
  );
  assert.equal(r.asked.length, 1);
  assert.match(r.answer, /어느 부서인가요/);
});
test("a slow or failing model reply does not drop the task", async () => {
  for (const fail of ["offline", "timeout", "cut"]) {
    let n = 0;
    const e = engine({
      effort: "medium",
      look: () => ({ grid: Promise.resolve(grid()), text: Promise.resolve("") }),
      infer: async () => {
        if (++n <= (fail === "cut" ? 2 : 1)) {
          if (fail === "offline") throw Error("socket");
          if (fail === "timeout") throw new DOMException("late", "TimeoutError");
          return { choices: [{ finish_reason: "length", message: { role: "assistant", content: "{" } }] };
        }
        return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(click("목록", 300, 300)) } }] };
      },
    });
    const messages = [{ role: "user", content: [{ type: "text", text: "목록 열어 줘" }, { type: "image_url", image_url: { url: url(1) } }] }];
    const ask = async () => (await e.chat({ model: MODEL, tools: [{ type: "function", function: tool }], messages })).choices[0].message;
    try {
      const m = await ask();
      assert.equal(JSON.parse(m.tool_calls[0].function.arguments).steps[0].action, "wait", fail);
      messages.at(-1).content.splice(1);
      messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: "Executed" }, { role: "user", content: [{ type: "text", text: "Updated screen after your actions." }, { type: "image_url", image_url: { url: url(2) } }] });
      assert.equal(JSON.parse((await ask()).tool_calls[0].function.arguments).steps[0].action, "click", fail);
    } finally {
      e.close();
    }
  }
});
test("a long task is not cut off by the age of its own record", async () => {
  const real = Date.now;
  let skew = 0;
  Date.now = () => real() + skew;
  try {
    const rounds = Array.from({ length: 17 }, (_, n) => ({
      grid: grid(0.05, n * 1000),
      say: click("항목" + n, 100 + n * 45, 200 + (n % 5) * 120),
      get report() { skew += 40000; return OK; },
    }));
    assert.equal((await play(rounds)).sent.length, 17);
  } finally {
    Date.now = real;
  }
});
test("the same refused input leads to three fresh looks and then to a report", async () => {
  const stuck = { grid: grid(), say: click("목록", 300, 300), report: NONE };
  const r = await play(Array(9).fill(stuck));
  assert.deepEqual(r.sent.slice(1), ["wait", "wait", "wait"]);
  // And one last thought about the whole request, which can start nothing.
  assert.equal(r.asked.length, 1 + 3 + 2 + 2 + 2 + 1);
  assert.match(r.answer, /끝내지 못했습니다/);
});
test("different inputs without a visible effect are no reason to give up before the sixth", async () => {
  const at = (n) => ({ grid: grid(), say: click("버튼" + n, 100 + n * 120, 300), report: NONE });
  const r = await play([0, 1, 2, 3, 4, 5, 6].map(at));
  assert.equal(r.sent.length, 6);
  assert.match(r.answer, /여섯 번 연속으로/);
  assert.doesNotMatch(r.answer, /[?？]|주세요|까요/);
  // The model is warned from the second one on.
  assert.match(r.asked[2].caution, /certain to react/);
});
test("an input the app held back is no failed try, so the same control stays possible", async () => {
  const HELD = "Input was withheld. Nothing ran, because that part of the screen changed before the input arrived. Decide again on the new picture.";
  const r = await play([
    { grid: grid(), say: click("다음", 300, 300), report: HELD },
    { grid: grid(0.004), say: click("다음", 300, 300), report: OK },
    { grid: grid(0.1), say: { action: "result", text: "다음 화면이 열려 있습니다." } },
  ]);
  assert.equal(r.sent.length, 2);
  assert.equal(r.asked.length, 3);
  assert.match(r.answer, /열려/);
});
test("a scroll always carries its own place, never the person's pointer", async () => {
  const r = await play([
    { grid: grid(), say: { action: "scroll", dy: 450, effect: "none" }, report: OK },
    { grid: grid(0.1), say: { action: "scroll", x: 200, y: 640, dy: -300, effect: "none" }, report: OK },
    { grid: grid(), say: { action: "result", text: "목록을 확인했습니다." } },
  ]);
  assert.deepEqual(r.sent.map(([s]) => [s.x, s.y, s.dy]), [[500, 560, 1081], [200, 640, -300]]);
});
test("a click that changed another part of the page is not counted as a failure", async () => {
  const at = (n) => ({
    grid: grid(0.004, n * 900),
    say: click("조건" + n, 100 + n * 150, 300),
    report: NEAR,
  });
  const r = await play([at(0), at(1), at(2), at(3), at(4)]);
  assert.equal(r.sent.length, 5);
  assert.equal(r.asked.length, 5);
});
test("a success claim after an input without effect is questioned, then passed on as unconfirmed", async () => {
  const r = await play([
    { grid: grid(), say: click("적용", 300, 300), report: NONE },
    { grid: grid(), say: { action: "result", text: "적용했습니다." } },
  ]);
  assert.equal(r.asked.length, 3);
  assert.match(r.answer, /^끝났는지 확인하지 못했습니다/);
});
test("consequences are sent at most once and exclusions are never lifted by asking again", async () => {
  const twice = await play([
    { grid: grid(), say: click("보내기", 300, 300, { effect: "send" }), report: OK },
    { grid: grid(0.1), say: click("보내기", 800, 700, { effect: "send", again: true }), report: OK },
  ], { goal: "이 글을 보내 줘" });
  assert.equal(inputs(twice).length, 1);
  assert(twice.sent.slice(1).every((x) => x === "wait"));
  const no = await play([
    { grid: grid(), say: [click("삭제", 300, 300, { effect: "delete" }), click("삭제", 300, 300, { effect: "delete", again: true })], report: OK },
  ], { goal: "내용만 보고 삭제하지 마" });
  assert.deepEqual(inputs(no), []);
  // After a careful refusal the next idea may not carry a consequence either.
  const slide = await play([
    { grid: grid(), say: [click("삭제", 300, 300, { effect: "delete" }), click("보내기", 800, 300, { effect: "send" })], report: OK },
  ], { goal: "내용만 보고 삭제하지 마" });
  assert.deepEqual(inputs(slide), []);
});
test("a close-up point is compared at its real place on the full screen", async () => {
  const r = await play([
    { grid: grid(), say: click("작은 버튼", 300, 300), report: NONE },
    { grid: grid(), say: { action: "zoom", x: 300, y: 300, effect: "none" }, report: "Read only. No input sent." },
    { at: "crop", grid: grid(0.5), say: [click("작은 버튼", 500, 500), click("옆 버튼", 900, 500)], report: OK },
  ]);
  // The crop starts at 50,50 and is half the screen, so 500,500 is 300,300.
  assert.deepEqual(r.meters[2].refused, ["same_control"]);
  assert.equal(r.sent[2][0].x, 900);
});
test("late text still counts for the check of consequences", async () => {
  let give;
  const e = engine({
    effort: "medium",
    look: () => ({ grid: Promise.resolve(grid()), text: new Promise((ok) => (give = ok)) }),
    infer: async () => {
      give({ words: "주문 확인\n결제하기", focus: "주문 확인", targets: [["결제하기", 300, 300]], rows: [] });
      return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(click("다음", 300, 300)) } }] };
    },
  });
  try {
    const r = await e.chat({
      model: MODEL,
      tools: [{ type: "function", function: tool }],
      messages: [{ role: "user", content: [{ type: "text", text: "주문을 진행해 줘" }, { type: "image_url", image_url: { url: url(1) } }] }],
    });
    const { steps } = JSON.parse(r.choices[0].message.tool_calls[0].function.arguments);
    assert.equal(steps[0].effect, "pay");
  } finally {
    e.close();
  }
});
test("nothing the rules let through is ended by the app's own repeat check", async () => {
  // The app's real guard, with a screen that reacts as each case says.
  for (const [name, reacts, second, allowed] of [
    ["same button after a visible change", true, { x: 400, y: 500 }, true],
    ["same button after no change", false, { x: 400, y: 500 }, false],
    ["other button after no change", false, { x: 800, y: 500 }, true],
  ]) {
    const g = new Guard({
      access: { close() {}, run: async () => true },
      inFront: () => "app", clicks: () => 0, strokes: () => 0,
      front: () => ({ id: "app" }), bounds: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
      patchMatches: (a, b) => a === b, read: async () => "f", delay: async () => {},
      reviewMode: () => "matters", approve: async () => true,
    });
    await g.observe("f0");
    // State the guard keeps after an input, as in its settle step.
    const first = { action: "click", x: 400, y: 500 };
    g.retry = reacts ? null : first;
    g.stalled = reacts ? [] : [{ attempt: first, point: first, action: "click", direction: 0 }];
    let ended = "";
    try { await g.before({ action: "click", effect: "none", ...second }, () => {}); }
    catch (e) { ended = e.message; }
    assert.equal(/no visible effect/.test(ended), !allowed, name + ": " + ended);
    const r = await play([
      { grid: grid(), say: click("가", first.x, first.y), report: reacts ? OK : NONE },
      { grid: grid(reacts ? 0.1 : 0), say: click(second.x === first.x ? "가" : "나", second.x, second.y), report: OK },
    ]);
    assert.equal(r.sent.filter((s) => s !== "wait").length === 2, allowed, name);
  }
});
test("ordinary search words pass, addresses and commands are told apart", () => {
  for (const s of ["유튜브", "youtube", "오전 10:30 기차", "node.js 강의", "서울 -> 부산", "A|B 테스트", "#가을 여행", "R&B 명곡", "AT&T 주가", "사과; 배 가격", "iPhone 15 > iPhone 14 차이", "3.5mm 이어폰", "C++ 강의", "비율 16:9", "$100 환율", "50% 할인", "youtube.com", "www.naver.com", "https://example.org", "한글.kr", "예약사이트.com 후기"])
    assert.equal(risk(s), "", s);
  for (const s of ["https://a.example/x?y=1", "a.example/login", "ａ．example/login", "a.example:8080", "192.168.0.1", "localhost:3000", "file:///x", "ftp://a.example"])
    assert.equal(risk(s), "address", s);
  for (const s of ["cmd /c text", "powershell", "node -e", "foo | bar", "a;b", "something.exe", "javascript:alert(1)", "ms-settings:display", "rm -rf x", "shutdown /s", "=SUM(A1:A3)", "C:\\Windows", "\\\\server\\x", "a && b", "echo x > out.txt", "%TEMP%", "$(id)", "`id`", "<script>", "../x", "@foo", "-x"])
    assert.equal(risk(s), "command", s);
});
test("no message about a stopped task is short enough to look finished", () => {
  for (const k of [...Object.keys(reasons), ...Object.keys(other)]) {
    const v = message(k);
    assert([...v].length >= LONG, k);
    // A report, never a request or a question to the person.
    assert.doesNotMatch(v, /[?？]|까요|주세요|주시면|주십시오/, k);
  }
  assert([...plainly("끝내지 못했습니다. 창이 가려졌습니다.")].length >= LONG);
});
