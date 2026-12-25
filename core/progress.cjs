"use strict";
// What became of each input, judged by comparing pictures, not by guessing
// from recognised words. Works the same when no text could be read.
//
// Two different questions are kept apart:
//  1. Would the app itself stop the task? It ends the session when an input
//     that showed no effect is repeated. Those are never sent.
//  2. Is this a second press of something that already worked? That can be
//     right (next page) or wrong (undoing a choice), so the model is asked.
// Nothing here nominates a target, moves a point or grants a permission.
const {
  changed: newWords,
  forbidden,
  touches,
} = require("./observations.cjs");
const panel = require("./panel.cjs");
const lists = require("./lists.cjs");
const windows = require("./windows.cjs");

// Calibrated on 1440x810 pictures split into 180x101 cells: a caret and a
// clock change 2 to 6 cells, a highlighted button about 75, a new list 790.
const STEP = 8;
const STILL = 0.00045;
const PAGE = 0.02;
const RUN = 8;
// Different inputs in a row without effect before a task has to be concluded.
const HUNG = 6;

const fold = (s) =>
  (s || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\s]/gu, "");
// Keys that only move the mark from one control to the next.
const marks = ["tab", "shifttab", "up", "down", "left", "right"];
const passive = (s) => ["wait", "zoom"].includes(s.action);
const isClick = (s) => !!s.action?.includes("click");

function cells(a, b) {
  if (!a?.length || !b?.length || a.length !== b.length || a.length < 3)
    return null;
  if (a[0] !== b[0] || a[1] !== b[1]) return null;
  let n = 0;
  for (let i = 2; i < a.length; i++) if (Math.abs(a[i] - b[i]) >= STEP) n++;
  return n / (a.length - 2);
}
// "none", "some" (a panel, a highlight), "page" or "unknown".
function difference(before, after) {
  if (!before || !after) return "unknown";
  if (before.frame && before.frame === after.frame) return "none";
  const share = cells(before.grid, after.grid);
  if (share !== null)
    return share <= STILL ? "none" : share >= PAGE ? "page" : "some";
  // Without pictures, words can show a new page or the same one.
  if (newWords(before.words, after.words)) return "page";
  if (before.words && fold(before.words) === fold(after.words)) return "none";
  return "unknown";
}
// Filling a box is a click, the text and Enter, and the app can stop after any
// of them. It gives one verdict for each part that ran. With only one, the text
// never went out, so nothing was typed "in vain".
const verdict =
  /the screen changed\.|no visible change|did not confirm the expected change|something else may have the keyboard/giu;
// An entry of the list that stands open: taking the same one again undoes nothing, it only closes the list.
function entered(p, acts, s) {
  const list = lists.open(p, acts);
  return list.some((o) => Math.abs(o.y - s.y) <= 12 && Math.abs(o.x - s.x) <= (o.w || 0) / 2 + 60);
}
function untyped(s) {
  if (s.action !== "fill" || !s.feedbackInfo?.skipped) return false;
  const said = s.feedback || "";
  if (/only (?:the first \d+ steps|a part) ran/iu.test(said)) return false;
  return (said.match(verdict) || []).length < 2;
}
// Whether the text read on the page is another one now. Undefined if unread.
const reads = (x) =>
  x.before?.words && x.after?.words
    ? fold(x.before.words) !== fold(x.after.words)
    : undefined;
// The app can't always tell whether a page moved, such as below a bar that
// stays or in an empty margin. The two pictures can.
const wentOn = (x) =>
  !!x.feedbackInfo?.confirmed ||
  x.size === "page" ||
  (x.size === "some" && reads(x) === true);
const picture = (p) => ({ frame: p.frame, grid: p.grid, words: p.words, whole: p.whole, short: p.short, top: p.top });
// Windows itself says so when the front window carries another name now. Numbers
// in it can count by themselves, such as new messages or the time of a film.
const plainName = (t) => fold(String(t || "")).replace(/\d/gu, "");
const retitled = (before, after) =>
  !!before?.top && !!after?.top && before.top.id === after.top.id && plainName(before.top.title) !== plainName(after.top.title);
