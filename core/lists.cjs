"use strict";
// What a press opened, told from the lines that were read before and after it.
const lines = (v) => new Set(`${v?.whole || ""}\n${v?.short || ""}`.split("\n").map((x) => x.replace(/\s/gu, "")).filter((x) => x.length > 1 || /[\d가-힣]/u.test(x)));
// A page also answers a press: "we got it, we will write in two days". Such a
// sentence is no entry to choose. "Please leave it at the door" can be one.
const tells = (l) => /니다[.!~]*$/u.test(l) && !/(?:부탁|바랍|드립)[^.]{0,3}니다[.!~]*$|주십시오/u.test(l);
const gained = (from, to) => { const old = lines(from); return [...lines(to)].filter((l) => !old.has(l)); };
// A list also repeats what the box shows already: that line stands there once more than before.
const times = (v) => {
  const n = new Map();
  for (const text of [v?.whole, v?.short]) {
    const here = new Map();
    for (const x of String(text || "").split("\n").map((l) => l.replace(/\s/gu, ""))) here.set(x, (here.get(x) || 0) + 1);
    for (const [x, c] of here) n.set(x, Math.max(n.get(x) || 0, c));
  }
  return n;
};
const letters = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
function repeated(x) {
  const a = times(x.before), b = times(x.after), own = letters(x.label);
  return own ? [...lines(x.after)].filter((l) => letters(l) === own && a.has(l) && b.get(l) > a.get(l)) : [];
}
// It covers little of the page. Another page takes the place of more lines.
const popped = (x) => {
  // What hands something in is answered by the page and opens no choices.
  if (!x.action?.includes("click") || (x.effect && x.effect !== "none" && x.meant !== "none")) return false;
  const n = gained(x.before, x.after).length;
  return n > 0 && n + (n < 2 ? repeated(x).length : 0) >= 2 && gained(x.after, x.before).length <= Math.min(3, lines(x.before).size / 2);
};
// What stood in the list went away with the press after it.
const closed = (opener, x) => {
  const list = gained(opener.before, opener.after),
    left = lines(x.after);
  return list.length >= 2 && list.filter((l) => !left.has(l)).length >= 2;
};
// The same page as the one with the lines `now`, also when a list covered part
// of it or some of its boxes held something else.
const samePage = (now, x) => { const l = [...lines(x)]; return l.length > 0 && l.filter((v) => now.has(v)).length >= l.length * 0.6; };
const spot = (x, a) => Math.abs(x.x - a.x) <= 25 && Math.abs(x.y - a.y) <= 12;
// Every press that opened a list, with the lines of that list. A choice closes
// it again, and what lay under it shows once more: that opens nothing.
function openers(acts) {
  const out = new Map();
  let base = null;
  for (const x of acts) {
    if (popped(x)) {
      const under = base ? lines(base.before) : new Set(),
        fresh = gained(x.before, x.after).filter((l) => !under.has(l) && !tells(l)),
        more = fresh.length ? repeated(x) : [];
      if (fresh.length + more.length >= 2) out.set((base = x), [...fresh, ...more]);
    }
    if (x.size === "page") base = null;
  }
  return out;
}
// The list that the last press opened, as long as it stands there: its entries
// lie in one column, near the box. Waiting closes nothing.
function open(p, acts) {
  const a = p.detail ? null : acts.findLast((x) => x.action !== "wait" && x.action !== "zoom");
  const fresh = new Set((a && openers(acts).get(a)) || []);
  if (!fresh.size) return [];
  // The box itself still shows one of the entries, and there it is no entry.
  const old = lines(a.before),
    box = (o) => old.has(o.v.replace(/\s/gu, "")) && Math.abs(o.y - a.y) <= 8 && Math.abs(o.x - a.x) <= (o.w || 0) / 2 + 30;
  const near = (p.items || []).filter((o) => fresh.has(o.v.replace(/\s/gu, "")) && Math.abs(o.x - a.x) <= 160 && !box(o)).sort((m, n) => m.y - n.y);
  // The days of a calendar are no list of choices.
  return near.length >= 2 && near.filter((o) => /^\d{1,2}$/u.test(o.v.trim())).length <= 9 ? near.slice(0, 14) : [];
}
// The press goes to an entry of the list that the last press opened. In a
// close-up the entries were read at other places, so there its place under the
// box and its words tell it.
function onEntry(p, acts, s, like) {
  const a = acts.findLast((x) => x.action !== "wait" && x.action !== "zoom"),
    fresh = a && acts.at(-1) === a && openers(acts).get(a);
  if (!fresh || spot(a, s) || Math.abs(s.x - a.x) > 160) return false;
  const near = (v) => fresh.some((l) => like(l, String(v || "").replace(/\s/gu, "")) >= 0.6);
  if (p.detail) return s.y > a.y && s.y - a.y <= 400 && near(s.label);
  return open(p, acts).some((o) => Math.abs(o.x - s.x) <= Math.max(60, (o.w || 0) / 2 + 40) && Math.abs(o.y - s.y) <= Math.max(9, (o.h || 0) / 2 + 3));
}
const bare = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
// What follows these words in a line, with its spaces and signs.
function after(raw, want) {
  let i = 0;
  for (let n = 0; i < raw.length && n < want.length; i++) if (bare(raw[i])) n += bare(raw[i]).length;
  return raw.slice(i);
}
// The entry with exactly these words, if the list that was just opened shows it
// once and nothing that could be meant as well. A bare day number says nothing
// about the month, so a calendar is left to the model.
function entry(p, acts, words) {
  const want = bare(words),
    list = open(p, acts);
  if (!want || !list.length) return null;
  if (/^\d+$/u.test(want) && list.filter((o) => /^\d+$/u.test(bare(o.v))).length > 9) return null;
  const hits = list.filter((o) => bare(o.v).includes(want)),
    said = hits.length === 1 ? bare(hits[0].v) : "";
  // "2" is "2 bowls" as well, and "large" is "large (3) 45,000": the same entry with its unit or its price.
  const more = said.startsWith(want) ? said.slice(want.length) : "-",
    raw = hits[0]?.v.normalize("NFKC").trim() || "";
  return said === want || (/^\d+$/u.test(want) ? /^[가-힣a-z]{1,3}$/iu.test(more) : more !== "-" && want.length >= 2 && /^\s*[(\[+₩\d·:-]/u.test(after(raw, want))) ? hits[0] : null;
}
module.exports = {
  entry, onEntry, openers, samePage, lines, gained, popped, closed, spot, open };
