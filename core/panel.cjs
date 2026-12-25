"use strict";
// Hints about recent choices. They never supply coordinates for an action and
// never stop one: progress.cjs decides, and asks the model when in doubt.
const { closeness } = require("./names.cjs");
const fold = (s) =>
  (s || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\s]/gu, "");
function targetNear(p, s) {
  if (!s || !Number.isInteger(s.x) || !Number.isInteger(s.y)) return;
  const near = ([, x, y]) => Math.abs(s.x - x) < 26 && Math.abs(s.y - y) < 15;
  const labels = (p.marks || []).filter(near);
  if (labels.length !== 1) return;
  const [label, x, y] = labels[0];
  const row = p.context.untrustedButtonRows?.find(
    (r) => r[2] === x && r[3] === y,
  );
  return { label, title: row?.[0] };
}
// The words right at a point, whether or not they stand in a frame. Small
// buttons are often read without their frame.
function readAt(p, s) {
  if (p.detail || !Number.isFinite(s?.x) || !Number.isFinite(s?.y)) return "";
  const lines = (p.items || []).filter(
    (o) =>
      Math.abs(o.x - s.x) <= o.w / 2 + 8 &&
      Math.abs(o.y - s.y) <= Math.max(8, o.h / 2 + 4),
  );
  if (lines.length !== 1) return "";
  const [{ v, words = [] }] = lines;
  if (words.length <= 3) return v;
  return words.find((w) => s.x >= w.l - 4 && s.x <= w.l + w.w + 4)?.v || "";
}
// The same words in a close-up, where small text is read much better. They hold
// until something is pressed.
const near = (a, b) => Math.abs(a.x - b.x) <= 25 && Math.abs(a.y - b.y) <= 12;
function readNow(p, s) {
  const sent = p.sent || [];
  let close = p.closely?.find((c) => near(c, s));
  for (let i = sent.length - 1; !close && i >= 0; i--) {
    if (!["zoom", "wait"].includes(sent[i].action)) break;
    close = sent[i].closely?.find((c) => near(c, s));
  }
  return close?.read || readAt(p, s);
}
// Two readings of the same words differ by a sound or so: 켜짐 and 켜침.
const like = (a, b) =>
  fold(a) && fold(b) && fold(a).replace(/\D/g, "") === fold(b).replace(/\D/g, "")
    ? closeness(fold(a), fold(b))
    : 0;
