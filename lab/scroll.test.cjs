"use strict";
// One turn of the wheel is about a page. It fits itself to a window or a list, and goes back by itself when lines were passed over.
const test = require("node:test"), assert = require("node:assert/strict");
const scroll = require("../core/scroll.cjs");
const { pageTurned, scrollMoved } = require("../keyboard0914/app/controls/outcome.js");
const names = Array.from({ length: 90 }, (_, i) => "가나다라마바사아자차카타파하"[i % 14] + "줄번호" + i);
// Lines of a page 26 thousandths apart, seen through an opening from top to bottom.
const seen = (at, [top, bottom], extra = []) => [...extra, ...names.map((v, i) => ({ v, x: 400, y: top + 14 + i * 26 - at, w: 80, h: 14 })).filter((o) => o.y > top && o.y < bottom)];
const menu = ["홈", "소식", "상품", "문의"].map((v, i) => ({ v: v + "메뉴", x: 100 + i * 120, y: 40, w: 60, h: 14 }));
const step = (dy, items, more = {}) => ({ action: "scroll", x: 400, y: 500, dy, items, top: { id: 1 }, feedbackInfo: {}, ...more });
const page = (items, sent, more = {}) => ({ items, sent, top: { id: 1 }, windows: [{ id: 1, box: [0, 0, 1000, 960] }], ...more });
test("a page is one turn, a small window a shorter one, and a little nudge stays little", () => {
  const p = page([], []);
  assert.equal(scroll.fit(p, { x: 400, y: 500, dy: 1100 }), 1038);
  assert.equal(scroll.fit(p, { x: 400, y: 500, dy: 450 }), 1038);
  assert.equal(scroll.fit(p, { x: 400, y: 500, dy: -1100 }), -1038);
  assert.equal(scroll.fit(p, { x: 400, y: 500, dy: 200 }), 200);
  const small = page([], [], { windows: [{ id: 2, box: [300, 300, 700, 700] }, { id: 1, box: [0, 0, 1000, 960] }] });
  const dy = scroll.fit(small, { x: 400, y: 500, dy: 1100 }); assert(dy > 350 && dy < 480, String(dy));
});
test("the next turn goes by what the last one really moved", () => {
  // A program whose wheel moves only half as far.
  const p = page(seen(385, [80, 940], menu), [step(1100, seen(0, [80, 940], menu))]);
  const m = scroll.note(p); assert.equal(m.moved, 385); assert(!m.apart); assert.equal(scroll.back(p), null);
  const dy = scroll.fit(p, { x: 400, y: 500, dy: 1100 }); assert(dy > 1900 && dy <= 2400, String(dy));
  // What was learnt goes on to the next step.
  const q = page(seen(770, [80, 940], menu), [step(1100, []), step(2100, seen(385, [80, 940], menu), { rolls: p.rolls })]);
  scroll.note(q); assert.equal(q.rolls.length, 2);
});
test("lines that were passed over in a low list are gone back to, once", () => {
  const list = [300, 600], before = seen(0, list, menu), p = page(seen(720, list, menu), [step(1038, before)]);
  const m = scroll.note(p); assert(m.apart, "nothing of the old lines is left"); assert(m.room > 220 && m.room < 300);
  const z = scroll.back(p); assert.equal(z.action, "scroll"); assert(z.dy < -600 && z.dy > -760, String(z.dy)); assert.equal(z.effect, "none");
  const after = page(seen(720 + Math.round(z.dy * 0.7), list, menu), [step(1038, before, { rolls: undefined }), step(z.dy, p.items, { back: true, rolls: p.rolls })]);
  scroll.note(after); assert.equal(scroll.back(after), null); assert(Math.abs(after.rolls.at(-1).speed - 0.7) < 0.04, "both turns together were measured");
  const next = scroll.fit(after, { x: 400, y: 500, dy: 1100 }); assert(next < 420, String(next));
});
test("the end of a page, another window and a held-back turn teach nothing", () => {
  const same = page(seen(0, [80, 940]), [step(1100, seen(0, [80, 940]))]); assert.equal(scroll.note(same), null); assert.equal(scroll.back(same), null);
  const other = page(seen(700, [80, 940]), [step(1100, seen(0, [80, 940]), { top: { id: 7 } })]); assert.equal(scroll.note(other), null);
  const held = page(seen(700, [80, 940]), [step(1100, seen(0, [80, 940]), { feedbackInfo: { withheld: true } })]); assert.equal(scroll.note(held), null);
});
test("a whole page that turned is seen as moved, a button that lights up or a page that stands still is not", () => {
  const w = 720, h = 405, at = { x: 400, y: 500, dy: 1100 };
  const draw = (from, lit) => { const bytes = Buffer.alloc(w * h * 4, 255); for (let y = 30; y < h - 10; y++) for (let x = 40; x < 640; x++) { const row = Math.floor((y + from) / 12), dark = (y + from) % 12 < 7 && ((Math.imul((row * 7919) ^ ((x >> 2) * 104729), 2654435761) ^ (row * 31)) >>> 13) % 16 < 6; if (dark || (lit && y > 190 && y < 206 && x > 300 && x < 400)) bytes.fill(dark ? 30 : 90, (y * w + x) * 4, (y * w + x) * 4 + 3); } return { width: w, height: h, bytes }; };
  const a = draw(0); assert.equal(pageTurned(a, draw(12 * 60), at), true); assert.equal(pageTurned(a, draw(0), at), false); assert.equal(pageTurned(a, draw(0, true), at), false);
  assert.equal(pageTurned(a, draw(12 * 60), { ...at, dy: 300 }), false, "a small turn is found by its lines"); assert.equal(typeof scrollMoved(a, draw(60), at), "boolean");
});
