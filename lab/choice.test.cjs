"use strict";
// Nothing in the list says what the request says: the nearest entry is taken, the rest of the row goes on, and the list stays shut.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { MODEL, requestFor, pace } = require("../core/decision.cjs"),
  { engine } = require("../core/adapter.cjs"),
  choice = require("../core/choice.cjs"),
  { tool } = require("../upstream-0.9.14/app/commands");
const picture = (data, text) => ({ role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: "data:image/jpeg;base64," + data } }] });
const at = (v, x, y, w = 60) => ({ v, x, y, w, h: 18 });
const LONG = ["두 시간", "저녁 9시까지", "다음 날 아침까지", "사흘"];
const page = (held, open, seat = "아무 데나") => [at("손님 차 적기", 200, 60), at("차 번호", 180, 200), at("머무는 때", 180, 240), at(held + " ,", 400, 240), at("자리", 180, 400), at(seat + " ,", 400, 400), at("적어 두기", 180, 460), at("이전 화면으로", 180, 520, 90), ...(open || []).map((v, i) => at(v, 402, 270 + 26 * i, 70))];
const view = (items, n) => {
  const g = Buffer.alloc(2 + 180 * 101, 200);
  g[0] = 180;
  g[1] = 101;
  g.fill(20, 2, 2 + 30 * n);
  return { text: Promise.resolve({ words: items.map((o) => o.v).join("\n"), targets: [], items }), grid: Promise.resolve(g) };
};
const reply = (o) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: typeof o === "string" ? o : JSON.stringify(o) } }] });
const textOf = (b) => b.messages.at(-1).content.at(-1).text;
async function play({ views, model, pick, fit = '{"each":"머무는 때: enough","short":""}', still = false, goal = "내일 저녁 여덟 시쯤 친구가 차 갖고 와. 적어 줘.", rounds = 9 }) {
  const asked = [], picks = [], fits = [], steps = [], rows = [];
  let look = 0;
  const e = engine({
    effort: "medium",
    keeps: true,
    meter: (r) => rows.push(r),
    look: () => view(views[Math.min(look, views.length - 1)], still ? 4 + 0 * look++ : 4 + 3 * look++),
    infer: async (b, signal, mark, watch) => {
      const t = textOf(b);
      if (t.includes('"openedList"')) return picks.push(b), reply(pick);
      if (t.includes("The form is about to be sent off")) return fits.push(b), reply(fit);
      asked.push(b);
      const said = JSON.stringify(model(asked.length, t));
      watch?.(said);
      return reply(said);
    },
  });
  const b = { model: MODEL, tools: [{ type: "function", function: tool }], messages: [{ role: "system", content: "policy" }, picture("AQID", goal)] };
  let m;
  for (let i = 0; i < rounds; i++) {
    m = (await e.chat(b)).choices[0].message;
    if (!m.tool_calls) break;
    steps.push(JSON.parse(m.tool_calls[0].function.arguments).steps[0]);
    b.messages.at(-1).content.splice(1);
    b.messages.push(m, { role: "tool", tool_call_id: m.tool_calls[0].id, content: still ? "The screen did not change." : "The screen changed. Check the result in the new image before continuing." }, picture("BAU" + "GHIJKLMNOP"[i], "next"));
  }
  e.close();
  return { asked, picks, fits, steps, rows, answer: m.content };
}
const NEAR = '"8시쯤 와서 9시면 그 안에 든다","n":2,"same":false}'.replace(/^/u, '{"why":');
test("the nearest entry is taken by one short question, and the rest of the row goes on without another", async () => {
  const views = [page("두 시간"), page("두 시간", LONG), page("저녁 9시까지"), page("저녁 9시까지", null, "문 앞"), page("저녁 9시까지", null, "문 앞")];
  const r = await play({
    views, pick: NEAR, rounds: 4,
    model: (n) => (n === 1 ? { action: "click", label: "두 시간", x: 400, y: 240, effect: "none", then: "> 저녁 8시까지 | 400,400 자리", left: "머무는 때와 자리를 고르고 적어 두기" } : { action: "click", label: "적어 두기", x: 180, y: 460, effect: "none", left: "끝났는지 확인" }),
  });
  assert.deepEqual(r.steps.map((s) => [s.x, s.y]).slice(0, 4), [[400, 240], [402, 296], [400, 400], [180, 460]]);
  // One more short look, right before it is sent off: is the stand-in enough?
  assert.deepEqual([r.picks.length, r.asked.length, r.fits.length], [1, 2, 1]);
  assert.match(textOf(r.fits[0]), /"standIns":\{"boxes":\[\{"box":"머무는 때","took":"저녁 9시까지"/u);
  const q = r.picks[0];
  assert.equal(q.chat_template_kwargs.enable_thinking, false);
  assert.match(textOf(q), /"youWanted":"저녁 8시까지"[^]*"2: 저녁 9시까지"/u);
  // The same words in front of the picture as at every step, so nothing of it is read again.
  assert.equal(q.messages[0].content, r.asked[1].messages[0].content);
  assert.equal(r.rows.find((x) => x.picked).picked, "nearest");
  // From here on it is known what the list held.
  assert.match(textOf(r.asked[1]), /"choicesMade":\{"boxes":\[\{"box":"머무는 때","took":"저녁 9시까지","offered":\["두 시간","저녁 9시까지","다음 날 아침까지","사흘"\]/u);
});
test("a list that was read to its end is not opened again for what it does not hold", async () => {
  const views = [page("두 시간"), page("두 시간", LONG), page("저녁 9시까지")];
  const model = (n, t) => (n === 1 ? { action: "click", label: "두 시간", x: 400, y: 240, effect: "none", left: "머무는 때 고르고 적어 두기" } : /"refused"/u.test(t) ? { action: "click", label: "적어 두기", x: 180, y: 460, effect: "none", left: "확인" } : { action: "click", label: "저녁 9시까지", x: 400, y: 240, effect: "none", left: "머무는 때를 저녁 8시로 바꾸고 적어 두기" });
  const r = await play({ views, pick: NEAR, model, rounds: 3 });
  assert.deepEqual(r.steps.map((s) => s.y), [240, 296, 460]);
  assert.match(textOf(r.asked.at(-1)), /opened before in this request/u);
  // Another entry that is there may still be taken instead.
  const other = await play({ views, pick: NEAR, rounds: 3, model: (n) => (n === 1 ? model(1, "") : { action: "click", label: "저녁 9시까지", x: 400, y: 240, effect: "none", left: "머무는 때를 다음 날 아침까지로 바꾸기" }) });
  assert.equal(other.steps[2].y, 240);
});
test("without a clear answer the model looks itself", async () => {
  const views = [page("두 시간"), page("두 시간", LONG)];
  for (const pick of ['{"why":"x","n":0,"same":false}', '{"why":"x","n":9}', "그냥 말", '{"why":"x"}']) {
    const r = await play({ views, pick, rounds: 2, model: (n) => (n === 1 ? { action: "click", label: "두 시간", x: 400, y: 240, effect: "none", left: "머무는 때 고르기" } : { action: "click", label: "사흘", x: 402, y: 348, effect: "none", left: "적어 두기" }) });
    assert.deepEqual([r.steps[1].y, r.asked.length], [348, 2], pick);
  }
});
test("what is closed or can not be taken back is never chosen this way", () => {
  const e = (v, i) => at(v, 402, 270 + 26 * i, 70),
    of = (list) => ({ box: "때", list: list.map(e) });
  assert.equal(choice.taken(of(["오전 10시 마감", "오전 11시"]), { n: 1, same: true }), null);
  assert.equal(choice.taken(of(["오전 10시 마감", "오전 11시"]), { n: 2, same: false }).hit.v, "오전 11시");
  assert.equal(choice.taken(of(["하나"]), { n: 1.5 }), null);
});
test("the rules in front of the picture are the same at every step, also for a close-up or a question", () => {
  const p = { url: "data:image/jpeg;base64,AAAA", sent: [], context: { goal: "이거 뭐야?" } },
    rules = (o, level = "low") => requestFor({ ...p, ...o }, level).messages[0].content;
  assert.equal(rules({ canZoom: true }), rules({ canZoom: false }));
  assert.equal(rules({ canZoom: true }), rules({ canZoom: false, detail: true }));
  assert.equal(rules({ canZoom: true }), rules({ readOnly: true }));
  assert.match(textOf(requestFor({ ...p, readOnly: true }, "low")), /Review only/u);
  assert.match(textOf(requestFor({ ...p, canZoom: false }, "low")), /No zoom/u);
});
test("with both sets of rules at hand a task that runs smoothly again is decided quickly again", () => {
  const go = (sent, both) => pace({ sent, context: { goal: "이용 안내 열어 줘" } }, "medium", both),
    ok = { action: "click" }, bad = { action: "click", asked: { code: "x" } };
  assert.equal(go([bad, ok, ok]), "medium");
  assert.equal(go([bad, ok, ok], true), "low");
  assert.equal(go([ok, bad], true), "medium");
  assert.equal(go([bad, ok], true), "medium");
});
test("an entry that the text reader missed is offered as a hole, read by the model and pressed at its place", async () => {
  const views = [page("두 시간"), page("두 시간", ["두 시간", "저녁 9시까지", "", "사흘"]).filter((o) => o.v), page("다음 날 아침까지")];
  const r = await play({ views, rounds: 2, pick: '{"why":"x","n":3,"entry":"다음 날 아침까지","same":false}', model: () => ({ action: "click", label: "두 시간", x: 400, y: 240, effect: "none", left: "머무는 때 고르기" }) });
  assert.match(textOf(r.picks[0]), /"3: \?\?"/u);
  assert.deepEqual([r.steps[1].x, r.steps[1].y], [402, 322]);
  // A hole nobody could read, and a list with uneven distances, are left to the model.
  const list = (...ys) => ({ list: ys.map((y) => ({ v: "가" + y, x: 400, y, w: 60, h: 14 })) });
  assert.equal(choice.taken({ list: [{ v: "", missed: true, x: 1, y: 1 }] }, { n: 1, entry: "" }), null);
  assert.equal(choice.whole(list(246, 279, 343).list).length, 4);
  assert.equal(choice.whole(list(246, 279, 343).list)[2].y, 311);
  assert.equal(choice.whole(list(246, 279, 312).list).length, 3);
  assert.equal(choice.whole(list(246, 279, 328).list).length, 3);
  assert.equal(choice.whole(list(200, 230, 260, 400).list).length, 4);
});
test("a press on an entry is no press on the settled box that lies under the open list", () => {
  const l = (items) => ({ whole: items.map((o) => o.v).join("\n"), short: "" }),
    two = (time, kind, open = [], y = 0) => [at("맞춤 적기", 200, 60), at("종류", 180, 164), at(kind + " ,", 284, 164), at("때", 180, 303), at(time + " ,", 287, 303), at("적어 두기", 180, 406), at("전화", 180, 351), at("이전 화면으로", 435, 453), ...open.map((v, i) => at(v, 283, y + 32 * i))],
    TIMES = ["아침 8시", "낮 12시", "저녁 6시"], KINDS = ["꿀떡", "인절미", "무지개떡", "약밥"],
    a = two("아침 8시", "꿀떡"), b = two("아침 8시", "꿀떡", TIMES, 330), c = two("저녁 6시", "꿀떡"), d = two("저녁 6시", "꿀떡", KINDS, 200),
    click = (label, x, y, from, to) => ({ action: "click", effect: "none", label, x, y, before: l(from), after: l(to), outcome: "changed", size: "some" }),
    acts = [click("아침 8시", 287, 303, a, b), click("저녁 6시", 283, 394, b, c)],
    p = (items) => ({ items, sent: [], context: { goal: "저녁에 찾을게. 땅콩 없는 걸로 적어 줘." } });
  assert.equal(choice.made(p(c), acts).length, 1);
  assert(choice.again(p(c), acts, { action: "click", x: 285, y: 300, left: "때를 바꾸기" }));
  const open = [...acts, click("꿀떡", 284, 164, c, d)];
  assert.equal(choice.again(p(d), open, { action: "click", label: "약밥", x: 283, y: 296, left: "적어 두기" }), null);
});
test("a press that went beside the words is put right on them, once", async () => {
  // The row was misread, so its name does not help to find it.
  const items = [at("솔방울 떡집", 200, 60), at("떡 부기", 172, 193, 26), at("앟죽떡", 173, 229, 26), at("적어 두면 전화드립니다", 672, 230, 80), at("가계", 168, 265, 18), at("날마다 엽니다", 687, 265, 44)],
    press = (x) => ({ action: "click", label: "맞춤 떡", x, y: 229, effect: "none", left: "적기" });
  const r = await play({ views: [items], still: true, rounds: 3, goal: "인절미 맞춰 줘.", pick: "{}", model: (n) => press(n === 1 ? 152 : 172) });
  assert.deepEqual(r.steps.slice(0, 2).map((s) => [s.action, s.x]), [["click", 152], ["click", 172]]);
  assert(!(r.steps[2]?.action === "click" && r.steps[2].x === 172));
});
test("a list in which nothing is enough is not chosen from, and the next step is told so", async () => {
  const r = await play({
    views: [page("두 시간"), page("두 시간", LONG)], rounds: 3, goal: "친구가 이 주일 동안 차를 세워 둬야 해. 되면 적어 줘.",
    pick: '{"why":"이 주일이 필요한데 가장 긴 것이 사흘","n":4,"entry":"사흘","same":false,"enough":false}',
    model: (n, t) => (n === 1 ? { action: "click", label: "두 시간", x: 400, y: 240, effect: "none", then: "> 이 주일", left: "고르기" } : { action: "result", text: /"nothingEnough"[^]*가장 긴 것이 사흘/u.test(t) ? "이 주일을 세울 수 있는 칸은 없습니다. 가장 긴 것이 사흘입니다." : "모르겠습니다." }),
  });
  assert.deepEqual([r.picks.length, r.steps.length], [1, 1]);
  assert.match(r.answer, /없습니다/u);
});
test("what falls short of what has to be is not sent off", async () => {
  const views = [page("두 시간"), page("두 시간", LONG), page("저녁 9시까지"), page("저녁 9시까지", null, "문 앞"), page("저녁 9시까지", null, "문 앞")],
    r = await play({
      views, pick: NEAR, rounds: 6, goal: "친구가 이 주일 동안 차를 세워 둬야 해. 되면 적어 줘.",
      fit: '{"each":"머무는 때: 이 주일, 저녁 9시까지, short","short":"머무는 때: 이 주일이 필요한데 가장 긴 것이 사흘"}',
      model: (n, t) =>
        n === 1
          ? { action: "click", label: "두 시간", x: 400, y: 240, effect: "none", then: "> 이 주일 | 400,400 자리", left: "고르고 적어 두기" }
          : /가장 긴 것이 사흘/u.test(t)
            ? { action: "result", text: "이 주일을 세울 수 있는 칸은 없습니다. 가장 긴 것이 사흘이라 적어 두지 않았습니다." }
            : { action: "click", label: "세우기 신청", x: 180, y: 460, effect: "send", left: "확인" },
    });
  assert.equal(r.fits.length, 1);
  assert(!r.steps.some((s) => s.y === 460), JSON.stringify(r.steps));
  assert.match(r.answer || "", /없습니다/u);
});
test("headings that fold open are no list of values", async () => {
  const folds = [at("+ 고기가 들어가나요?", 402, 264), at("+ 젓가락도 주나요?", 402, 296), at("+ 얼마나 걸리나요?", 402, 328)],
    r = await play({
      views: [page("두 시간"), [...page("두 시간"), ...folds]], pick: NEAR, rounds: 2, goal: "차 댈 데 있는지 봐 줘.",
      model: (n) => (n === 1 ? { action: "click", label: "두 시간", x: 400, y: 240, effect: "none", left: "자리 찾기" } : { action: "click", label: "문 앞", x: 400, y: 400, effect: "none", left: "자리 찾기" }),
    });
  assert.equal(r.picks.length, 0);
});