const SAME = 0.8;
// Small words that could not be read before the press. The name it was pressed
// by counts only if what stands there now is a word of the same kind.
function calledBefore(x, now) {
  if (!x?.row || !x.label || fold(x.row) === fold(x.label)) return "";
  const alike = like(x.label, now);
  return alike >= 0.4 && alike < SAME ? x.label : "";
}
// Pressed before and other words stand there since, but the model still names
// the old ones: it misread the small text, and one more press would undo it.
function undoes(p, acts, s) {
  if (!s.label) return false;
  const x = acts.findLast(
    (a) =>
      a.action?.includes("click") &&
      near(a, s),
  );
  const now = readNow(p, s),
    was = x?.control?.read || calledBefore(x, now);
  return (
    !!was &&
    !!now &&
    x.outcome === "changed" &&
    !(x.row && s.row && like(x.row, s.row) < 0.6) &&
    sameSurface(p.detail ? { words: p.sent.at(-1).words } : p, x) &&
    like(was, now) < SAME &&
    like(s.label, now) < SAME &&
    // The label names what stands there now: nothing was misread this time.
    (like(s.label, was) > like(s.label, now) || (fold(x.label) === fold(s.label) && like(s.label, was) === like(s.label, now)))
  );
}
// A list was pressed and a page opened, but its title is the name of a
// neighbour: 북쪽 지점 was meant and 남쪽 지점 is open. The small row could be
// missed by a line, the title is large and read well. Null if the pressed name
// stands anywhere on the page, or if the title has nothing to do with it.
function neighbour(items, name) {
  const said = fold(name);
  if (said.length < 3 || !items?.length) return null;
  if (items.some((o) => fold(o.v).includes(said))) return null;
  const heights = items.map((o) => o.h).sort((a, b) => a - b),
    usual = heights[heights.length >> 1];
  for (const o of items) {
    const v = fold(o.v);
    if (o.h < 1.25 * usual || Math.abs(v.length - said.length) > 2) continue;
    const alike = closeness(v, said),
      number = v.replace(/\D/g, "") !== said.replace(/\D/g, "");
    // Closer than that it is the same name with a letter misread.
    if (alike >= 0.5 && (number || alike < 0.88)) return o.v.slice(0, 60);
  }
  return null;
}
function remember(p, s) {
  if (p.detail || !p.words || !s.action?.includes("click")) return;
  const visible = targetNear(p, s);
  const read = readAt(p, s);
  return {
    heading: p.heading,
    label: visible?.label,
    title: visible?.title,
    ...(read ? { read } : {}),
  };
}
function sameSurface(p, s) {
  if (!s.words || !p.words || !s.control) return false;
  if (s.control.heading && p.heading && s.control.heading !== p.heading)
    return false;
  const tokens = (t) =>
    new Set(
      t
        .normalize("NFKC")
        .toLowerCase()
        .split(/[^\p{L}\d]/u)
        .filter((x) => x.length >= 2),
    );
  const left = tokens(s.words),
    right = tokens(p.words);
  const size = Math.max(left.size, right.size);
  if (size < 3) return false;
  let common = 0;
  for (const x of left) if (right.has(x)) common++;
  return common / size >= 0.6 && common >= 3;
}
function mark(p, targets) {
  p.marks = targets;
  p.heading = fold(p.words.split(" · ")[0]).slice(0, 56);
}
// The full picture with the part that was looked at closely read anew. A
// close-up of switches alone does not show the names of their rows.
function whole(p) {
  const zoom = p.detail && p.sent.at(-1),
    b = zoom?.box;
  if (!b?.w || !b?.h || !zoom.items) return p.items;
  const outside = (o) =>
    o.x < b.x || o.x > b.x + b.w || o.y < b.y || o.y > b.y + b.h;
  const back = (o) => ({
    v: o.v,
    x: b.x + (o.x * b.w) / 1000,
    y: b.y + (o.y * b.h) / 1000,
    w: (o.w * b.w) / 1000,
    h: (o.h * b.h) / 1000,
  });
  // Words cut off at the edge are only half there.
  const kept = (p.items || []).filter(
    (o) => o.x - o.w / 2 > 4 && o.x + o.w / 2 < 996,
  );
  return [...zoom.items.filter(outside), ...kept.map(back)];
}
// What stands beside a name in its row, such as the word on its switch.
function beside(items, name) {
  const said = fold(name);
  let rows = (items || []).filter((o) => fold(o.v).includes(said));
  if (!rows.length) rows = (items || []).filter((o) => like(o.v, name) >= SAME);
  if (said.length < 2 || rows.length !== 1) return "";
  const [row] = rows,
    rest = fold(row.v).includes(said) ? fold(row.v).replace(said, "") : "";
  if (rest) return rest;
  const line = items.filter(
    (o) => o !== row && Math.abs(o.y - row.y) <= 0.6 * Math.max(o.h, row.h),
  );
  return line.length === 1 ? fold(line[0].v) : "";
}
// Was this row done? Only when it shows the same as a row that surely was, and
// a row that surely was not shows something else. Otherwise undefined.
function doneLike(items, name, done, open) {
  const v = beside(items, name);
  if (!v) return undefined;
  const all = (names) => names.map((n) => beside(items, n)).filter(Boolean),
    yes = all(done),
    no = all(open);
  const fits = (words) => words.length && words.every((w) => like(v, w) >= SAME),
    differs = (words) => words.length && words.every((w) => like(v, w) < SAME);
  if (fits(yes) && differs(no)) return true;
  if (fits(no) && differs(yes)) return false;
  return undefined;
}
// A close-up of controls that were pressed on this page.
function watchClosely(p) {
  const zoom = p.sent.at(-1),
    b = zoom?.box,
    changes = [];
  p.closely = [];
  if (!b?.w || !b?.h) return;
  for (let i = p.sent.length - 2; i >= 0; i--) {
    const s = p.sent[i];
    if (s.action === "wait" || s.action === "zoom") continue;
    if (
      !s.action?.includes("click") ||
      !s.feedbackInfo?.confirmed ||
      !sameSurface({ words: zoom.words }, s)
    )
      break;
    const read = readAt(
      { items: p.items },
      { x: ((s.x - b.x) * 1000) / b.w, y: ((s.y - b.y) * 1000) / b.h },
    );
    if (!read || p.closely.some((c) => near(c, s))) continue;
    p.closely.push({ x: s.x, y: s.y, read });
    const was = s.control.read || calledBefore(s, read);
    if (was && like(was, read) < SAME)
      changes.push({ item: s.control.title || s.row, was, now: read });
  }
  if (changes.length) {
    p.context.untrustedChangedControls = changes.slice(0, 8).reverse();
    keepTurns(p, p.context.untrustedChangedControls);
  }
}
// Every switch that was turned in this task, with the words it shows since.
function keepTurns(p, changes) {
  const all = new Map((p.turns || []).map((t) => [fold(t.item), t]));
  for (const c of changes) if (fold(c.item)) all.set(fold(c.item), c);
  p.turns = [...all.values()].slice(-12);
}
// Said at every step after such a press. Otherwise the way back to a page is
// taken only to see once more what was read there already.
const standing = (p) => ({
  rows: p.turns,
  now: "Pressed in this request, with the words read there before and after the press. They stay so while another page is open. Never go back, zoom or press only to make sure of them. If they and this image show that every part of the goal is done, answer now.",
});
function watch(p, targets) {
  mark(p, targets);
  if (p.detail) return watchClosely(p);
  if (!p.words) return;
  const changes = [],
    attempts = [];
  for (let i = p.sent.length - 1; i >= 0; i--) {
    const s = p.sent[i];
    if (s.action === "wait" || s.action === "zoom") continue;
    if (
      !s.action?.includes("click") ||
      s.effect !== "none" ||
      !s.feedbackInfo?.confirmed ||
      s.feedbackInfo.uncertain ||
      !sameSurface(p, s)
    )
      break;
    if (s.control?.title) attempts.push(s.control.title);
    if (s.frame === p.frame) continue;
    const from = s.control,
      reads = readNow(p, s),
      was = from.read || calledBefore(s, reads);
    if (was && reads) {
      if (like(was, reads) < SAME)
        changes.push({ item: from.title || s.row, was, now: reads });
      continue;
    }
    const now = targetNear(p, s);
    if (!from.label || !now?.label || fold(now.label) === fold(from.label))
      continue;
    if (from.title && now.title && fold(from.title) !== fold(now.title))
      continue;
    changes.push({
      item: now.title || from.title,
      was: from.label,
      now: now.label,
    });
  }
  if (attempts.length)
    p.context.untrustedPriorRows = attempts.slice(0, 4).reverse();
  if (changes.length) {
    p.context.untrustedChangedControls = changes.slice(0, 8).reverse();
    keepTurns(p, p.context.untrustedChangedControls);
  }
}
// How a switch stands, as written beside it. Words such as "turn on" name what a
// button does and not how it is, so they don't count.
const ON = /^(?:[켜커겨]\s*[짐침집]|켬|사용\s*중|on)$/iu,
  OFF = /^(?:[꺼거끼]\s*[짐침집]|끔|사용\s*안\s*함|off)$/iu;
