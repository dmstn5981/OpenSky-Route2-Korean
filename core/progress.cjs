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
const picture = (p) => ({ frame: p.frame, grid: p.grid, words: p.words, whole: p.whole, top: p.top });
// Windows itself says so when the front window carries another name now. Numbers
// in it can count by themselves, such as new messages or the time of a film.
const plainName = (t) => fold(String(t || "")).replace(/\d/gu, "");
const retitled = (before, after) =>
  !!before?.top && !!after?.top && before.top.id === after.top.id && plainName(before.top.title) !== plainName(after.top.title);
// Pages of one kind can look the same from afar: only a heading and a few names
// are others. Two lines that were not there before are no clock and no misread
// letter, so something did open.
function retold(before, after) {
  if (!before?.whole || !after?.whole || (before.frame && before.frame === after.frame)) return false;
  const { like } = require("./panel.cjs"),
    lines = before.whole.split("\n"),
    old = new Set(lines.map(fold));
  // The same line can be read with another letter the next time.
  return after.whole.split("\n").filter((x) => fold(x).length > 1 && !old.has(fold(x)) && !lines.some((y) => like(x, y) >= 0.75)).length >= 2;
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
// The app tells a click from a double click. Filling a box starts with a click.
const kind = (s) => (s.action === "fill" ? "click" : s.action);
const appSame = (x, s) => kind(x) === kind(s) && sameTarget(x, s);
const insists = (p, s) =>
  s.again === true &&
  !!p.asked?.some(
    (a) =>
      ["pressed", "same_spot", "typed", "circling"].includes(a.code) &&
      sameTarget(a.tried, s),
  );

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
// The pictures show it: a number in this very row is another one since the press.
function stepping(p, last, s) {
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
// Words that went out and stand nowhere on the screen were lost on the way: the
// box opened only after them, or another one took its place. What is there now
// is no box that was tried in vain, so it gets them once more. Where nothing
// moved at all, the box takes no text. Unread means unknown.
function shows(p, text) {
  const { like } = require("./panel.cjs"),
    lines = [...`${p.whole || ""}\n${p.words || ""}`.split("\n"), ...(p.items || []).map((o) => o.v || "")].filter((x) => fold(x)),
    want = fold(text);
  if (p.detail || !lines.length || !want) return undefined;
  return [...lines, p.top?.title || ""].some((x) => fold(x).includes(want) || like(x, text) >= 0.75);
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
// "" when the input may go to the app's own checks, otherwise the reason.
function refuse(p, d) {
  const point = p.detail ? placed(d.summary, p.sent.at(-1)) : d.summary;
  const under = windows.at(p.windows, point.x, point.y)[0];
  const s = under ? { ...point, win: under.id, title: under.title } : point;
  if (d.a?.includes("click") && forbidden(p.context.goal, touches(s.label)))
    return "forbidden";
  if (s.effect !== "none") {
    if (forbidden(p.context.goal, s.effect)) return "forbidden";
    // A question to another assistant is counted on its own.
    if (d.a !== "ask" && p.sent.some((x) => x.action !== "ask" && x.effect === s.effect)) return "consequence";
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
  if (hung.filter((x) => x.index >= (p.plan?.at || 0)).length >= HUNG) return "stuck";
  // Back up to what was already read. Said twice it is sent.
  if (
    p.context.untrustedReadBefore &&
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
  if (d.a === "key" && hung.some((x) => x.action === "key" && x.text === s.text)) return "same_key";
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
  const refill = (x) => d.a === "fill" && x.action === "fill";
  if (hung.some((x) => appSame(x, s) && !refill(x))) return "same_control";
  if (isClick(s) && panel.undoes(p, acts, s)) return "undo";
  const sure = insists(p, d.summary),
    round = circling(acts);
  const view = here(p),
    seen = p.detail ? "" : panel.targetNear(p, s)?.label;
  // The words on the control itself changed since it was pressed.
  const relabelled = (x) =>
    !!seen && !!x.control?.label && fold(seen) !== fold(x.control.label);
  if (last.outcome === "moved" && appSame(last, s) && !refill(last)) {
    // The app ends the task if this is still the button it pressed in vain.
    if (last.size !== "page") return "same_control";
    const other =
      relabelled(last) ||
      (last.label && s.label && fold(last.label) !== fold(s.label));
    return other || sure ? "" : "same_spot";
  }
  // Correcting a box, typing after a click into it or opening what was just
  // selected are not repeats. Undoing a switch with a double click is.
  const again = (x) =>
    !x.astray &&
    !x.untyped &&
    sameTarget(x, s) &&
    !replaced(p, x, s) &&
    (x.action === s.action
      ? d.a !== "fill" || x.text === s.text
      : isClick(x) && isClick(s) && relabelled(x));
  if (
    d.a === "fill" &&
    !sure &&
    acts.some(
      (x) =>
        x.action === "fill" &&
        !x.untyped &&
        x.outcome !== "none" &&
        x.text === s.text &&
        (round >= CIRCLE - 1 || difference(x.before, view) !== "page"),
    )
  )
    return "typed";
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
    return turned || last.again || sure || steps ? "" : "pressed";
  }
  const earlier = acts
    .filter(again)
    .map((x) => ({ x, size: difference(x.before, view) }))
    .filter(({ size }) => size === "none" || size === "some");
  if (earlier.filter(({ size }) => size === "none").length >= 3) return "loop";
  if (!earlier.length || sure) return "";
  if (round >= CIRCLE) return "circling";
  return earlier.some(({ x }) => x.again) ? "" : "pressed";
}
// The last input showed no effect, so a claim of success has no evidence. A
// page that doesn't move any further is at its end, and that takes nothing away
// from what was read on it.
function unproven(p) {
  return (
    history(p).findLast((x) => !["window", "key"].includes(x.action) && (x.action !== "scroll" || wentOn(x)))?.outcome ===
    "none"
  );
}
// Tell the model what the pictures show, without coordinates.
function annotate(p) {
  const acts = history(p),
    rows = p.context.sent;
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
      row.change = s.opened ? "opened: " + s.opened : "only elsewhere on screen";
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
module.exports = {
  HUNG,
  cells,
  difference,
  history,
  hanging,
  circling,
  sameTarget,
  arrivedBy,
  landed,
  refuse,
  insists,
  rowNumbers,
  unproven,
  annotate,
  passive,
};