// Pages of one kind can look the same from afar: only a heading and a few names
// are others. Two lines that were not there before are no clock and no misread
// letter, so something did open.
function newLines(before, after) {
  if (!before?.whole || !after?.whole || (before.frame && before.frame === after.frame)) return 0;
  const { like } = require("./panel.cjs"),
    lines = before.whole.split("\n"),
    old = new Set(lines.map(fold));
  // The same line can be read with another letter the next time.
  return after.whole.split("\n").filter((x) => fold(x).length > 1 && !old.has(fold(x)) && !lines.some((y) => like(x, y) >= 0.75)).length;
}
// Lines that did not stand there before, where another number is another line.
function otherLines(before, after) {
  if (!before?.whole || !after?.whole) return 0;
  const { like } = require("./panel.cjs"),
    old = before.whole.split("\n"),
    digits = (v) => v.replace(/\D/gu, "");
  return after.whole.split("\n").filter((x) => fold(x).length > 1 && !old.some((y) => fold(x) === fold(y) || (digits(x) === digits(y) && like(x, y) >= 0.75))).length;
}
const retold = (before, after) => newLines(before, after) >= 2;
// A list opened another list, and its first entry stands where the first entry
// of the old one stood. Several lines are gone and several are new, and the
// press names something else. A switch that now offers the opposite changes its
// own word and perhaps a count, not the lines around it.
const TURNED = 3;
// Windows named another page after the press, however little of it is new to the eye.
const turned = (x) => x.size === "page" || (!!x.opened && (x.action !== "fill" || !!x.submit));
// A press that led to another page. A page with little on it changes few cells,
// but then lines went and others came. An opened menu only adds some.
const ledAway = (x) => turned(x) || (x.size === "some" && newLines(x.before, x.after) >= TURNED && newLines(x.after, x.before) >= TURNED);
// The pages of two entries can differ in no more than a name and a number. What
// was pressed last stands on this page and did not stand on the earlier one, so
// this is the page of another entry. The repeated control itself has to be one
// that leads to other lines, such as back. A switch stays where it is.
function anotherEntry(p, x, last) {
  const name = fold(last?.label || "");
  if (p.detail || !last || last.index <= x.index || !isClick(last) || last.outcome !== "changed" || name.length < 2) return false;
  const on = (v) => (v?.whole || "").split("\n").some((l) => fold(l) === name || (name.length >= 3 && fold(l).includes(name)));
  return newLines(x.before, x.after) >= 2 && newLines(x.after, x.before) >= 2 && on(picture(p)) && !on(x.before) && newLines(last.before, picture(p)) >= 2;
}
function entryOfNext(p, x, s) {
  if (p.detail || !x.label || !s.label || panel.like(x.label, s.label) >= 0.6 || fold(x.label) === fold(s.label)) return false;
  return ["changed", "moved"].includes(x.outcome) && newLines(x.before, picture(p)) >= TURNED && newLines(picture(p), x.before) >= TURNED;
}
// The full screen now. A close-up was cut from the picture before it.
const here = (p) => (p.detail ? p.sent.at(-1) : picture(p));
// A point chosen on a close-up, as a point on the full screen.
function placed(s, zoom) {
  const b = zoom?.box;
  if (!b || !Number.isFinite(s.x) || !Number.isFinite(s.y)) return s;
  return { ...s, x: b.x + (s.x * b.w) / 1000, y: b.y + (s.y * b.h) / 1000 };
}
// Every input so far with the screen before it, the last screen seen before
// the next input, and what that says about it.
function history(p) {
  const now = { ...picture(p), closeup: !!p.detail };
  const views = [...(p.sent || []), now];
  const acts = [];
  let whole;
  for (let i = 0; i < views.length - 1; i++) {
    const s = views[i];
    if (!s.closeup) whole = s;
    if (passive(s) || s.feedbackInfo?.withheld) continue;
    let after;
    for (let j = i + 1; j < views.length; j++) {
      if (!views[j].closeup) after = views[j];
      // An input that was held back did nothing, so the picture after it still tells.
      if (j < views.length - 1 && !passive(views[j]) && !views[j].feedbackInfo?.withheld) break;
    }
    let size = difference(whole, after);
    const opened = retitled(whole, after) ? after.top.title : "";
    if (size === "none" && (opened || retold(whole, after))) size = "some";
    const { confirmed, uncertain } = s.feedbackInfo || {};
    const outcome = confirmed
      ? "changed"
      : size === "page" || size === "some"
        ? "moved"
        : uncertain || size === "none"
          ? "none"
          : "unknown";
    const at = s.closeup ? placed(s, views[i - 1]) : s;
    // The page it opened was a neighbour's, so it did not do what was meant.
    const astray = !!views[i + 1]?.astray;
    acts.push({ ...at, before: whole, after, size, outcome, index: i, astray, opened, untyped: untyped(s) });
  }
  return acts;
}
// Mirrors the app's own list of inputs without a visible effect. It empties
// after a confirmed input, or a click that moved another part of the screen.
// A page that moved is an effect, also when the app could not confirm it.
function hanging(acts) {
  const out = [];
  for (let i = acts.length - 1; i >= 0; i--) {
    const s = acts[i];
    if (s.outcome === "changed" || s.outcome === "unknown") break;
    if (s.action === "scroll" && wentOn(s)) break;
    // The app lets these go on, as long as anything moved.
    if (s.outcome === "moved" && s.action === "key" && marks.includes(s.text)) break;
    if (
      s.outcome === "moved" &&
      isClick(s) &&
      !s.feedbackInfo?.skipped &&
      !/did not confirm the expected change/iu.test(s.feedback || "")
    )
      break;
    out.push(s);
  }
  return out;
}
// How many inputs in a row only led to screens that were already seen in this
// request. Walking a list goes to a new screen every other time. Going round
// in circles never does.
const CIRCLE = 3;
function circling(acts) {
  let n = 0;
  for (let i = acts.length - 1; i >= 0; i--) {
    const s = acts[i];
    if (s.outcome === "none") continue;
    if (s.size !== "page") break;
    const known = acts
      .slice(0, i + 1)
      .some((x) => ["none", "some"].includes(difference(x.before, s.after)));
    if (!known) break;
    n++;
  }
  return n;
}
const pointed = (s) =>
  (isClick(s) || s.action === "fill" || s.action === "ask") &&
  Number.isFinite(s.x) &&
  Number.isFinite(s.y);
function sameTarget(x, s) {
  if (!pointed(x) || !pointed(s)) return false;
  // Another window lay there, or that window shows another page and another name.
  if (x.win && s.win && x.win !== s.win) return false;
  if (x.title && s.title && x.title !== s.title && x.label && s.label && fold(x.label) !== fold(s.label)) return false;
  const dx = Math.abs(x.x - s.x),
    dy = Math.abs(x.y - s.y);
  if (dx <= 12 && dy <= 12) return true;
  // One wide button can be hit far from its middle. The same name further
  // away is another button, as in a list where every row has "열기".
  return !!x.label && fold(x.label) === fold(s.label) && dx <= 60 && dy <= 12;
}
// The press before went beside the words and hit nothing. This one stands on them, so it is no repeat, whatever way the words
// were read. Once it was pressed there as well, it is one.
function closer(p, x, s) {
  if (!isClick(s) || p.detail || Math.hypot(x.x - s.x, x.y - s.y) < 8) return false;
  const on = (i, q, more) => Math.abs(q.x - i.x) <= (i.w || 0) / 2 + more && Math.abs(q.y - i.y) <= (i.h || 0) / 2 + 3 + more,
    items = (p.items || []).filter((i) => i.v);
  return items.some((i) => on(i, s, 0)) && !items.some((i) => on(i, x, 1));
}
// The app tells a click from a double click. Filling a box starts with a click.
const kind = (s) => (s.action === "fill" ? "click" : s.action);
const appSame = (x, s) => kind(x) === kind(s) && sameTarget(x, s);
const insists = (p, s) =>
  (s.again === true &&
    !!p.asked?.some(
      (a) =>
        ["pressed", "same_spot", "typed", "circling", "sent_before"].includes(a.code) &&
        sameTarget(a.tried, s),
    )) ||
  heldBack(p, s) ||
  meansIt(p, s);
