"use strict";
// A list stands open and holds no entry with the words of the request. A person takes the one that comes nearest and goes on.
// So the model gets one short question behind the picture it has read already: which of these serves best? What it takes is
// pressed like every other step, and from then on the list counts as seen: what it offered and what was taken stays in view,
// so that nobody opens it again to look for an entry that is not there.
const lists = require("./lists.cjs"),
  told = require("./told.cjs"),
  { escalate, touches } = require("./observations.cjs");
const bare = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
// The arrow of a closed box is read as a comma or a v.
const shown = (v) => String(v || "").trim().replace(/\s*[,.▾▼⌄˅]$|\s+[vV]$/u, "").trim();
const ASK =
  'The last press opened list. Which one of its entries does a person take who has to get the goal done? Hold each entry against the goal: the one that means the same; if there is none, the one that comes nearest and still serves what it is for: a time or day whose span holds the one that was said, an amount that is enough, the next size, the closest kind, and "other" only if no kind is close. Too few, too small, too short, too late or too dear for what has to be is not near, it is no fit. A condition, such as what someone can not eat or must not have, is met only if the image or noted says so. Never assume it: if it is not written there which entries meet it, "n" is 0 and why says what has to be looked up first. An entry marked with ?? was missed by the text reader: read it in the image and count it like the others. Never one that the goal rules out, that breaks a limit the person said, or that is marked as sold out, full or closed. Reply with exactly one JSON object and nothing else: {"why":"in a few words what the entry must do and which one does","n":number of the entry,"entry":"its words as the image shows them","same":true if it says what the goal says, false if it is only the nearest,"enough":false if even this one gives less than what has to be, else true}. "n" is 0 if the image shows a fitting entry that is missing in list, if the goal says nothing at all about this box, or if every entry is ruled out or falls short of what has to be.';
