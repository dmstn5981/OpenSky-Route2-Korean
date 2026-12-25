"use strict";
// Rules that only cost time or stood in the way: of 99 second presses that were asked about, the model stayed with 58.
const test = require("node:test"), assert = require("node:assert/strict");
const { refuse, replied, unproven, keeps, history } = require("../core/progress.cjs");
const { explain } = require("../core/asks.cjs");
const chain = require("../core/chain.cjs"), lists = require("../core/lists.cjs"), wider = require("../core/wider.cjs");
const grid = (n) => { const g = Buffer.alloc(2 + 180 * 101, 200); g[0] = 180; g[1] = 101; return g.fill(20, 2, 2 + n); };
const view = (rows, n) => ({ whole: rows.join("\n"), words: rows.join("\n"), grid: grid(n) });
const OK = { feedbackInfo: { confirmed: true }, feedback: "The screen changed. Check the result in the new image before continuing." };
const click = (label, x, y, v, i, more = {}) => ({ action: "click", label, x, y, effect: "none", frame: "r" + i, ...v, ...OK, ...more });
const now = (sent, v, more = {}) => ({ sent, frame: "end", ...v, context: { goal: "3월 산책에 이름 남겨 줘." }, asked: [], marks: [], actions: ["click", "fill"], items: [], ...more });
const want = (label, x, y, more = {}) => ({ a: "click", summary: { action: "click", label, x, y, effect: "none", ...more } });