// Asked about in this round, and the model answers with the very same press. It
// goes out if it can undo nothing: every time before it opened a page or a list
// that is closed again. A switch, a counter and whatever sends keep their rules.
function meansIt(p, s) {
  if (!isClick(s) || p.detail || (s.effect && s.effect !== "none")) return false;
  if (!p.asked?.some((a) => a.code === "pressed" && a.tried && sameTarget(a.tried, s))) return false;
  const acts = history(p),
    before = acts.filter((x) => isClick(x) && sameTarget(x, s));
  return before.length > 0 && before.every((x) => x.outcome === "changed" && (x.size === "page" || lists.popped(x))) && !(lists.spot(acts.at(-1), s) && lists.open(p, acts).length);
}
// Every press of this control before led to another page, or it is a box that shows one entry of the list it opened.
// A switch, a counter, "put into the basket" and whatever sends are none of that.
function undoesNothing(p, acts, s) {
  if (p.detail || !isClick(s) || (s.effect && s.effect !== "none")) return false;
  const before = acts.filter((x) => isClick(x) && sameTarget(x, s));
  if (!before.length || (lists.spot(acts.at(-1), s) && lists.open(p, acts).length)) return false;
  const opened = lists.openers(acts),
    name = String(s.label || "").replace(/\s/gu, ""),
    box = (x) => name.length > 1 && (opened.get(x) || []).some((l) => panel.like(l, name) >= 0.75);
  // There and back, and there again at once: that is the way round and round.
  const just = acts.filter((x) => !["wait", "zoom"].includes(x.action)).at(-2);
  if (just && isClick(just) && sameTarget(just, s) && !box(just)) return false;
  return before.every((x) => x.outcome === "changed" && (!x.effect || x.effect === "none") && (x.size === "page" || ledAway(x) || box(x)));
}
// A whole round went by because this very press was asked about, and after
// another look the model still wants it. Asking on and on is worse than one
// press too many, as long as that press was seen to do something. What sends,
// pays or deletes has a rule of its own.
function heldBack(p, s) {
  let asked = false;
  for (let i = p.sent.length - 1; i >= 0 && p.sent[i].asked; i--) asked ||= ["pressed", "circling", ...(s.replace ? ["typed"] : [])].includes(p.sent[i].asked.code) && !!p.sent[i].asked.tried && sameTarget(p.sent[i].asked.tried, s);
  return asked && history(p).findLast((x) => sameTarget(x, s))?.outcome === "changed";
}

// A bare plus or minus sign steps a number. Unlike a switch or a "like" with a
// count, one more press goes further and does not undo the one before.
const sign = (s) =>
  /^[+＋]$/u.test(s?.trim() || "") ? "+" : /^[-−–－]$/u.test(s?.trim() || "") ? "-" : "";
