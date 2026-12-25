"use strict";
// What a form holds that nobody chose, and what a page showed that was opened before. Told to the model as facts, nothing is refused here.
const lists = require("./lists.cjs");
const bare = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
const left = (o) => o.x - (o.w || 0) / 2;
const right = (o) => o.x + (o.w || 0) / 2;
// The little arrow of a box is often read as a comma.
const shown = (v) => v.trim().replace(/\s*[,.▾▼⌄˅]$|\s+[vV]$/u, "").trim();
const EDGE = 7, // boxes of one form begin at the same place
  ROW = 11;
// Boxes of this page that still show what the page itself put there. Boxes that were opened or written into give the
// column. What begins at the same place in a row with a name of its own is another box of the same form.
function untouched(p, acts) {
  if (p.detail || p.cover || p.readOnly) return [];
  // Steps on this same page, also when a calendar covered it or another page was looked at in between.
  const now = lists.lines({ whole: (p.items || []).map((o) => o.v).join("\n") }),
    same = (x) => lists.samePage(now, x.before),
    opened = lists.openers(acts),
    // What was pressed right after a list came open is an entry of it, no box.
    here = acts.filter((x, i) => (x.action === "click" || x.action === "fill") && ["changed", "moved"].includes(x.outcome) && (opened.has(x) || !opened.has(acts[i - 1])) && same(x)),
    items = (p.items || []).filter((o) => bare(o.v)),
    // The name of the row, a little to the left of a box.
    named = (o, edge) => items.filter((i) => i !== o && Math.abs(i.y - o.y) <= 7 && right(i) < edge - 6 && edge - right(i) < 260).sort((m, n) => right(n) - right(m))[0],
    // Other pages of one site look alike. Only where the same name stands beside it, it is the same box.
    boxes = here.filter((x) => (x.action === "fill" || opened.has(x)) && items.some((i) => Math.abs(i.y - x.y) <= 7 && right(i) < x.x - 6 && lists.lines(x.before).has(i.v.replace(/\s/gu, ""))));
  if (!boxes.length || lists.open(p, acts).length) return [];
  const at = (x) => items.filter((o) => Math.abs(o.y - x.y) <= ROW && left(o) <= x.x + 25 && right(o) >= x.x - 90).sort((m, n) => Math.abs(m.x - x.x) - Math.abs(n.x - x.x))[0],
    edges = boxes.filter((x) => x.action === "click").map(at).filter(Boolean).map(left);
  if (!edges.length) return [];
  const top = Math.min(...boxes.map((x) => x.y)) - 160,
    end = Math.max(...boxes.map((x) => x.y)) + 160;
  // A day in a calendar whose numbers could not be read lay over this row, far beside the words of the box, and the box
  // holds what it held before that.
  const stood = (o, i) => here.slice(0, i + 1).some((x) => lists.lines(x.before).has(o.v.replace(/\s/gu, "")));
  return items
    .filter((o) => o.y > top && o.y < end && edges.some((e) => Math.abs(left(o) - e) <= EDGE) && !here.some((x, i) => Math.abs(x.y - o.y) <= ROW && (x.action === "fill" || x.x <= right(o) + 25 || !stood(o, i))))
    .map((o) => {
      const name = named(o, left(o));
      return name && o.v.trim().length <= 24 ? { name: shown(name.v), value: shown(o.v) } : null;
    })
    .filter(Boolean)
    .slice(0, 6);
}
// About to keep or send a form whose boxes nobody has looked at: the boxes in question, once for one press.
function unread(p, acts, s, saves) {
  if (!/click/.test(s?.action || "") || !saves) return [];
  const same = (a) => a?.code === "as_it_was" && bare(a.tried?.label) === bare(s.label);
  if ((p.asked || []).some(same) || (p.sent || []).some((x) => same(x.asked))) return [];
  const kept = untouched(p, acts);
  return kept.some((o) => bare(o.value) === bare(s.label)) ? [] : kept;
}
// The lines that stood on the page which this very press opened before. Reading them again needs no press.
function showed(p, acts, s) {
  if (!s || !/click/.test(s.action || "")) return "";
  const x = acts.findLast((x) => /click/.test(x.action || "") && x.size === "page" && x.after?.whole && (bare(x.label) && bare(x.label) === bare(s.label) ? Math.abs(x.y - s.y) <= 60 : lists.spot(x, s)));
  if (!x) return "";
  const now = lists.lines({ whole: (p.items || []).map((o) => o.v).join("\n") }),
    before = lists.lines(x.before),
    out = String(x.after.whole).split("\n").map((l) => l.trim()).filter((l) => l && !now.has(l.replace(/\s/gu, "")) && !before.has(l.replace(/\s/gu, "")));
  return out.join(" / ").slice(0, 500);
}
module.exports = { untouched, unread, showed };