test("next month goes on month by month, a button that counts nothing is still asked about", () => {
  const days = Array.from({ length: 28 }, (_, i) => String(i + 1)), month = (m, n) => view(["함께 가기", "가는 날", "몇 사람", "이름 남기기", `2027년 ${m}월`, ...days], n);
  const p = now([click("날짜를 고르세요", 300, 165, month(0, 100), 0), click("다음 달", 448, 209, month(1, 300), 1)], month(2, 420));
  assert.equal(refuse(p, want("다음 달", 448, 209)), "");
  const still = now([click("다음 달", 448, 209, month(1, 300), 1)], { ...month(1, 420), whole: month(1, 0).whole + "\n알림" });
  assert.equal(refuse(still, want("다음 달", 448, 209)), "pressed");
  const other = now([click("좋아요", 448, 209, view(["글", "좋아요", "3명"], 300), 1)], view(["글", "좋아요", "4명"], 420));
  assert.equal(refuse(other, want("좋아요", 448, 209)), "pressed");
});
test("the same words may go into a box again when they are to stand there alone", () => {
  const a = view(["쓸 글", "생일 축하합니다", "주문하기"], 100), b = view(["쓸 글", "합니다여든 번째 생신", "주문하기"], 200);
  const fill = (more = {}) => ({ action: "fill", text: "여든 번째 생신", x: 335, y: 247, submit: false, effect: "none", ...more });
  const p = now([{ ...fill(), frame: "f0", ...a, ...OK }], b), d = (more) => ({ a: "fill", summary: fill(more) });
  assert.equal(refuse(p, d()), "typed");
  assert.equal(refuse(p, d({ replace: true })), "");
  const twice = now([{ ...fill({ replace: true }), frame: "f0", ...a, ...OK }], b);
  assert.equal(refuse(twice, d({ replace: true })), "typed", "once is enough");
});
test("words that stand in a box go when the row of the form says what it holds in the end", () => {
  const items = [{ v: "쓸 글", x: 169, y: 247, w: 18, h: 14 }, { v: "생일 축하합니다", x: 294, y: 247, w: 54, h: 13 }, { v: "크기", x: 168, y: 200, w: 14, h: 14 }, { v: "큰 것 ,", x: 281, y: 199, w: 26, h: 17 }];
  const v = view(["크기", "큰 것 ,", "쓸 글", "생일 축하합니다"], 200), sent = [click("크기", 281, 199, view(["크기", "작은 것 ,", "쓸 글", "생일 축하합니다"], 100), 0)];
  const p = now(sent, v, { items }), queue = chain.plan(p, { action: "click", x: 281, y: 199, then: "335,247 쓸 글 = 여든 번째 생신" });
  const step = chain.next(p, history(p), { queue, left: "주문" }).step;
  assert.equal(step.text, "여든 번째 생신"); assert.equal(step.replace, true);
  const empty = now(sent, v, { items: items.filter((i) => i.v !== "생일 축하합니다") });
  assert.equal(chain.next(empty, history(empty), { queue: chain.plan(empty, { action: "click", x: 281, y: 199, then: "335,247 쓸 글 = 여든 번째 생신" }), left: "" }).step.replace, undefined);
});
test("the page's reply to what was handed in is shown as new, also when it was read badly", () => {
  const form = ["불편 알리기", "무엇", "중간 소리 ,", "언제", "밤 ,", "하실 말씀", "못 자고 있습니다. 조치를 부탁드립니다.", "이름과 호수", "알리기"];
  const text = "윗집이 밤마다 쿵쿵거려서 잠을 못 자고 있습니다. 조치를 부탁드립니다.";
  const typed = { action: "fill", text, x: 350, y: 260, submit: false, effect: "none", frame: "t", ...view(form.filter((l) => !l.startsWith("못")), 50), ...OK };
  const send = click("알리기", 177, 349, view(form, 100), 1, { effect: "send" });
  const after = view(form.map((l) => (l.startsWith("못") ? "윗집이 밤마다 퉁퉁거려서 잠을 못 자" : l)).concat("챠 바0k스니다. 이틀 안에 답합니다."), 300);
  const p = now([typed, send], after);
  assert.deepEqual(replied(p), { press: "알리기", newLines: ["챠 바0k스니다. 이틀 안에 답합니다."], yes: false });
  assert.equal(replied(now([typed, send], view([...form, "잘 받았습니다."], 300))).yes, true);
  assert.equal(replied(now([typed, { ...send, meant: "none" }], after)), null, "a word in a menu that only opened a page");
  assert.deepEqual(lists.open(p, history(p)), [], "a reply is no list of choices");
  assert.equal(replied(now([typed, send, { action: "wait", effect: "none", frame: "end", ...after, feedback: "Waited" }], after)).press, "알리기");
  assert.equal(replied(now([typed, { ...send, effect: "none" }], after)), null);
  assert.equal(replied(now([typed, send, click("관리비", 90, 30, after, 2)], view(["관리비", "2월", "81,000원", "3월 2일까지", "내는 곳"], 9000))), null, "something else came after it");
});
test("what went out is never called not sent, and the answer is due", () => {
  const why = explain("consequence").why;
  assert.match(why, /went out earlier/); assert.match(why, /answer now with result/i); assert.doesNotMatch(why, /Nothing was sent/);
  assert.doesNotMatch(require("node:fs").readFileSync(__dirname + "/../core/adapter.cjs", "utf8"), /"Nothing was sent/);
});
test("looking for more signs of a change that the page took does not unsay it", () => {
  const set = (extra, n) => view(["Settings", "Language", "한국어", "Save changes", ...extra], n);
  const saved = click("Save changes", 190, 301, set([], 100), 1), look = { action: "right_click", x: 60, y: 30, effect: "none", frame: "end", ...set(["Changes saved."], 200), feedback: "No visible change near the click." };
  assert.equal(unproven(now([saved, look], set(["Changes saved."], 200))), false);
  assert.equal(unproven(now([look], set([], 200), { frame: "end" })), true);
  assert.equal(unproven(now([saved, { ...look, action: "click", label: "Weekly mail" }], set(["Changes saved."], 200))), true, "a press that did nothing proves nothing");
});
test("a plain fact that the search of the site does not know is given up in time, a list and new facts are not", () => {
  const { searchOver, placesLooked } = require("../core/finish.cjs");
  const at = (n, empty, goal = "차 댈 데 있는지 봐 줘.", note = {}) => {
    const sent = Array.from({ length: n }, (_, i) => ({ ...(i === empty ? { action: "fill", text: "주차", x: 870, y: 31, submit: true, effect: "none" } : { action: "click", label: "메뉴 " + i, x: 100, y: 100, effect: "none" }), ...view(["쪽 " + i, "가".repeat(3 + i)], 700 * (i + 1)), frame: "p" + i, note: note[i], top: { id: 1, title: "쪽" + i }, ...OK, ...(i === empty + 1 ? { emptied: true } : {}) }));
    return now(sent, view(["끝"], 17000), { context: { goal } });
  };
  assert.deepEqual([3, 5, 6, 7, 8].map((n) => searchOver(at(n, 1))), [0, 0, 1, 1, 2]);
  assert.equal(searchOver(at(9, 6)), 2, "most pages were read before the search"); assert.equal(searchOver(at(8, 6)), 0);
  assert.match(placesLooked(at(6, 1)).now, /at most one more way/); assert.match(placesLooked(at(8, 1)).now, /Answer now in result/);
  assert.equal(searchOver(at(8, 1, "제일 싼 방이 어디야?")), 0); assert.equal(searchOver(at(8, 1, "주차 신청해 줘.")), 0); assert.equal(searchOver(at(8, 99)), 0);
  assert.equal(searchOver(at(8, 1, undefined, { 7: "주차장 열두 대, 저녁 여덟 시까지, 한 시간 이천 원" })), 1, "something new came up");
});
test("a menu that was walked through is no form that was filled in", () => {
  const menu = ["먹을 것", "주문하기", "배달 안내", "자주 묻는 말"], page = (...l) => [...menu, ...l];
  const a = view(page("후루룩 국수", "점심에 붐빕니다", "면을 뽑습니다", "예약은 전화로"), 100), b = view(page("몇 시까지 하나요", "포장되나요", "아이 의자 있나요", "쉬는 날은요"), 260), c = view(page("30분쯤 걸립니다", "2,000원을 받습니다", "비 오는 날 늦어요", "먼 곳은 안 됩니다"), 420);
  const p = now([click("자주 묻는 말", 269, 31, a, 0), click("배달 안내", 208, 31, b, 1)], c, { context: { goal: "차 댈 데 있는지 봐 줘." } });
  assert.equal(keeps(p, { action: "click", label: "주문하기", x: 157, y: 31 }), false);
  const f = (size, spicy) => view(["주문하기", "크기", size, "맵기", spicy, "받는 분"], size.length * 40 + spicy.length * 9);
  const q = now([click("작은 것", 280, 200, f("작은 것", "보통"), 0), click("보통", 280, 240, f("큰 것", "보통"), 1)], f("큰 것", "덜 맵게"));
  assert.equal(keeps(q, { action: "click", label: "주문하기", x: 180, y: 300 }), true);
});
test("the look at the whole asks only for what the program cannot tell itself", () => {
  const at = { type: "text", text: "" }, bar = ["먹을 것", "주문하기", "배달 안내", "자주 묻는 말"].map((v, i) => ({ v, x: 100 + 60 * i, y: 31, w: 40, h: 14 }));
  const p = now([click("배달 안내", 220, 31, view(["가", "나나", "다다", "라라"], 100), 0)], view(["마마", "바바", "사사", "아아"], 5000), { items: bar });
  wider.question(p, { messages: [{}, { content: [at] }] });
  assert.match(at.text, /"neverOpened":\["먹을 것","주문하기","자주 묻는 말"\]/);
  for (const gone of ['"finished":', '"cause":', '"unopened":']) assert.ok(!at.text.includes(gone), gone);
  assert.match(at.text, /it holds one thing only: \{"answer"/);
  assert.equal(wider.read(p, JSON.stringify({ answer: "배달은 삼십 분쯤 걸립니다." })).answer, "배달은 삼십 분쯤 걸립니다.");
  const plan = wider.read(p, JSON.stringify({ learned: "배달은 30분", answer: "", drop: "배달 안내에서 찾기", next: "자주 묻는 말 열기", ways: "주문하기 열기 | 웹에서 찾기" }));
  assert.equal(plan.next, "자주 묻는 말 열기"); assert.deepEqual(plan.unopened, ["먹을 것", "주문하기", "자주 묻는 말"]);
});
test("a slip onto bare ground beside a bar of menus goes to the named menu, a point in an empty box stays", () => {
  const { aim } = require("../core/aim.cjs"), w = (v, x, y, wide) => ({ v, x, y, w: wide || v.length * 8, h: 14 });
  const bar = [w("반찬", 96, 30, 16), w("바구니", 133, 31, 22), w("받는 날", 175, 30, 27), w("물어보기", 221, 31, 30), w("검색", 965, 31, 16)];
  const flat = Buffer.alloc(2 + 180 * 101, 210); flat[0] = 180; flat[1] = 101;
  const at = (items, label, x, y, g = flat) => aim({ items, grid: g, sent: [], context: { goal: "" } }, { action: "click", label, x, y }, "click");
  assert.deepEqual(at(bar, "물어보기", 320, 31), { x: 221, y: 31 }); assert.deepEqual(at(bar, "물어보기", 270, 31), { x: 221, y: 31 });
  assert.equal(at(bar, "물어보기", 320, 31, null), null, "without the picture nothing is known about the place");
  const drawn = Buffer.from(flat); drawn[2 + 3 * 180 + 57] = 90; assert.equal(at(bar, "물어보기", 320, 31, drawn), null, "something stands there");
  assert.equal(at([w("하실 말씀", 177, 259, 34), w("알리기", 177, 349, 22)], "하실 말씀", 335, 259), null, "an empty box beside its caption");
  assert.equal(at([w("가는 날", 170, 200, 27), w("오는 날", 420, 200, 27), w("몇 사람", 700, 200, 27)], "가는 날", 290, 200), null, "boxes stand between the captions");
});
