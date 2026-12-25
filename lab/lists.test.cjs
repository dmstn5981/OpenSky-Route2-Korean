"use strict";
// The list of a box: opened, taken from, opened once more to put a wrong choice right. And an amount that counts once.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { refuse, history } = require("../core/progress.cjs"),
  lists = require("../core/lists.cjs"),
  finish = require("../core/finish.cjs");
const PAGE = ["깨우기", "시", "분", "들을 것", "맞춰 두기", "이전 화면으로"],
  HOURS = ["오전 6시", "오전 7시", "오전 8시", "오전 9시"];
const grid = (n) => {
  const g = Buffer.alloc(2 + 180 * 101, 200);
  g[0] = 180;
  g[1] = 101;
  return g.fill(20, 2, 2 + 30 * n);
};
const view = (hour, open) => ({ whole: [...PAGE, hour + " ,", ...(open ? HOURS.map((h) => h) : [])].join("\n"), grid: grid(open ? 20 : 4 + HOURS.indexOf(hour)) });
const press = (label, x, y, v, i) => ({ action: "click", label, x, y, effect: "none", frame: "f" + i, grid: v.grid, whole: v.whole, feedbackInfo: { confirmed: true }, feedback: "The screen changed." });
function world(steps, hour, open) {
  let now = "오전 7시", shown = false;
  const sent = steps.map((s, i) => {
    const v = view(now, shown), row = press(s === "box" ? now : s, 285, s === "box" ? 234 : 290 + 22 * HOURS.indexOf(s), v, i);
    if (s === "box") shown = !shown;
    else (now = s), (shown = false);
    return row;
  });
  const end = view(hour, open);
  return { sent, frame: "end", grid: end.grid, whole: end.whole, context: { goal: "30분만 늦춰 줘." }, asked: [], marks: [], actions: ["click"], items: [{ v: hour + " ,", x: 287, y: 234 }, ...(open ? HOURS.map((h, i) => ({ v: h, x: 283, y: 290 + 22 * i })) : [])] };
}
const box = (label, left) => ({ a: "click", summary: { action: "click", label, x: 287, y: 234, effect: "none", left } });
test("a wrong choice is put right without a question", () => {
  const p = world(["box", "오전 8시"], "오전 8시", false);
  assert.equal(refuse(p, box("오전 8시", "시 목록에서 오전 7시를 고르고 저장")), "");
  // Opening it once more commits nothing, whatever the model says about it.
  assert.equal(refuse(p, box("오전 8시", "오전 8시 고르고 저장")), "");
  // Opened twice and chosen twice: now it is asked.
  assert.notEqual(refuse(world(["box", "오전 8시", "box", "오전 7시"], "오전 7시", false), box("오전 7시", "오전 8시 고르기")), "");
});
test("the entries of an open list are known by their places", () => {
  const p = world(["box"], "오전 7시", true), list = lists.open(p, history(p));
  assert.deepEqual(list.map((o) => o.v), HOURS);
  assert.notEqual(refuse(p, box("오전 7시")), "");
  assert.deepEqual(lists.open({ ...world(["box", "오전 8시"], "오전 8시", false) }, history(world(["box", "오전 8시"], "오전 8시", false))), []);
});
test("an amount is told from a plain value", () => {
  for (const goal of ["아, 30분만 늦춰 줘.", "소리 두 칸 올려 줘", "예약을 하루 앞당겨 줘", "글자를 조금 키워 줘", "3명 더 늘려 줘"]) assert(finish.relative(goal), goal);
  for (const goal of ["내일 아침 7시에 깨워 줘", "제일 싼 빵이 뭐야?", "파일 내려받아 줘", "사진 올려 줘"]) assert(!finish.relative(goal), goal);
});
// Boxes one below the other. The list of the second lies over the third and fourth.
test("a box that lay under a list is pressed for the first time", () => {
  const form = (size, floor, open) => ["값 물어보기", "이사하는 날", "짐", "층", "승강기", "전화", size, floor, ...(open ? ["바 하", "방 두 간", "방 세 간"] : [])].join("\n");
  const one = (label, y, whole, g, i) => ({ action: "click", label, x: 283, y, effect: "none", frame: "g" + i, whole, grid: grid(g), feedbackInfo: { confirmed: true }, feedback: "The screen changed." });
  const sent = [one("방 세 칸", 245, form("방 세 칸", "1층"), 3, 1), one("방 한 칸", 281, form("방 세 칸", "1층", true), 6, 2)];
  const p = { sent, frame: "end", grid: grid(4), whole: form("방 한 칸", "1층"), context: { goal: "원룸 이사 값 물어봐 줘. 3층이야." }, asked: [], marks: [], actions: ["click"], items: [{ v: "1층", x: 279, y: 291, w: 20, h: 14 }] };
  const d = (label) => ({ a: "click", summary: { action: "click", label, x: 279, y: 291, effect: "none" } });
  assert.equal(refuse(p, d("1층")), "");
  assert.notEqual(refuse({ ...p, items: [] }, d("방 한 칸")), "");
});
test("a long way that ended with a yes needs no look at the whole", () => {
  const { due, FAR } = require("../core/wider.cjs");
  const steps = Array.from({ length: FAR + 1 }, (_, i) => ({ action: "click", label: "단추" + i, x: 100 + 40 * i, y: 200, effect: "none", frame: "h" + i, whole: ["머리", "글 " + i, "내용 " + i, "끝 " + i].join("\n"), grid: grid(i + 1), feedbackInfo: { confirmed: true }, feedback: "The screen changed." }));
  const at = (whole) => ({ sent: steps, frame: "end", grid: grid(30), whole, context: { goal: "예약해 줘" }, asked: [], marks: [], items: [], actions: ["click"] });
  assert.equal(due(at("머리\n다른 글\n다른 내용\n다른 끝")), true);
  assert.equal(due(at("머리\n예약을 받았습니다.\n내용\n다른 끝")), false);
});
test("a press that was held back for a whole round is let through once it is wanted again", () => {
  const p = world(["box", "오전 8시"], "오전 8시", false), d = box("시각", "저장");
  assert.equal(refuse(p, d), "pressed");
  const wait = { action: "wait", effect: "none", frame: "end", grid: p.grid, whole: p.whole, feedback: "Waited", asked: { code: "pressed", tried: d.summary, refused: [] } };
  assert.equal(refuse({ ...p, sent: [...p.sent, wait] }, d), "");
  // Another control was asked about.
  assert.equal(refuse({ ...p, sent: [...p.sent, { ...wait, asked: { ...wait.asked, tried: { ...d.summary, label: "분", x: 600, y: 500 } } }] }, d), "pressed");
});
test("a menu that was opened before names its neighbours that never were", () => {
  const { untried, unopened } = finish, bar = [["반찬", 96], ["바구니", 132], ["받는 날", 175], ["물어보기", 216], ["검색어를 입력하세요", 874]].map(([v, x]) => ({ v, x, y: 31, w: 30, h: 14 }));
  const rows = [["콩자반", 200], ["4,500원", 200], ["장조림", 240]].map(([v, y], i) => ({ v, x: i === 1 ? 700 : 171, y, w: 40, h: 14 }));
  const click = (label, x, i) => ({ action: "click", label, x, y: 31, effect: "none", frame: "n" + i, whole: "골목 반찬\n쪽 이름 " + i, grid: grid(3 + 9 * i), feedbackInfo: { confirmed: true }, feedback: "The screen changed." });
  const p = { sent: [click("바구니", 132, 0), click("반찬", 96, 1), click("바구니", 132, 2)], frame: "end", grid: grid(30), whole: "골목 반찬\n바구니 안", context: { goal: "땅콩이 든 게 있어?" }, asked: [], marks: [], items: [...bar, ...rows] };
  const again = { action: "click", label: "반찬", x: 96, y: 31 };
  assert.deepEqual(unopened(p, again), ["받는 날", "물어보기"]);
  assert.match(untried(p, again)[0], /never opened: "받는 날", "물어보기"/);
  assert.deepEqual(unopened(p, { action: "scroll", x: 96, y: 31 }), []);
  assert.deepEqual(unopened({ ...p, items: rows }, again), []);
});
test("words of the page after a press are an answer and no list of choices", () => {
  const form = ["무엇", "언제", "하실 말씀", "이름과 호수", "알리기"],
    v = (more) => ({ whole: [...form, ...more].join("\n"), grid: grid(4 + more.length) }),
    press = (label, more, i) => ({ action: "click", label, x: 180, y: 348, effect: "send", frame: "s" + i, grid: v([]).grid, whole: v([]).whole, feedbackInfo: { confirmed: true }, feedback: "The screen changed." }),
    look = (more) => {
      const end = v(more);
      return { sent: [press("알리기", more, 0)], frame: "end", grid: end.grid, whole: end.whole, context: { goal: "관리실에 말 좀 해 줘." }, asked: [], marks: [], actions: ["click"], items: more.map((t, i) => ({ v: t, x: 200 + i * 20, y: 344 + 6 * i, w: 60, h: 13 })) };
    };
  const said = look(["잘 받았습니다. 이틀 안에 답합니다.", "알리기 크 =~"]);
  assert.deepEqual(lists.open(said, history(said)), []);
  const memo = look(["문 앞에 놓아 주세요.", "경비실에 맡겨 주시길 부탁드립니다.", "직접 받겠습니다"]);
  // A button that hands something in opens no choices, a box does.
  assert.deepEqual(lists.open(memo, history(memo)), []);
  memo.sent[0].effect = "none";
  assert.ok(lists.open(memo, history(memo)).length >= 2);
});
test("a look at the whole is told what the page itself said yes to", () => {
  const { took } = require("../core/progress.cjs"),
    { question } = require("../core/wider.cjs");
  const form = ["Settings", "Language", "Time zone", "Weekly mail", "Save changes"],
    v = (more) => ({ whole: [...form, ...more].join("\n"), grid: grid(4 + 4 * more.length) }),
    a = v(["English"]), b = v(["Espanol", "Deutsch", "日本語"]), c = v(["Changes saved."]);
  const row = (label, w, i, effect = "none") => ({ action: "click", label, x: 200 + i, y: 160 + 60 * i, effect, frame: "l" + i, grid: w.grid, whole: w.whole, feedbackInfo: { confirmed: true }, feedback: "The screen changed." });
  const p = { sent: [row("English", a, 0), row("한국어", b, 1), row("Save changes", v(["한국어"]), 2)], frame: "end", grid: c.grid, whole: c.whole, context: { goal: "한국어로 바꿔 줘." }, asked: [], marks: [], actions: ["click"], items: [] };
  assert.deepEqual(took(p), [{ press: "Save changes", pageSaid: "Changes saved" }]);
  const asked = question(p, { messages: [{}, { content: [{ type: "text", text: "" }] }] }).messages[1].content[0].text;
  assert.match(asked, /takenByThePage/);
  assert.match(asked, /what still looks as before/);
  // Twice the same thought about a change that was taken ends the walk. An
  // answer may always go out, and without the page's yes nothing is settled.
  const twice = { ...p, plan: { nothingNew: true, learned: "x", next: "새로고침", at: 3 } };
  assert.ok(finish.settled(twice));
  assert.ok(!finish.settled({ ...twice, plan: { ...twice.plan, nothingNew: false } }));
  assert.ok(!finish.settled({ ...twice, plan: { ...twice.plan, answer: "바꿨습니다." } }));
  assert.ok(!finish.settled({ ...twice, whole: v(["한국어"]).whole }));
  // "The page is closed on Mondays" after opening a page is no yes to anything.
  const other = { ...p, sent: [row("알아 두기", a, 0)], whole: "월요일에는 쉽니다\n열쇠는 되돌려 주세요\n전화 02-000-0000" };
  assert.deepEqual(took(other), []);
});
test("a page that was just reached is read before the whole request is thought over", () => {
  const { due } = require("../core/wider.cjs");
  const list = { whole: ["지난 표", "전주 보통, 3월 3일", "영수증 보기", "여수 보통, 2월 20일", "시간표", "내 표"].join("\n"), grid: grid(4) },
    bill = { whole: ["영수증", "전주 보통", "2027년 3월 3일", "13,200원 카드", "이전으로", "인쇄"].join("\n"), grid: grid(160) };
  const row = (label, x, i, v, ok) => ({ action: "click", label, x, y: 159 + 20 * i, effect: "none", frame: "r" + i, grid: v.grid, whole: v.whole, left: "영수증 " + i, feedbackInfo: { confirmed: !!ok }, feedback: ok ? "The screen changed." : "No visible change near the click." });
  const at = (end, sent) => ({ sent, frame: "end", grid: end.grid, whole: end.whole, context: { goal: "영수증 띄워 줘." }, asked: [], marks: [], actions: ["click", "wait"], items: [] });
  const misses = [row("영수증 보기", 689, 0, list), row("영수증 보기 칸", 947, 1, list), row("전주", 300, 2, list)];
  assert.ok(due(at(list, misses)), "three presses without any effect");
  assert.ok(!due(at(bill, [...misses, row("전주 보통, 3월 3일", 75, 3, list, true)])), "the fourth opened the page");
});
test("an entry that was taken before may be taken again, a switch still asks", () => {
  const rows = ["무엇", "언제", "하실 말씀", "알리기"], list = ["주차", "청소", "층간 소리", "승강기", "그 밖"],
    v = (what, open, tick) => ({ whole: [...rows, what + " ,", ...(tick ? ["알림 켜짐"] : []), ...(open ? list.map((x) => "- " + x) : [])].join("\n"), grid: grid(open ? 24 : 4 + what.length + (tick ? 9 : 0)) }),
    row = (label, x, y, w, i) => ({ action: "click", label, x, y, effect: "none", frame: "e" + i, grid: w.grid, whole: w.whole, feedbackInfo: { confirmed: true }, feedback: "The screen changed." }),
    end = (w, sent, open) => ({ sent, frame: "end", grid: w.grid, whole: w.whole, context: { goal: "말 좀 해 줘." }, asked: [], marks: [], actions: ["click"], items: open ? list.map((t, i) => ({ v: "- " + t, x: 285, y: 199 + 33 * i, w: 40, h: 13 })) : [] }),
    press = (label, x, y, more = {}) => ({ a: "click", summary: { action: "click", label, x, y, effect: "none", ...more } });
  const once = [row("주차", 280, 164, v("주차"), 0), row("층간 소리", 285, 265, v("주차", true), 1)];
  // The box shows an entry of its own list, so pressing it only opens that list again.
  const box = end(v("층간 소리"), once);
  assert.equal(refuse(box, press("층간 소리", 289, 165)), "");
  assert.equal(refuse(box, press("층간 소리", 289, 165, { effect: "send" })), "pressed");
  // Its list stands open again: the same entry as before is a choice, on the
  // whole screen and in a close-up of it.
  const again = [...once, row("층간 소리", 289, 165, v("층간 소리"), 2)],
    open = end(v("층간 소리", true), again, true);
  assert.equal(refuse(open, press("층간 소리", 285, 265)), "");
  // A switch that was pressed before is no page and no list: it still asks.
  const flip = [row("알림", 500, 300, v("주차"), 0), row("언제", 600, 400, v("주차", false, true), 1)],
    sw = end(v("주차", false, true), flip);
  sw.asked = [{ code: "pressed", tried: press("알림", 500, 300).summary }];
  assert.equal(refuse(sw, press("알림", 500, 300)), "pressed");
});
test("a change the page took but does not show: one new load, then an honest answer, no walking in circles", () => {
  const { loadsAgain } = require("../core/decision.cjs"), { sinceYes, kept } = require("../core/progress.cjs");
  const home = { whole: "Harbor Drive\nFiles\nShared\nTrash\nSettings\nWelcome back", grid: grid(250) },
    set = (word, more = []) => ({ whole: ["Settings", "Language", word, "Time zone", "Weekly mail", "Save changes", ...more].join("\n"), grid: grid(4 + word.length + 4 * more.length) }),
    row = (label, w, i, extra = {}) => ({ action: "click", label, x: 200 + 3 * i, y: 160 + 20 * i, effect: "none", frame: "u" + i, grid: w.grid, whole: w.whole, feedbackInfo: { confirmed: true }, feedback: "The screen changed.", ...extra }),
    at = (w, sent) => ({ sent, frame: "end", grid: w.grid, whole: w.whole, context: { goal: "한국어로 바꿔 줘." }, asked: [], marks: [], actions: ["click", "key"], items: [], windows: [{ id: 1, app: "chrome", title: "Settings - Chrome", front: true, x: 0, y: 0, w: 1000, h: 1000 }] });
  const way = [row("Settings", home, 0), row("English", set("English"), 1), row("한국어", set("English", ["Deutsch", "日本語"]), 2), row("Save changes", set("한국어"), 3), row("이전 화면으로", set("한국어", ["Changes saved."]), 4), row("Settings", home, 5)];
  const p = at(set("한국어"), way);
  assert.equal(sinceYes(p), 2, "home and back, both known");
  assert.ok(kept(p));
  const code = (f) => { try { f(); return ""; } catch (e) { return e.code; } }, load = { a: "key", summary: { action: "key", text: "reload" } };
  assert.equal(code(() => loadsAgain(p, load)), "", "once is what a person does as well");
  const again = { ...p, sent: [...way, { action: "key", text: "reload", frame: "u6", grid: p.grid, whole: p.whole, feedbackInfo: { confirmed: true } }], context: { ...p.context } };
  assert.equal(code(() => loadsAgain(again, load)), "unshown");
  assert.deepEqual(again.context.takenByThePage, [{ press: "Save changes", pageSaid: "Changes saved" }]);
  assert.equal(code(() => loadsAgain({ ...again, unshown: true }, load)), "same_key", "said once");
  // Said before, and nothing new after five steps: the answer is due, and it may say what is not to be seen.
  const long = { ...again, sent: [...again.sent.slice(0, 6), { ...again.sent[6], unshown: true }, row("이전 화면으로", set("한국어"), 7), row("Settings", home, 8)] };
  assert.ok(sinceYes(long) >= 5 && finish.settled(long));
  assert.equal(finish.tooEarly(long, { a: "result", text: "언어를 한국어로 저장했지만, 이 화면에서는 아직 한국어로 바뀐 것을 찾지 못했습니다." }), "");
  // Something new was chosen after the yes: loading would lose it, and the way goes on.
  const more = at(set("한국어", ["London", "New York"]), [...way, row("Seoul", set("한국어"), 6)]);
  assert.equal(sinceYes(more), 0);
  assert.equal(code(() => loadsAgain(more, load)), "not_stuck");
});