function rowNumbers(p, s) {
  if (p.detail || !sign(s.label) || !Number.isFinite(s.x)) return;
  return (p.items || [])
    .filter((o) => Math.abs(o.y - s.y) <= 10 && Math.abs(o.x - s.x) <= 120)
    .map((o) => [Math.round(o.x), o.v.replace(/\D/gu, "")])
    .filter(([, n]) => n);
}
// "Next month" was pressed, and the heading that said January says February now. One more press goes one further.
const ONWARD = /다음|이전|next|prev|[›»→‹«←]|^\W*[<>]\W*$/iu;
function counted(last, s) {
  if (!ONWARD.test(s.label || "") || fold(last.label) !== fold(s.label)) return false;
  const old = lists.lines(last.before), now = lists.lines(last.after), frame = (l) => l.replace(/\d+/gu, "#");
  return [...now].some((l) => /\d/u.test(l) && /\p{L}|\//u.test(l) && !old.has(l) && [...old].some((o) => o !== l && frame(o) === frame(l) && !now.has(o)));
}
// The pictures show it: a number in this very row is another one since the press.
function stepping(p, last, s) {
  if (counted(last, s)) return true;
  if (!sign(s.label) || sign(last.label) !== sign(s.label)) return false;
  const now = rowNumbers(p, s) || [];
  return !!last.numbers?.some(([x, n]) =>
    now.some(([at, m]) => Math.abs(at - x) <= 25 && m !== n),
  );
}

// The very press that led to this screen, proposed again.
function arrivedBy(p, d) {
  if (!d.steps || !d.a?.includes("click") || d.summary?.again || p.detail) return false;
  const last = history(p).at(-1),
    s = d.summary;
  return (
    !!last &&
    isClick(last) &&
    ["changed", "moved"].includes(last.outcome) &&
    !!s.label &&
    fold(last.label) === fold(s.label) &&
    // One more press of a sign or a number goes further, so that is a step.
    !sign(s.label) &&
    !/^[\d\s]*$/u.test(s.label) &&
    !/다음|이전|더\s*보기|next|more|prev/iu.test(s.label) &&
    // On another page the same words can be another thing.
    Math.abs(last.x - s.x) <= 60 &&
    Math.abs(last.y - s.y) <= 12 &&
    reads(last) !== undefined &&
    reads(last)
  );
}
// One press, named by words of the goal itself, turned the page into one that
// shows these words. Nothing else was tried before it.
function landed(p) {
  const acts = history(p).filter((s) => s.action !== "window"),
    last = acts.at(-1),
    name = fold(last?.label);
  return (
    acts.length === 1 &&
    isClick(last) &&
    !last.astray &&
    ["changed", "moved"].includes(last.outcome) &&
    reads(last) === true &&
    [...name].length >= 2 &&
    fold(p.context.goal).includes(name) &&
    fold(p.words).includes(name) &&
    // It has to be another page and not a mark on the same one.
    !panel.sameSurface(p, { ...last, control: last.control || {} })
  );
}
// Since that press other words came to stand at its place, and the new press
// names exactly those. A list that opened under the pointer is no repeat. A
// button that turned into its opposite on the same surface still is one.
function replaced(p, x, s) {
  if (p.detail || !x.label || !s.label || fold(x.label) === fold(s.label)) return false;
  const lines = (p.items || []).filter(
      (o) => Math.abs(o.x - s.x) <= o.w / 2 + 8 && Math.abs(o.y - s.y) <= Math.max(8, o.h / 2 + 4),
    ),
    says = (label) =>
      lines.some((o) => fold(o.v).includes(fold(label)) || panel.like(o.v, label) >= 0.8);
  return (
    !!x.words &&
    says(s.label) &&
    !says(x.label) &&
    !panel.sameSurface(p, { ...x, control: x.control || {} })
  );
}
// The list of one box covers the boxes below it. An entry that was taken from it
// lay where one of those stands now, so pressing there is a first press.
function taken(acts, x, s) {
  if (!isClick(x) || !x.label || !s.label || panel.like(x.label, s.label) >= 0.6) return false;
  // Entries are small and often misread. That the list was there and is gone tells it too.
  const prev = acts.findLast((y) => y.index < x.index && y.action !== "wait");
  return !!prev && lists.popped(prev) && lists.closed(prev, x);
}
// Lists of switches look alike on every page, and the first one stands at the same
// place. The rows say which is which, if the image shows the one that is meant.
function otherRow(p, x, s) {
  if (p.detail || !x.row || !s.row || fold(x.row) === fold(s.row) || panel.like(x.row, s.row) >= 0.6) return false;
  const line = (p.items || []).filter((o) => Math.abs(o.y - s.y) <= 12),
    has = (name) => line.some((o) => fold(o.v).includes(fold(name)) || panel.like(o.v, name) >= 0.7);
  // A short name is often misread. Then it counts that the old one could be read
  // on that page and no longer stands in this line, while something else does.
  const read = fold(x.whole || x.words || "").includes(fold(x.row));
  return !has(x.row) && (has(s.row) || (read && line.length > 1));
}
// Words that went out and stand nowhere on the screen were lost on the way: the
// box opened only after them, or another one took its place. What is there now
// is no box that was tried in vain, so it gets them once more. Where nothing
// moved at all, the box takes no text. Unread means unknown.
function shows(p, text) {
  const { like } = require("./panel.cjs"),
    lines = [...`${p.whole || ""}\n${p.words || ""}`.split("\n"), ...(p.items || []).map((o) => o.v || "")].filter((x) => fold(x)),
    want = fold(text);
  if (p.detail || !lines.length || !want) return undefined;
  const has = (t) => [...lines, p.top?.title || ""].some((x) => fold(x).includes(fold(t)) || like(x, t) >= 0.75);
  // Of a longer text a piece is enough. The window wraps it at other places.
  if (text.length > 60 || text.includes("\n")) {
    const parts = text.split(/\n|[.!?] /u).flatMap((x) => x.match(/.{1,18}(?:\s|$)/gu) || [x]).filter((x) => fold(x).length > 5);
    return !parts.length || parts.some(has);
  }
  return has(text);
}
function lost(p, acts, s) {
  if (shows(p, s.text) !== false) return false;
  const same = acts.filter((x) => x.action === "fill" && !x.untyped && fold(x.text) === fold(s.text));
  // Keys that may have gone to something else are never simply sent again.
  if (/something else may have the keyboard/iu.test(same.at(-1)?.feedback || "")) return false;
  return (
    same.length > 0 && same.length < 3 && same.at(-1).outcome !== "none" && same.filter((x) => sameTarget(x, s)).length < 2
  );
}
// A form that takes nothing says so on the page: too long, already taken, left
// empty. Then the order was never placed, and sending it once more after a change
// is no second one. Without such new words, or with any that sound like a yes,
// what has consequences stays sent once.
const NO = /없(?:습니다|어요|음)|않[습았은]|못\s?[했합]|안\s?[되됩돼]|넘[습을었]|잘못|틀[렸린립]|다시\s*(?:입력|확인|적|써|골라|고르|선택|시도)|(?:입력|선택|확인|적어|써|골라|고쳐|줄여)\s*(?:해\s*)?(?:주세요|주십시오|하세요)|오류|실패|불가|\b(?:invalid|required|error|failed|must|cannot|can't|not (?:valid|allowed|available)|too (?:long|short)|try again)\b/iu,
  YES = /받았|완료|되었|됐|했습니다|했어요|보냈|접수|감사|\b(?:thank|success|confirmed|received|placed|complete|sent|saved|updated|applied|submitted)/iu;
const sentences = (v) => (v?.whole || "").split(/[\n.!?]+/u).map((x) => x.trim()).filter((x) => fold(x).length > 1);
// The page says yes to the last press, in words that did not stand there before.
function accepted(p) {
  const last = history(p).findLast((x) => x.action !== "wait");
  if (!last || !isClick(last) || !last.before?.whole || !last.after?.whole) return false;
  const old = sentences(last.before);
  return sentences(last.after).some((x) => YES.test(x) && !NO.test(x) && !old.some((y) => panel.like(x, y) >= 0.75));
}
// Every press of this request that the page itself said yes to, with its words.
const agreed = (p, acts = history(p)) =>
  acts
    .filter((x) => isClick(x) && (x.size !== "page" || (x.effect && x.effect !== "none")) && x.before?.whole && x.after?.whole)
    .map((x) => {
      const old = sentences(x.before),
        said = sentences(x.after).find((v) => YES.test(v) && !NO.test(v) && !old.some((y) => panel.like(v, y) >= 0.75));
      return said && { act: x, said };
    })
    .filter(Boolean);
const took = (p) => agreed(p).map(({ act, said }) => ({ press: act.label || "", pageSaid: said.slice(0, 80) })).slice(-3);
// Steps since the page last said yes, when all of them only led back to pages
// that were seen before and look as they did then. Otherwise 0.
function sinceYes(p) {
  const acts = history(p),
    from = acts.indexOf(agreed(p, acts).at(-1)?.act);
  if (from < 0) return 0;
  const known = (x, i) => acts.slice(0, from + 2 + i).some((y) => ["none", "some"].includes(difference(y.before, x.after)) && newLines(y.before, x.after) < 2);
  const since = acts.slice(from + 1);
  return since.every(known) ? since.length : 0;
}
// Nothing is written or chosen on this page that loading it again would lose:
// the page said yes to all of it.
function kept(p) {
  const acts = history(p),
    from = acts.indexOf(agreed(p, acts).at(-1)?.act);
  return from >= 0 && !acts.slice(from + 1).some((x) => (x.action === "fill" && !x.submit) || (isClick(x) && x.size === "some" && !turned(x)));
}
// The other way nothing was sent: "order" in a menu only opens the page with the
// form. It is another page then, without a yes, and its boxes were set afterwards.
function notSent(p, kind) {
  const acts = history(p),
    sent = acts.filter((x) => x.action !== "ask" && x.effect === kind);
  if (!sent.length) return false;
  let no = 0;
  return sent.every((at) => {
    if (!at.before?.whole || !at.after?.whole) return false;
    const old = sentences(at.before),
      fresh = sentences(at.after).filter((x) => !old.some((y) => panel.like(x, y) >= 0.75)),
      later = acts.slice(acts.indexOf(at) + 1).filter((x) => !passive(x) && !x.untyped && x.outcome !== "none");
    if (fresh.some((x) => YES.test(x) && !NO.test(x))) return false;
    // Only the word looked like it. It was meant to open a page, and it did.
    if (at.meant === "none" && at.outcome !== "none" && (at.size === "page" || fresh.length >= 2)) return true;
    if (!later.length) return false;
    if (at.action?.includes("click") && at.size !== "none" && fresh.length >= 3 && !fresh.some((x) => NO.test(x) && /오류|실패|error|fail/iu.test(x)))
      return later.some((x) => x.action === "fill" && !x.submit) || later.filter((x) => isClick(x) && x.size !== "page").length >= 2;
    return at.size !== "page" && ++no <= 2 && fresh.some((x) => NO.test(x));
  });
}
// "" when the input may go to the app's own checks, otherwise the reason.
function refuse(p, d) {
  const point = p.detail ? placed(d.summary, p.sent.at(-1)) : d.summary;
  const under = windows.at(p.windows, point.x, point.y)[0];
  const s = under ? { ...point, win: under.id, title: under.title } : point;
  if ((d.a?.includes("click") || s.text === "enter") && forbidden(p.context.goal, touches(s.label)))
    return "forbidden";
  if (s.effect !== "none") {
    if (forbidden(p.context.goal, s.effect)) return "forbidden";
    // A question to another assistant is counted on its own.
    const sent = d.a !== "ask" && resend(p, s, s.effect);
    if (sent) return sent;
  }
  if (passive({ action: d.a })) return "";
  const acts = history(p),
    last = acts.at(-1);
  // Done before this work was taken up again, and other words than the named
  // ones are read there: a misread switch would be turned back.
  if (isClick(s) && s.row && fold(s.row) !== fold(s.label) && p.behind?.some((v) => fold(v).includes(fold(s.row)))) {
    const there = panel.readNow(p, s);
    if (there && panel.like(there, s.label) < 0.8 && !acts.some((a) => sameTarget(a, s))) return "undo";
  }
  if (!last) return "";
  const hung = hanging(acts);
  // A look at the whole opens other ways, so the count starts again there.
  // Drawing and building tell by themselves what they have made, line by line, so they don't count here.
  if (!s.hand && hung.filter((x) => x.index >= (p.plan?.at || 0) && !x.hand).length >= HUNG) return "stuck";
  // Back up to what was already read. Said twice it is sent.
  if (
    p.context.untrustedReadBefore &&
    !p.stepBack &&
    ((d.a === "key" && ["home", "pageup"].includes(s.text)) || (d.a === "scroll" && s.dy < 0)) &&
    !p.asked?.some((a) => a.code === "reread") &&
    acts.some((x) => x.action === "scroll" && x.dy > 0 && x.outcome !== "none")
  )
    return "reread";
  if (d.a === "scroll") {
    const onward = (x) => x.action === "scroll" && x.dy * s.dy > 0;
    // The wheel moves what is under it, so another place is another try.
    const there = (x) => Math.abs(x.x - s.x) <= 150 && Math.abs(x.y - s.y) <= 250;
    if (
      hung.some((x) => onward(x) && there(x)) ||
      (onward(last) && last.size === "none" && there(last))
    )
      return "same_scroll";
    // A film at the end of a page changes the picture without end. The text
    // that stays the same tells it from a page that moves.
    let same = 0;
    while (
      same < acts.length &&
      onward(acts.at(-1 - same)) &&
      !acts.at(-1 - same).feedbackInfo?.confirmed &&
      reads(acts.at(-1 - same)) === false
    )
      same++;
    return same >= 3 ? "same_scroll" : "";
  }
  // The mark that moves can be a thin line, too little to count as a change.
  const moves = marks.includes(s.text) ? 3 : 1;
  if (d.a === "key" && hung.filter((x) => x.action === "key" && x.text === s.text).reduce((n, x) => n + (x.feedbackInfo?.skipped ? 1 : x.times || 1), 0) >= moves) return "same_key";
  if (d.a === "fill") {
    const here = (x) =>
      x.action === "fill" && sameTarget(x, s) && fold(x.text) === fold(s.text);
    if (acts.filter((x) => x.untyped && here(x)).length >= 2) return "not_typed";
    // Three different words in vain say the same about a box as one word twice.
    if (hung.filter((x) => x.action === "fill" && !x.untyped && sameTarget(x, s)).length >= 3) return "same_field";
    if (lost(p, acts, s)) return "";
    // Other words, or another box, are another try.
    if (hung.some((x) => !x.untyped && here(x))) return "same_field";
  }
  // A click that only puts the caret into a box shows nothing, and words for the
  // box are the next step after it. Text that was just typed there is no repeat.
  const refill = (x) => d.a === "fill" && (x.action === "fill" || x.action === "click");
  if (hung.some((x) => appSame(x, s) && !refill(x) && !closer(p, x, s))) return "same_control";
  // Held back twice by the app as well: it stays closed.
  if (p.sent.slice(-3).filter((x) => x.feedbackInfo?.withheld && appSame(x, s)).length >= 2) return "same_control";
  if (isClick(s) && !entered(p, acts, s) && panel.undoes(p, acts, s)) return "undo";
  const sure = insists(p, d.summary),
    round = circling(acts);
  const view = here(p),
    seen = p.detail ? "" : panel.targetNear(p, s)?.label;
  // The words on the control itself changed since it was pressed.
  const relabelled = (x) =>
    !!seen && !!x.control?.label && fold(seen) !== fold(x.control.label);
  if (last.outcome === "moved" && appSame(last, s) && !refill(last)) {
    // The app ends the task if this is still the button it pressed in vain. A
    // list whose lines all gave way to others beside the button is no such case.
    const over = ledAway(last) && !p.detail;
    if (last.size !== "page" && !over) return "same_control";
    if (over && leads(s.label)) return "";
    const other =
      relabelled(last) ||
      (last.label && s.label && fold(last.label) !== fold(s.label));
    return other || sure ? "" : "same_spot";
  }
  // Correcting a box, typing after a click into it or opening what was just
  // selected are not repeats. Undoing a switch with a double click is.
  const again = (x) =>
    !x.astray &&
    !taken(acts, x, s) &&
    !x.untyped &&
    sameTarget(x, s) &&
    !replaced(p, x, s) &&
    !otherRow(p, x, s) &&
    !entryOfNext(p, x, s) &&
    (x.action === s.action
      ? d.a !== "fill" || (x.text === s.text && !alone(x))
      : isClick(x) && isClick(s) && relabelled(x));
  // The words went in behind others that stood there. Now they are to stand there alone.
  const alone = (x) => !!s.replace && !x.replace && !s.submit;
  if (
    d.a === "fill" &&
    !sure &&
    acts.some(
      (x) =>
        x.action === "fill" &&
        !x.untyped &&
        x.outcome !== "none" &&
        x.text === s.text &&
        !alone(x) &&
        (round >= CIRCLE - 1 || difference(x.before, view) !== "page"),
    )
  )
    return "typed";
  // A box was opened and something was chosen in it, and now it shows another
  // thing than what was pressed there: the press hit the neighbour. Opening the
  // box once more is how that is put right.
  const opened = acts.at(-2);
  if (!p.detail && isClick(s) && opened && isClick(last) && last.label && again(opened) && !again(last) && last.outcome === "changed" && s.label && fold(s.label) !== fold(opened.label) && fold(last.label) !== fold(s.label)) {
    const shows = fold(s.label), chosen = fold(last.label), n = /^\d+$/u.test(chosen);
    const right = n ? (shows.match(/\d+/gu) || []).some((v) => +v === +chosen) : shows.includes(chosen) || chosen.includes(shows) || panel.like(s.label, last.label) >= 0.6;
    if (!right && (p.items || []).some((o) => fold(o.v).includes(shows) && Math.abs(o.y - s.y) <= 14)) return "";
  }
  // An entry of the list that stands open is a choice, also when it was taken before.
  if (isClick(s) && lists.onEntry(p, acts, s, panel.like)) return "";
  // The list of this box stands open. Its entries are the next step.
  if (!sure && isClick(s) && !p.sent.at(-1).asked && lists.spot(last, s) && lists.open(p, acts).length) return "pressed";
  // Opening the list of a box once more after a choice was taken from it, to
  // take another entry that the model names. That commits nothing by itself and
  // is how a wrong choice is put right.
  if (!p.detail && isClick(s) && isClick(last) && !lists.popped(last)) {
    const before = acts.filter((x) => lists.popped(x) && lists.spot(x, s));
    const wants = String((s.left || "") + " " + (s.note || "")).replace(/\s/gu, ""),
      shows = String(s.label || "").replace(/\s/gu, "");
    if (before.length === 1 && lists.gained(before[0].before, before[0].after).some((l) => l.length > 1 && wants.includes(l) && !shows.includes(l))) return "";
  }
  // The same where the model writes down which entry it wants instead, however long ago the box was opened: an entry that this
  // list has and that was never taken from it.
  const other = !p.detail && isClick(s) && fold(/^\s*>\s*([^|]+)/u.exec(s.then || "")?.[1] || "");
  if (other && other.length > 1 && !fold(s.label).includes(other)) {
    const opens = acts.filter((x) => lists.popped(x) && lists.spot(x, s));
    if (opens.some((x) => lists.gained(x.before, x.after).some((l) => fold(l).includes(other))) && !opens.some((x) => fold(acts[acts.indexOf(x) + 1]?.label).includes(other))) return "";
  }
  if (last.outcome === "none" && closer(p, last, s) && !acts.some((x) => again(x) && !closer(p, x, s))) return "";
  let run = 0;
  while (run < acts.length && again(acts.at(-1 - run))) run++;
  if (run) {
    if (run >= RUN) return "loop";
    // Turning pages: the rest of the screen was replaced. A control that now
    // offers the opposite action on the same page is a choice being undone.
    const turned =
      last.size === "page" &&
      !(relabelled(last) && panel.sameSurface(p, last));
    const steps = stepping(p, last, s);
    // It was pressed and changed right there, yet it still goes by the same
    // words. In a row that has its own name such words often say the state, and
    // they were misread. A closer look tells, and it presses nothing.
    if (
      !steps &&
      p.canZoom &&
      !p.detail &&
      isClick(last) &&
      isClick(s) &&
      last.outcome === "changed" &&
      ["none", "some"].includes(last.size) &&
      fold(s.label).length >= 2 &&
      fold(last.label) === fold(s.label) &&
      s.row &&
      fold(s.row) !== fold(s.label) &&
      !p.sent.slice(last.index + 1).some((x) => x.action === "zoom")
    )
      return "look_closer";
    return turned || last.again || sure || steps || (run < 2 && undoesNothing(p, acts, s)) ? "" : "pressed";
  }
  // Pages of one kind differ only in a heading and a few lines. A control that
  // led away from one of them, such as back or a page number, is a new step on
  // the next one. A switch stays where it is and is never meant here.
  const elsewhere = (x, size) => size === "some" && !p.detail && ledAway(x) && x.outcome === "changed" && retold(x.before, picture(p));
  // A menu or "back" that leads to another page, pressed from a page that reads
  // otherwise than the one it was pressed on before, is a new step. So is the
  // same button after a box above it was corrected, and one more try where the
  // page has hung for two waits.
  const newWay = (x) => !p.detail && x.index !== last.index && round < CIRCLE - 1 && (ledAway(x) || x.size === "page") && (ledAway(last) || last.size === "page") && otherLines(x.before, view) >= 2;
  const corrected = !p.detail && isClick(s) && last.action === "fill" && !last.submit && !last.untyped && last.outcome !== "none";
  const hangs = p.sent.length > 2 && p.sent.slice(-2).every((x) => x.action === "wait" && !x.asked) && isClick(s);
  if (corrected || hangs) return "";
  const earlier = acts
    .filter((x) => again(x) && !anotherEntry(p, x, last) && !newWay(x))
    .map((x) => ({ x, size: difference(x.before, view) }))
    .filter(({ x, size }) => size === "none" || (size === "some" && !elsewhere(x, size)));
  if (earlier.filter(({ size }) => size === "none").length >= 3) return "loop";
  if (!earlier.length || sure) return "";
  if (round >= CIRCLE) return "circling";
  // Going to a page a second time, or opening a box once more, takes one step. Asking about it takes as long.
  if (earlier.length < 2 && undoesNothing(p, acts, s)) return "";
  return earlier.some(({ x }) => x.again) ? "" : "pressed";
}
// The last input showed no effect, so a claim of success has no evidence. A
// page that doesn't move any further is at its end, and that takes nothing away
// from what was read on it.
function unproven(p) {
  const acts = history(p),
    last = acts.findLast((x) => x.action !== "window" && (x.action !== "key" || x.text === "enter") && (x.action !== "scroll" || wentOn(x)));
  if (last?.outcome !== "none") return false;
  // The page had said yes before, and this input only looked for more signs of it.
  return !((last.action === "right_click" || p.unshown || p.sent.some((x) => x.unshown)) && agreed(p, acts).length);
}
// What came up on this page with the last press that hands something in or saves it. That is the page's reply,
// also where the text reader garbled it, and nobody can tell from one image which lines are new.
function replied(p, acts = history(p)) {
  if (p.detail) return null;
  const k = acts.findLastIndex((x) => isClick(x) && x.effect && x.effect !== "none" && x.meant !== "none" && !x.astray),
    x = acts[k];
  if (!x?.before?.whole || x.size === "page" || ["none", "unknown"].includes(x.outcome)) return null;
  if (acts.slice(k + 1).some((y) => y.outcome !== "none" && !["wait", "scroll", "zoom"].includes(y.action))) return null;
  const old = x.before.whole.split("\n"),
    pairs = (v) => { const t = fold(v); return Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)); },
    typed = new Set(acts.filter((y) => y.action === "fill").flatMap((y) => pairs(y.text))),
    own = (v) => { const n = pairs(v); return n.length > 0 && n.filter((t) => typed.has(t)).length >= n.length * 0.6; },
    fresh = String(p.whole || "").split("\n").filter((v) => fold(v).length > 2 && !old.some((y) => panel.like(v, y) >= 0.6) && !own(v)).slice(0, 5);
  return fresh.length ? { press: x.label || "", newLines: fresh, yes: fresh.some((v) => YES.test(v) && !NO.test(v) && !SURE.test(v)) } : null;
}
// Tell the model what the pictures show, without coordinates.
function annotate(p) {
  const acts = history(p),
    rows = p.context.sent,
    came = replied(p, acts);
  if (came)
    p.context.untrustedPageReply = {
      press: came.press,
      newLines: came.newLines,
      now: came.yes
        ? "These lines came up on the page with that press. They say that it was taken, and that is the proof: this part is done, and no closer look is needed. If nothing else of the goal is open, answer now with result."
        : "That press went out, and these lines came up on the page with it. They are its reply, though a rough text reader may have garbled them: read them on the image. If they say it was taken, that part is done and is not pressed again. If they name something missing or wrong, set that right first.",
    };
  for (const s of acts) {
    const row = rows?.[s.index];
    if (!row) continue;
    if (s.action === "scroll" && !s.feedbackInfo?.confirmed && s.outcome !== "unknown") {
      delete row.feedback;
      row.change = wentOn(s)
        ? "the page moved on"
        : "the page did not move, so this is its end or another part has to be scrolled";
    } else if (s.untyped) {
      delete row.feedback;
      row.change = "only the click was sent, the text was NOT typed";
    } else if (s.outcome === "none") row.noReaction = true;
    else if (s.outcome === "moved" && !s.feedbackInfo?.skipped) {
      delete row.feedback;
      row.change = s.opened ? "opened: " + s.opened : ledAway(s) ? "other lines stand on the page now" : "only elsewhere on screen";
    }
  }
  const led = acts.at(-1);
  if (led?.action === "fill" && rows?.[led.index] && lost(p, acts, led)) {
    delete rows[led.index].feedback;
    rows[led.index].change =
      "the screen changed, but the words are nowhere on it. If an empty box is open now, they went out before it was ready: fill that box with them. If these are the results, use them.";
  }
  if (led && !p.detail && isClick(led) && led.size === "page" && led.outcome === "changed") {
    const title = panel.neighbour(p.items, led.label);
    if (title)
      p.context.maybeWrongPage = {
        pressed: led.label,
        titleHere: title,
        now: "These are two different names. If the goal means the one you pressed, the click hit the neighbouring row: go back and open the right one first. Do nothing on this page.",
      };
  }
  if (hanging(acts).length >= 2)
    p.context.caution =
      "Two inputs in a row had no effect. Look closely first. Only choose a control that is certain to react.";
  // The plan of the step before still names the control that did nothing, and a
  // model follows its own plan. So it is told before it decides, not after.
  else if (led && !p.detail && isClick(led) && led.outcome === "none" && led.label)
    p.context.caution = `The press on "${led.label}" changed nothing, so that control is closed for now, even if leftSoFar still names it. If it is a box to write in, fill it. Otherwise get the same thing another way: the same words in a menu, another link that can hold it, or the search box.` +
      ((o) => (o ? ` The same name stands once more on this image, at x ${Math.round(o.x)}, y ${Math.round(o.y)}: press that one first.` : ""))(twin(p, led)) +
      ((n) => (n.length ? ` Not pressed yet and named like the goal on this image: ${n.map((v) => `"${v}"`).join(", ")}.` : ""))(namedLike(p));
  if (p.detail) return;
  if (circling(acts) >= CIRCLE)
    p.context.circling =
      "Your last steps only led back to screens already seen in this request. The goal is not on them. Now do something that was not done yet.";
  const [a, b] = acts.slice(-2);
  if (
    b &&
    isClick(a) &&
    isClick(b) &&
    a.effect === "none" &&
    b.effect === "none" &&
    difference(a.before, picture(p)) === "none" &&
    !["none", "unknown"].includes(difference(b.before, picture(p)))
  )
    p.context.justReturned =
      "Back on the view before step " +
      (a.index + 1) +
      ". Do not repeat that detour. Finish if the goal is met or use a different relevant control.";
}
// The control that leads to the rest of a list, unless this request went there already.
// A button that sends a form off or keeps it, on a page whose boxes this request
// has just filled in or set.
const SAVES = /^(?:(?:신청|예약|주문|접수|등록|저장|제출|구매|결제|완료|확정|전송)(?:\s*하기)?|(?:맡기|보내|남기|올리|담|사)기|(?:적어|담아|모아|넣어)\s*(?:두기|놓기)|save|submit|send|order|book(?: now)?|apply|register|buy(?: now)?|place order)$/iu;
// What this request filled in or set on the page that stands here. A form keeps
// it while another page is looked at in between: the words still stand in it.
function madeHere(p, acts) {
  const from = acts.findLastIndex(turned) + 1,
    now = lists.lines(picture(p)),
    all = fold([...now].join("\n")),
    stands = (x) => { const w = fold(x.action === "fill" ? x.text : x.label); return w.length > 1 && all.includes(w); };
  return acts.filter((x, i) => i >= from || ((x.action === "fill" || isClick(x)) && stands(x) && lists.samePage(now, x.before)));
}
function keeps(p, s) {
  if (!SAVES.test(String(s.label || "").trim())) return false;
  const acts = history(p),
    here = madeHere(p, acts);
  // Going from page to page through a menu sets nothing.
  return here.some((x) => x.action === "fill" && !x.submit && !x.untyped) || here.filter((x) => isClick(x) && x.size === "some" && !ledAway(x)).length >= 2;
}
// The same under any other name, "rent" or "hand in", unless it is one of the
// choices of a menu that was just opened.
function sendsOff(p, s) {
  if (keeps(p, s)) return true;
  if (!/^\S{1,6}\s?\S{0,6}기$/u.test(String(s.label || "").trim())) return false;
  const acts = history(p),
    last = acts.at(-1),
    here = madeHere(p, acts);
  return (
    !!last && newLines(last.before, picture(p)) < 2 && !here.some((x) => fold(x.label) === fold(s.label) && sameTarget(x, s)) &&
    (here.some((x) => x.action === "fill" && !x.submit && !x.untyped) || here.filter((x) => isClick(x) && x.size === "some").length >= 2)
  );
}
// A press with a consequence while one of the same kind went out before. Never
// after a sign that it was taken. "Really delete?" is the same step once more.
// "Order" and then "pay" are two steps of one order, and a press that nothing
// followed was none: there the model says what the image shows.
const SURE = /까요|습니까|하시겠|정말|되돌릴\s*수|계속하(?:려면|시)|\b(?:are you sure|really|confirm)/iu;
function resend(p, s, kind) {
  const acts = history(p),
    sent = acts.filter((x) => x.action !== "ask" && x.effect === kind),
    any = (p.sent || []).filter((x) => x.action !== "ask" && x.effect === kind);
  if (!any.length || notSent(p, kind)) return "";
  if (!sent.length || any.length > 2) return "consequence";
  const old = sentences(sent[0].before),
    fresh = sentences(picture(p)).filter((x) => !old.some((y) => panel.like(x, y) >= 0.75));
  if (fresh.some((x) => YES.test(x) && !NO.test(x) && !SURE.test(x))) return "consequence";
  const at = sent.at(-1),
    before = sentences(at.before);
  if (at.index === acts.at(-1).index && any.length < 2 && fresh.some((x) => SURE.test(x) && !before.some((y) => panel.like(x, y) >= 0.75))) return "";
  if (at.outcome !== "none" && (!s.label || !at.label || fold(at.label) === fold(s.label))) return "consequence";
  return insists(p, s) ? "" : "sent_before";
}
// Controls on this image that carry a word of the request and were not pressed
// yet. After a press that did nothing a person looks for exactly these.
const FILLER = /^(?:알려|해줘|해서|주세|그리|그런|그럼|중에|제일|가장|있는|있어|있으|없으|어떻|얼마|언제|어디|무엇|뭐가|누구|이랑|하고|그걸|그거|이거|저거|이걸|걸로|세개|두개|한개|보여|찾아|확인|해놔|내일|오늘|모레|다음|이전|처음|거기|여기|좀더|같은|대한|에서|으로|까지|부터|하나|그냥|우리|나는|내가)/u;
// The very same name in another place, such as in the menu and in the list.
const twin = (p, s) =>
  p.items?.find((o) => fold(o.v) === fold(s.label) && fold(s.label) && (Math.abs(o.x - s.x) > 40 || Math.abs(o.y - s.y) > 25) && !p.sent.some((a) => a.action?.includes("click") && Math.abs(a.x - o.x) <= 25 && Math.abs(a.y - o.y) <= 12));