// The list that the last press opened, if its entries can be told apart and are no calendar.
function offered(p, acts) {
  const a = acts.at(-1);
  if (!a || a.action !== "click" || p.cover || p.readOnly || p.detail) return null;
  const list = lists.open(p, acts).filter((o) => !/\s[,vV∨˅⌄▾▼]$/u.test(o.v.trim()));
  if (list.length < 2 || !told.rows(list)) return null;
  const days = list.filter((o) => /^\d{1,2}$/u.test(o.v.trim())).length;
  if (days >= 2 && days < list.length) return null;
  // Questions and headings that fold open are something to read, no values of a box.
  if (list.filter((o) => /^[+＋▸▶►]|[?？]$/u.test(o.v.trim())).length * 2 >= list.length) return null;
  // A menu that can delete, send or pay is no list of values.
  if (list.some((o) => escalate(o.v, "none") !== "none" || touches(o.v) !== "none")) return null;
  return { box: shown(told.field(p, a)).slice(0, 40), held: shown(a.label).slice(0, 40), list: whole(list) };
}
// The entries of a list stand at even distances. Where one is missing in between, the text reader did not see it, and nobody
// may take the next best one because of that.
function whole(list) {
  const rows = [...list].sort((m, n) => m.y - n.y),
    gaps = rows.slice(1).map((o, i) => o.y - rows[i].y),
    pitch = Math.min(...gaps.filter((g) => g >= 10));
  if (rows.length < 3 || !Number.isFinite(pitch)) return list;
  const out = [rows[0]];
  let missed = 0;
  for (const [i, gap] of gaps.entries()) {
    const n = Math.round(gap / pitch);
    if (Math.abs(gap - n * pitch) > pitch * 0.2 * Math.max(1, n - 1)) return list;
    for (let k = 1; k < n; k++, missed++) out.push({ v: "", x: rows[i].x, y: Math.round(rows[i].y + (gap * k) / n), w: rows[i].w, h: rows[i].h, missed: true });
    out.push(rows[i + 1]);
  }
  // Many holes are no holes, but another kind of list.
  return missed && missed <= 2 && missed < rows.length - 1 ? out : list;
}
// What goes behind the picture. `wished` is what the model wrote down for this box before it could see the entries.
const question = (o, wished = "") => ({
  box: o.box || undefined,
  ...(wished ? { youWanted: wished.slice(0, 60) } : {}),
  list: o.list.map((e, i) => i + 1 + ": " + (e.missed ? "??" : e.v.trim().slice(0, 60))),
  now: ASK,
});
// The entry that was named, or null when the model has to look for itself.
function taken(o, said) {
  const n = Number(said?.n);
  if (!Number.isInteger(n) || n < 1 || n > o.list.length) return null;
  let hit = o.list[n - 1];
  if (hit.missed) {
    const words = String(said.entry || "").trim().slice(0, 60);
    if (!words || words.includes("??")) return null;
    hit = { ...hit, v: words };
  }
  if (told.CLOSED.test(hit.v) || said.enough === false) return null;
  return { hit, same: said.same === true, why: String(said.why || "").slice(0, 160) };
}
const step = (o, got, left) => ({
  action: "click",
  label: shown(got.hit.v).slice(0, 100),
  x: Math.round(got.hit.x),
  y: Math.round(got.hit.y),
  effect: "none",
  ...(left ? { left } : {}),
});
// Every list of this page that was opened in this request, with what it offered and what was taken from it. `said`: the taken
// entry stands in the words of the request, so there is nothing to explain about it.
function made(p, acts) {
  if (p.detail || p.cover) return [];
  const now = lists.lines({ whole: (p.items || []).map((o) => o.v).join("\n") }),
    goal = bare(told.figures(p.context?.goal || "")),
    out = new Map();
  for (const [x, fresh] of lists.openers(acts)) {
    const y = acts[acts.indexOf(x) + 1];
    if (!y || y.action !== "click" || lists.spot(x, y) || !["changed", "moved"].includes(y.outcome) || !lists.samePage(now, x.before)) continue;
    const own = bare(y.label),
      took =
        own &&
        (fresh.find((l) => bare(l) === own || (own.length > 1 && (bare(l).includes(own) || own.includes(bare(l))))) ||
          // The text reader missed this entry in the list, and now it stands in the box.
          ((p.items || []).some((i) => Math.abs(i.y - x.y) <= 10 && Math.abs(i.x - x.x) <= 90 && own.length > 1 && bare(i.v).includes(own)) && y.label));
    if (!took || Math.abs(y.x - x.x) > 160 || fresh.filter((l) => /^\d{1,2}$/u.test(l)).length > 9) continue;
    const box = shown(told.field(p, x)).slice(0, 40);
    // The words of an entry as they were read, with their spaces.
    const words = (l) => shown(String(x.after?.whole || "").split("\n").find((v) => v.replace(/\s/gu, "") === l) || l);
    out.set(box || Math.round(x.y), { x, box, took: words(took), offered: [...new Set([...fresh.map(words), words(took)])].slice(0, 12), said: goal.includes(bare(told.figures(took))) });
  }
  return [...out.values()].slice(-4);
}
const note = (p, acts) => {
  const all = made(p, acts);
  return all.length
    ? {
        boxes: all.map((o) => ({ ...(o.box ? { box: o.box } : {}), took: o.took, ...(o.said ? {} : { offered: o.offered }) })),
        now: "You opened these lists and read them to the end. took is set and settled, also if the goal says it in other words. Do not open them again to look for something better or to make sure. offered stands where no entry said just what the goal says: it is all there is, and in the answer you say what you took instead. Go on with the rest.",
      }
    : null;
};
// Opening such a list once more, although nothing the page said since speaks against the choice.
function again(p, acts, s) {
  if (!/click/u.test(s?.action || "") || (p.sent || []).some((x) => x.asked?.code === "all_seen") || (p.asked || []).some((a) => a.code === "all_seen")) return null;
  // While a list stands open, a press goes to one of its entries and not to the box that lies under it.
  if (lists.open(p, acts).length) return null;
  const hit = made(p, acts).find((o) => lists.spot(o.x, s));
  if (!hit) return null;
  // Another entry of it is meant now, in the very words of the list.
  const wants = bare((s.left || "") + " " + (s.then || "")),
    other = hit.offered.some((l) => bare(l) !== bare(hit.took) && bare(l).length > 1 && wants.includes(bare(l)));
  return other ? null : hit;
}
// The short look took nothing from the open list, or says that even the best is not enough. The step after it is told so, and decides.
const tooLittle = (o, said) =>
  said?.enough === false || (said?.n === 0 && said.why)
    ? { ...(o.box ? { box: o.box } : {}), because: String(said.why || "").slice(0, 200), now: "A short look at the list that stands open took none of its entries, for the reason in because. Hold it against the image yourself. If nothing there is enough for what HAS to be (people, size, length, a latest time, a highest price), take none, send, order and book nothing, and answer now what there is, why it is not enough and that nothing was sent off. If something has to be looked up first, such as what is in a thing, open the page that tells it now, note it, and come back. If the goal only leaves this box open, keep what stands in it and go on." }
    : null;
// About to send off a form with an entry that was only the nearest: those boxes, once for one press.
function standIns(p, acts, s, saves) {
  if (!/click/.test(s?.action || "") || !saves) return [];
  const same = (a) => a?.code === "stand_in" && bare(a.tried?.label) === bare(s.label);
  if ((p.asked || []).some(same) || (p.sent || []).some((x) => same(x.asked))) return [];
  return made(p, acts).filter((o) => !o.said).map((o) => ({ ...(o.box ? { box: o.box } : {}), took: o.took, offered: o.offered }));
}
module.exports = { tooLittle, standIns, offered, whole, question, taken, step, made, note, again, shown };
