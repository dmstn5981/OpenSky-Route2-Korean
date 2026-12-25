"use strict";
// One turn of the wheel moves about one page. How far that is differs from program to program, and a list can be much
// lower than the screen. Too short costs a whole look for a few lines, too long passes over lines nobody has read. So
// the first turn goes by the window it is in, and every later one by what the turn before it really moved.
const PAGE = 1100, // units of the wheel: about a page of a browser window as tall as the screen
  SPEED = 0.7, // thousandths of the screen per unit, as long as nothing was measured
  NUDGE = 400, // less than this was meant to be little
  FILL = 0.88, // so much of what fits goes by at once, the rest is seen twice
  MOST = 2400;
const bare = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
const sign = Math.sign;
// Words that are there only once, so that one is never taken for another.
function single(items) {
  const n = new Map();
  for (const i of items || []) {
    const v = bare(i.v);
    if (v.length > 1) n.set(v, n.has(v) ? null : { v, x: i.x, y: i.y });
  }
  return n;
}
const near = (r, s) => Math.abs(r.x - s.x) <= 220 && Math.abs(r.y - s.y) <= 320;
// How far the page went, how high its moving part is, and whether anything was passed over unseen.
function measure(before, now, s) {
  if (!before?.length || !now?.length || !s?.dy) return null;
  const stays = (a, list) => list.some((b) => Math.abs(a.x - b.x) <= 5 && Math.abs(a.y - b.y) <= 3 && bare(a.v) === bare(b.v)),
    was = before.filter((i) => bare(i.v).length > 1 && !stays(i, now)),
    is = now.filter((i) => bare(i.v).length > 1 && !stays(i, before));
  if (was.length < 6 || is.length < 6) return null;
  const a = single(was),
    b = single(is),
    shifts = [];
  for (const [v, o] of a) {
    const to = o && b.get(v);
    if (to && Math.abs(to.x - o.x) <= 8 && sign(o.y - to.y) === sign(s.dy)) shifts.push(Math.abs(o.y - to.y));
  }
  // The part that moves: from its first to its last line, a stray word aside.
  const ys = [...was, ...is].filter((i) => Math.abs(i.x - s.x) <= 260).map((i) => i.y).sort((m, n) => m - n);
  if (ys.length < 8) return null;
  const at = (q) => ys[Math.min(ys.length - 1, Math.floor(q * ys.length))],
    room = Math.round(at(0.98) - at(0.02));
  let best = { n: 0 };
  for (const d of shifts) {
    const same = shifts.filter((o) => Math.abs(o - d) <= 4);
    if (same.length > best.n) best = { n: same.length, d: same.reduce((t, o) => t + o, 0) / same.length };
  }
  // In a low list only two lines are seen twice. They count when nothing speaks against them.
  const sure = (best.n >= 3 && best.n >= shifts.length * 0.5) || (best.n === 2 && shifts.length === 2);
  return { x: s.x, y: s.y, dy: s.dy, room, ...(sure ? { moved: Math.round(best.d), speed: best.d / Math.abs(s.dy) } : {}), ...(!sure && !shifts.length && { apart: true }) };
}
// Kept for the rest of the request, for this place in this window.
function note(p) {
  const last = p.sent?.at(-1);
  p.rolls = (last?.rolls || []).slice(-6);
  if (last?.action !== "scroll" || last.asked || last.feedbackInfo?.withheld || p.detail || (last.top && p.top && last.top.id !== p.top.id)) return null;
  let m = measure(last.items, p.items, last);
  // A step back has often gone further than the list is high. Both turns together are short enough to measure.
  const first = last.back && !m?.speed && p.sent.at(-2);
  if (first?.action === "scroll" && first.items) {
    const both = measure(first.items, p.items, { ...last, dy: first.dy + last.dy });
    if (both?.speed) m = both;
  }
  if (m) p.rolls.push({ ...m, win: p.top?.id, ...(last.back && { back: true }) });
  return m;
}
const known = (p, s) => (p.rolls || []).findLast((r) => near(r, s) && r.win === p.top?.id && r.room >= 60);
// The window at that place, without its title and menu.
function room(p, s) {
  const w = (p.windows || []).find((w) => w.box && s.x >= w.box[0] && s.x <= w.box[2] && s.y >= w.box[1] && s.y <= w.box[3]);
  return w ? Math.max(120, (w.box[3] - w.box[1]) * 0.86) : 860;
}
// How far this turn of the wheel should go.
function fit(p, s) {
  if (Math.abs(s.dy) < NUDGE) return s.dy;
  const r = known(p, s),
    speed = (p.rolls || []).findLast((r) => r.speed && r.win === p.top?.id)?.speed || SPEED,
    most = (FILL * (r?.room || room(p, s))) / speed;
  // A page moves a little less than it was told near its end, so what was measured only counts as far as it goes.
  return sign(s.dy) * Math.round(Math.max(120, Math.min(most, r?.speed ? MOST : Math.max(PAGE, Math.abs(s.dy)), MOST)));
}
// Nothing of what was there before is left, and the part that moves is lower than the turn was long: lines went by unseen.
// Back by just as much, without asking anybody. Once for a place.
function back(p) {
  const last = p.sent?.at(-1),
    r = p.rolls?.at(-1);
  if (last?.action !== "scroll" || last.back || !r?.apart || p.rolls.some((o) => o.back && near(o, r))) return null;
  const speed = p.rolls.findLast((o) => o.speed)?.speed || SPEED,
    over = Math.abs(last.dy) * speed - FILL * r.room;
  if (r.room >= 760 || over < 40) return null;
  return { action: "scroll", x: last.x, y: last.y, dy: -sign(last.dy) * Math.round(Math.max(120, over / speed)), effect: "none", ...(last.left && { left: last.left }) };
}
module.exports = { measure, note, fit, back, room, PAGE };
