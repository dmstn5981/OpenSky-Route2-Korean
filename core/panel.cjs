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
module.exports = { neighbour, doneLike, whole, readAt, readNow, undoes, like, mark, watch, remember, targetNear, sameSurface };