const stands = (v) => (ON.test(v) ? "on" : OFF.test(v) ? "off" : "");
// Every row of the picture that shows a state, with the names on its line.
function switches(items) {
  const out = [];
  for (const o of items || []) {
    const v = String(o.v || "").trim(),
      parts = v.split(/\s+/u);
    let state = stands(v),
      names = [];
    if (!state && parts.length > 1 && (state = stands(parts.at(-1)))) names = [parts.slice(0, -1).join(" ")];
    if (!state) continue;
    names.push(
      ...items
        .filter((q) => q !== o && q.x < o.x && Math.abs(q.y - o.y) <= 0.6 * Math.max(q.h, o.h) && !stands(String(q.v).trim()))
        .sort((a, b) => a.x - b.x)
        .map((q) => String(q.v)),
    );
    names = names.map((n) => n.replace(/\s/gu, "")).filter((n) => fold(n).length >= 2);
    if (names.length) out.push({ names, state, read: v, x: Math.round(o.x), y: Math.round(o.y), h: o.h });
  }
  return [...out, ...unread(items || [], out)];
}
// Rows between or right beside such rows whose own state could not be read. The
// text reader misses short words now and then, and then nobody has seen it.
function unread(items, known) {
  const out = [];
  for (const k of known) {
    const column = known.filter((r) => Math.abs(r.x - k.x) <= 20).sort((a, b) => a.y - b.y);
    if (column[0] !== k || column.length < 2) continue;
    const step = Math.min(...column.slice(1).map((r, i) => r.y - column[i].y)),
      names = items.filter((q) => q.x + q.w / 2 < k.x - 20 && fold(q.v).length >= 2 && column.some((r) => q.h <= 1.3 * r.h)),
      from = column[0].y - 1.1 * step,
      to = column.at(-1).y + 1.1 * step;
    for (const q of names) {
      // Something else read there is no state either: a badly read one, mostly.
      if (q.y < from || q.y > to || column.some((r) => Math.abs(r.y - q.y) <= 0.8 * Math.max(r.h, q.h))) continue;
      out.push({ names: [q.v.replace(/\s/gu, "")], state: "", read: "", x: k.x, y: Math.round(q.y), h: q.h });
    }
  }
  return out;
}
// An answer says that something is on, and in that very row the picture says off.
// Either one was misread, or a press that never happened is reported as done.
function misstated(p, text) {
  const rows = switches(whole(p));
  if (!rows.length || !text) return null;
  const flat = text.replace(/[*_`"'“”‘’\s]/gu, ""),
    at = [];
  // A word that stands in several rows, such as "loud", names none of them.
  const only = (n) => rows.filter((r) => r.names.includes(n)).length === 1;
  for (const r of rows)
    for (const n of r.names.filter(only)) for (let i = flat.indexOf(n); i >= 0; i = flat.indexOf(n, i + 1)) at.push({ i, end: i + n.length, n, r });
  // The longest name at a place is the one that is meant.
  at.sort((a, b) => a.i - b.i || b.end - a.end);
  const said = at.filter((a, k) => !at.slice(0, k).some((b) => b.end >= a.end && b.r !== a.r));
  let next = "";
  for (let k = said.length - 1; k >= 0; k--) {
    const { end, r, n } = said[k],
      part = flat.slice(end, Math.min(end + 26, said.slice(k + 1).find((b) => b.i >= end)?.i ?? Infinity)).split(/[.!?。]/u)[0],
      // "From off to on" names the old state first.
      m = [...part.matchAll(/(켜|켰|켬|\bon\b|꺼|껐|끄|끔|\boff\b)([짐져]?)(에서|→|였|이었|던)?/giu)].find((x) => !x[3]);
    let claim = m ? (/켜|켰|켬|on/iu.test(m[1]) ? "on" : "off") : "";
    if (m && /^.{0,6}(?:지않|지못|려면|려고|면)/u.test(part.slice(m.index + m[0].length))) claim = "";
    // "The hall and the kitchen are off": one word for several names.
    if (!m && next && /^(?:와|과|하고|이랑|랑|및|,|·|그리고)*$/u.test(part)) claim = next;
    next = claim;
    if (claim && claim !== r.state) return { row: n, yourAnswer: claim, readThere: r.read, x: r.x, y: r.y, ...(r.state ? {} : { unread: true }) };
  }
  return null;
}
module.exports = { misstated, neighbour, doneLike, whole, readAt, readNow, undoes, like, mark, watch, standing, remember, targetNear, sameSurface };
