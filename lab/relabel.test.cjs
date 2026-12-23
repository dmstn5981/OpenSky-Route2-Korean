"use strict";
// Small switches: which words stand where, before and after a press. No model, screen or input.
const { test } = require("node:test"), assert = require("node:assert/strict");
const panel = require("../core/panel.cjs"), { aim } = require("../core/aim.cjs"), { refuse } = require("../core/progress.cjs");
const { tooEarly } = require("../core/finish.cjs");
const line = (v, x, y) => ({ v, x, y, w: 40, h: 13, words: [{ v, l: x - 20, w: 40 }] });
const page = (...on) => ["글 다듬기", "사진 고르기", "소리 넣기"].flatMap((v, i) => [line(v, 190, 200 + 47 * i), line(on[i], 739, 200 + 47 * i)]);
const words = "소식지 제작실 · 소식지 목록 · 할 일 세 가지 · 사진 보관함";
const at = (items, more = {}) => ({ items, words, heading: "소식지제작실", marks: [], context: { goal: "소식지 3호 글 다듬기, 사진 고르기 켜 줘", sent: [] }, sent: [], actions: ["click"], ...more });
const press = (p, row, y, extra) => { const s = { action: "click", row, label: "꺼짐", x: 739, y, effect: "none" }; return { ...s, words, frame: "f" + y, control: panel.remember(p, s), feedback: "The screen changed.", feedbackInfo: { confirmed: true, feedback: "The screen changed." }, ...extra }; };
test("a switch without a visible frame is still noticed when its words change, over a wait and a close-up", () => {
  const p = at(page("켜침", "꺼짐", "꺼짐"), { sent: [press(at(page("꺼짐", "꺼짐", "꺼짐")), "글 다듬기", 200), { action: "zoom", x: 1, y: 1 }, { action: "wait" }] });
  panel.watch(p, []); assert.deepEqual(p.context.untrustedChangedControls, [{ item: "글 다듬기", was: "꺼짐", now: "켜침" }]);
  // The same words read a little differently are no change.
  const q = at(page("켜침", "꺼짐", "꺼짐"), { sent: [press(at(page("켜짐", "꺼짐", "꺼짐")), "글 다듬기", 200)] }); panel.watch(q, []); assert.equal(q.context.untrustedChangedControls, undefined);
});
test("one more press on a switch that already changed is refused, also when the model insists", () => {
  const p = at(page("켜침", "꺼짐", "꺼짐"), { sent: [press(at(page("꺼짐", "꺼짐", "꺼짐")), "글 다듬기", 200)], asked: [{ code: "undo", tried: { action: "click", label: "꺼짐", x: 739, y: 200 } }] });
  const d = (label, row, y) => ({ a: "click", summary: { action: "click", row, label, x: 739, y, effect: "none", again: true } });
  assert.equal(refuse(p, d("꺼짐", "글 다듬기", 200)), "undo");
  // Naming the new words means the change was seen, so pressing play and then pause stays possible.
  assert.notEqual(refuse(p, d("켜짐", "글 다듬기", 200)), "undo"); assert.equal(refuse(p, d("꺼짐", "사진 고르기", 247)), "");
});
test("a point in the named row never slips into the next row for the sake of the words", () => {
  const p = at(page("켜침", "꺼짐", "꺼짐"));
  const hit = aim(p, { row: "글 다듬기", label: "꺼짐", x: 739, y: 204 }, "click"); assert.match(hit.off, /"켜침", not "꺼짐"/); assert.equal(hit.level, undefined);
  // Not read at all: the point stays where it is.
  assert.equal(aim(at(page("켜침", "꺼짐", "꺼짐").toSpliced(1, 1)), { row: "글 다듬기", label: "꺼짐", x: 739, y: 204 }, "click"), null);
  // The point is in another row than the named one: it still goes to the named one.
  assert.deepEqual(aim(p, { row: "사진 고르기", label: "꺼짐", x: 739, y: 294 }, "click"), { x: 739, y: 247 });
});
test("an answer that was checked by a closer look is not checked again, unless something was pressed since", () => {
  const p = { context: { goal: "소식지 3호 글 다듬기 켜 줘" }, sent: [{ action: "click", feedbackInfo: {} }], actions: ["click"] }, d = { a: "result", text: "켰습니다." };
  assert.equal(tooEarly(p, d), "check"); assert.equal(tooEarly({ ...p, checked: "켰습니다." }, d), "");
});
test("a page that carries the neighbour's name is pointed out, the right one and an unrelated title are not", () => {
  const small = ["유리 닦기", "빵 채우기", "잔돈 맞추기"].map((v, i) => ({ v, x: 190, y: 200 + 47 * i, w: 60, h: 13 })), title = (v) => [{ v, x: 190, y: 123, w: 90, h: 23 }, ...small];
  assert.equal(panel.neighbour(title("남쪽 지점"), "북쪽 지점"), "남쪽 지점"); assert.equal(panel.neighbour(title("소식지 4호"), "소식지 3호"), "소식지 4호");
  for (const [t, name] of [["북쪽 지점", "북쪽 지점"], ["복쪽 지점", "북쪽 지점"], ["설정  ›  알림", "알림"], ["오늘 할 일", "북쪽 지점"], ["열차 시간표", "시간 보기"]]) assert.equal(panel.neighbour(title(t), name), null, t);
  assert.equal(panel.neighbour([...title("남쪽 지점"), { v: "북쪽 지점", x: 40, y: 300, w: 50, h: 13 }], "북쪽 지점"), null, "still listed beside the page");
});

test("after a press that opened the neighbour's page, the right name may be pressed again at once", () => {
  const { history } = require("../core/progress.cjs");
  const before = at([line("북쪽 지점", 190, 306), line("남쪽 지점", 190, 269)]), s = { action: "click", row: "북쪽 지점", label: "북쪽 지점", x: 190, y: 269, effect: "none", feedbackInfo: { confirmed: true }, control: panel.remember(before, { action: "click", x: 190, y: 269 }), words };
  const back = { action: "click", row: "이전 화면으로", label: "이전 화면으로", x: 463, y: 400, effect: "none", feedbackInfo: { confirmed: true }, words };
  const d = { a: "click", summary: { action: "click", row: "북쪽 지점", label: "북쪽 지점", x: 190, y: 275, effect: "none" } };
  const p = (astray) => ({ ...before, sent: [s, { ...back, astray }] });
  assert.equal(history(p(true))[0].astray, true); assert.equal(refuse(p(true), d), ""); assert.equal(refuse(p(undefined), d), "pressed");
});
test("naming the old words of a switch again is refused also when both were read badly", () => {
  const p = at(page("켜짐", "꺼짐", "꺼짐"), { sent: [press(at(page("꺼장", "꺼짐", "꺼짐")), "글 다듬기", 200)] });
  assert.equal(refuse(p, { a: "click", summary: { action: "click", row: "글 다듬기", label: "꺼짐", x: 739, y: 200, effect: "none", again: true } }), "undo");
});
test("a button that stands on the page once stays where it was pointed at, whatever row was named", () => {
  const items = [line("소식지 4호", 190, 123), line("이전 화면으로", 463, 400), ...page("꺼짐", "꺼짐", "꺼짐")];
  assert.equal(aim(at(items), { row: "소식지 4호", label: "이전 화면으로", x: 463, y: 400 }, "click"), null);
});
