"use strict";
// Several boxes of one form in one decision. The model writes behind its step what else it already sees on this page and wants to set.
// Every part is still a step of its own: it waits for the new picture, needs a trace of the step before it, needs its own place
// unchanged, and passes every check a step of the model passes. At the first doubt the model looks again.
const lists = require("./lists.cjs"),
  told = require("./told.cjs");
const MOST = 8;
const bare = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
// "> entry | x,y words > entry | x,y words = text | x,y words". What cannot be read ends the row, so nothing is done out of turn.
function read(text) {
  const out = [];
  if (typeof text !== "string" || text.length > 600) return out;
  for (const [i, raw] of text.split("|").entries()) {
    const s = raw.trim(),
      first = !i && s.match(/^>(?!>)\s*(\S.{0,59})$/u);
    if (first) {
      out.push({ entry: first[1].trim(), opened: true });
      continue;
    }
    // ">> words" : what to press on the page that this step opens. After it only more of the same kind can follow.
    const on = s.match(/^>>\s*(\S.{0,59})$/u);
    if (on) {
      if (out.length >= MOST) break;
      out.push({ page: on[1].trim() });
      continue;
    }
    if (out.at(-1)?.page) break;
    const m = s.match(/^\(?(\d{1,4})\s*,\s*(\d{1,4})\)?[\s:]+(\S.*)$/u);
    if (!m || +m[1] > 1000 || +m[2] > 1000 || out.length >= MOST) break;
    const part = { x: +m[1], y: +m[2] },
      cut = m[3].match(/^(.*?)\s*(=|>)\s*(\S.*)$/u);
    part.words = (cut ? cut[1] : m[3]).trim().slice(0, 100);
    if (cut?.[2] === "=") part.text = cut[3].trim();
    else if (cut) part.entry = cut[3].trim().slice(0, 60);
    out.push(part);
  }
  return out;
}
// What stood around each place when the model decided. The same words have to stand there when its turn comes.
function plan(p, s) {
  const parts = read(s?.then);
  // The first part names the very box of this step once more, with the entry to take: its list is open then.
  const own = parts[0];
  if (own?.entry && !own.opened && /click/u.test(s.action || "click") && Math.abs(own.x - s.x) <= 25 && Math.abs(own.y - s.y) <= 10) parts[0] = { entry: own.entry, opened: true };
  for (const o of parts)
    if (o.x != null)
      o.by = (p.items || [])
        .filter((i) => bare(i.v) && (Math.abs(i.y - o.y) <= 12 || (Math.abs(i.y - o.y) <= 40 && Math.abs(i.x - o.x) <= 300)))
        .sort((m, n) => far(m, o) - far(n, o))
        .slice(0, 4)
        .map((i) => ({ v: bare(i.v), x: i.x, y: i.y }));
  return parts;
}
const far = (i, o) => Math.max(0, Math.abs(i.x - o.x) - (i.w || 0) / 2) + 6 * Math.abs(i.y - o.y);
// How far the place has moved down or up, or null if it is not surely there.
function moved(p, o) {
  if (!o.by?.length) return null;
  const now = (p.items || []).map((i) => ({ v: bare(i.v), x: i.x, y: i.y }));
  if (o.by.some((b) => now.some((i) => i.v === b.v && Math.abs(i.x - b.x) <= 12 && Math.abs(i.y - b.y) <= 8))) return 0;
  const by = new Set();
  for (const b of o.by) {
    const hits = now.filter((i) => i.v === b.v && Math.abs(i.x - b.x) <= 12);
    if (hits.length === 1) by.add(Math.round(hits[0].y - b.y));
  }
  const all = [...by];
  return all.length && Math.max(...all) - Math.min(...all) <= 3 ? all[0] : null;
}
// A box to open may be written down with its name. The step gets the words that stand in the box itself, if that name stands
// in front of it in the same line.
function shows(p, o, at) {
  const row = (p.items || []).filter((i) => bare(i.v) && Math.abs(i.y - at.y) <= 8),
    own = row.find((i) => Math.abs(i.x - at.x) <= (i.w || 0) / 2 + 6),
    name = row.find((i) => bare(i.v) === bare(o.words));
  return own && name && name !== own && name.x < own.x ? own.v.replace(/\s*[,.▾▼⌄˅]$|\s+[vV]$/u, "").trim() || o.words : o.words;
}
// The words written down for the next page stand there exactly once, as a whole line of their own, and the press before it did
// something. What stood at another place of the page before already, and still stands there, is no new page's control unless it is
// the only one with these words.
function there(p, acts, words) {
  const before = acts.at(-1);
  if (!before || !["changed", "moved"].includes(before.outcome)) return null;
  const want = bare(words);
  if ([...want].length < 2) return null;
  const hits = (p.items || []).filter((i) => bare(i.v) === want);
  if (hits.length !== 1) return null;
  const hit = hits[0];
  // The very spot that was just pressed is not pressed again.
  if (Math.abs(hit.x - before.x) <= 12 && Math.abs(hit.y - before.y) <= 10 && bare(before.label) === want) return null;
  return hit;
}
// The next step of the row and what stays behind it, or null when the model has to look.
function next(p, acts, last) {
  const row = last?.queue;
  if (!row?.length || p.cover || p.readOnly || p.detail) return null;
  const [o, ...rest] = row,
    left = last.left ? { left: last.left } : {},
    base = { action: "click", effect: "none", ...left };
  if (o.opened) {
    // "two bowls" is the entry "2", and "at seven" the entry "7 in the morning".
    const exact = lists.entry(p, acts, o.entry),
      hit = exact || told.entry(p, acts, { ...last, left: `"${o.entry}" 선택` });
    return hit && { step: { ...base, label: exact ? o.entry : hit.v, x: Math.round(hit.x), y: Math.round(hit.y) }, rest };
  }
  if (o.page) {
    const hit = there(p, acts, o.page);
    return hit && { step: { ...base, label: hit.v, x: Math.round(hit.x), y: Math.round(hit.y) }, rest };
  }
  const before = acts.at(-1);
  if (before?.outcome !== "changed" || before.size === "page" || lists.open(p, acts).length) return null;
  const by = moved(p, o);
  if (by === null) return null;
  const at = { x: o.x, y: Math.max(0, Math.min(1000, o.y + by)) };
  if (o.text !== undefined) {
    // "= text" says what the box holds in the end. Words that stand in it already go, and an example text in grey is none.
    const held = !o.text.includes("\n") && (p.items || []).some((i) => bare(i.v) && bare(i.v) !== bare(o.words) && Math.abs(i.y - at.y) <= 8 && i.x - (i.w || 0) / 2 <= at.x + 6 && i.x + (i.w || 0) / 2 >= at.x - 80);
    return { step: { ...base, action: "fill", ...at, text: o.text, submit: false, ...(held && { replace: true }) }, rest };
  }
  return { step: { ...base, label: o.entry ? shows(p, o, at) : o.words, ...at }, rest: o.entry ? [{ entry: o.entry, opened: true }, ...rest] : rest };
}
// No row was written, but what the model noted as left names the one entry of the list that its press opened.
function said(p, acts, last) {
  const hit = told.entry(p, acts, last);
  return hit && { step: { action: "click", effect: "none", left: last.left, label: hit.v, x: Math.round(hit.x), y: Math.round(hit.y) }, rest: [] };
}
module.exports = { read, plan, next, said, moved, MOST };