function namedLike(p) {
  const words = [...new Set(((p.context?.goal || "").match(/[가-힣]{2,}/gu) || []).filter((w) => !FILLER.test(w)).map((w) => w.slice(0, 2)))],
    done = (p.sent || []).map((s) => fold(s.label || "")).filter(Boolean),
    named = (v) => words.some((w) => new RegExp("(?:^|\\s)" + w, "u").test(v));
  return [...new Set((p.items || []).map((o) => String(o.v || "").trim()).filter((v) => v.length >= 2 && v.length <= 14 && !/[.,:\d]/u.test(v) && named(v) && !done.some((d) => d === fold(v) || (d.length > 1 && fold(v).includes(d)))))].slice(0, 3);
}
const FURTHER = /^(?:다음\s*(?:페이지|쪽|목록)|(?:목록\s*)?더\s*보기|더\s*불러오기|next(?:\s*page)?|(?:load|show|view|see)\s*more)\s*[>›»▶▸→]?$/iu;
const PAGER = /^(?:이전\s*(?:페이지|쪽|목록)|(?:이전|지난|다음|앞|뒤)\s*(?:달|주|해|날|년도?|월)|(?:prev(?:ious)?|next)(?:\s*(?:page|month|week|day|year))?|[>›»▶▸→<‹«◀◂←])$/iu;
const leads = (v) => FURTHER.test(String(v || "").trim()) || PAGER.test(String(v || "").trim());
// Pressed on this very view already, it led on from here before. On the page that
// came after it the same control leads one page further.
function onward(p) {
  const o = p.items?.find((o) => FURTHER.test(String(o.v).trim()));
  if (!o || p.detail) return null;
  // The app held the press back, so it will not go out the next time either.
  if (p.sent.slice(-2).some((x) => x.feedbackInfo?.withheld && FURTHER.test(String(x.label || "").trim()))) return null;
  const past = history(p).filter((x) => FURTHER.test(String(x.label || "").trim()));
  return past.length >= 4 || past.some((x) => ["none", "unknown"].includes(difference(x.before, here(p)))) ? null : o;
}
const goesOn = (p) => onward(p)?.v || "";
// The line that this request typed into the same box and that was not sent off since.
function holds(p, s) {
  if (p.detail || s.text.includes("\n")) return "";
  const acts = history(p),
    view = here(p);
  const at = acts.findLast((x) => x.action === "fill" && !x.untyped && sameTarget(x, s));
  if (!at || at.submit || at.text.includes("\n") || difference(at.before, view) === "page") return "";
  return fold(at.text) === fold(s.text) ? "" : at.text;
}
// A sum, a choice of the best or a count is only right with the whole list.
const WHOLE = /얼마|합쳐|합해|합계|합치|다\s*해서|모두|모든|전부|총|가장|제일|최저|최고|비교|(?:더|덜)\s*\S+[은는한]\s|몇\s*(?:개|가지|명|곳|권|군데|종류)|[싼큰]\s|저렴|비싼|많은|적은|빠른|늦은|total|cheapest|how many|altogether|all of/iu;
const needsAll = (p) => WHOLE.test(p.context?.goal || "");
// The price of one named thing stands in its own row, so for that alone no
// further page has to be opened.
const LIST = /합쳐|합해|합계|합치|다\s*해서|둘\s*다|모두|모든|전부|총|가장|제일|최저|최고|비교|몇\s*(?:개|가지|명|곳|권|군데|종류)|저렴|total|cheapest|how many|altogether|all of/iu;
const needsList = (p) => LIST.test(p.context?.goal || "");
module.exports = {
  HUNG,
  accepted,
  took,
  sinceYes,
  kept,
  holds,
  needsAll,
  needsList,
  keeps,
  sendsOff,
  namedLike,
  notSent,
  resend,
  replied,
  onward,
  goesOn,
  wentOn,
  cells,
  difference,
  history,
  hanging,
  circling,
  ledAway,
  sameTarget,
  arrivedBy,
  landed,
  refuse,
  insists,
  rowNumbers,
  unproven,
  annotate,
  passive,
  marks,
  shows,
};
