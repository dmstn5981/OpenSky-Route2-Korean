"use strict";
// When a way leads nowhere, one more try of the same kind is no help. Then the
// task stops acting for a moment and is looked at as a whole: what is wanted in
// the end, what all failures have in common, which kind of way is closed for
// good, and which other kinds there are. Nothing here knows a site, a program
// or a kind of task. It counts what the pictures say about each input, and the
// ways themselves come from the model.
const { history, circling, ledAway, marks, wentOn, accepted, took, difference } = require("./progress.cjs");
const { like } = require("./panel.cjs");
const { lines, gained, popped, closed, spot } = require("./lists.cjs");

// Points since the last look at the whole. Three mean that it is time again:
// two inputs without any effect, or one and a round of refused ideas.
const DUE = 3;
// Also a long way that seems to go well is held against the goal now and then.
const FAR = 16;
// So often in one request. After that it ends with what was found.
const MOST_LOOKS = 6;
// Looks in a row after which nothing at all moved on the screen.
const MOST_DRY = 3;
const SAME = 0.72;

// Refusals that say: this was tried already, or leads nowhere.
const VAIN = new Set("same_control same_field same_scroll same_spot same_zoom same_key pressed typed circling loop stuck waiting gave_up dead_control no_key no_browser no_search".split(" "));
const since = (p) => p.plan?.at || 0;
const emptied = (p, i) => (p.sent[i + 1] ? p.sent[i + 1].emptied : p.context?.nothingFound);
// The text of this page was read before in this task, so nothing new came up.
// A list of choices that opened under a box, and one of them taken: the page
// looks as before except for the one word in the box, which is often misread.
function chose(acts, a) {
  const prev = acts.findLast((x) => x.index < a.index);
  return !!prev && !!a.action?.includes("click") && popped(prev) && closed(prev, a);
}
const opens = (acts, a) => popped(a) && !acts.some((x) => x.index < a.index && x.action?.includes("click") && spot(x, a));
// Filling in a form: a box written, its list opened, a choice taken.
const forward = (acts, a) => (a.action === "fill" && !a.submit) || chose(acts, a) || opens(acts, a);
function been(acts, a) {
  const now = lines(a.after);
  if (now.size < 3 || forward(acts, a)) return false;
  return acts.some((x) => {
    if (x.index >= a.index || (x.before?.top && a.after.top && x.before.top.title !== a.after.top.title)) return false;
    const old = lines(x.before);
    // One line is another one now, and it is what was just chosen: a box was set.
    const set = bare(a.action === "fill" ? a.text : a.label);
    if (set && [...now].some((l) => !old.has(l) && (l.includes(set) || like(l, set) >= 0.75))) return false;
    return old.size > 2 && [...now].filter((l) => !old.has(l)).length <= 1 && [...old].filter((l) => !now.has(l)).length <= 1;
  });
}
// Back from a page that was new is how a list is worked through. Only going
// from one known page to the next leads nowhere.
const fromNew = (acts, a) => {
  const led = acts.findLast((x) => x.index < a.index && x.outcome !== "none");
  return !!led && ledAway(led) && !been(acts, led);
};
function points(p) {
  // What was seen before an answer came is seen with other eyes afterwards, so
  // going back to it is progress and no circle.
  const told = p.sent.findLastIndex((s) => !s.asked && s.action === "ask"),
    acts = history(p).filter((a) => a.index > told);
  let n = 0;
  for (let i = since(p); i < p.sent.length; i++) {
    const s = p.sent[i];
    // A round in which every idea was refused.
    if (s.asked) {
      n += 2;
      continue;
    }
    // With an answer from somebody who may know, everything is open again.
    if (s.action === "ask") {
      n = 0;
      continue;
    }
    // Ideas of this round that were turned down before one was good enough.
    n += Math.min(2, s.vain || 0);
    const a = acts.find((x) => x.index === i);
    if (!a) continue;
    if (a.outcome === "none") n += 1.5;
    else if (a.action === "fill" && emptied(p, i)) n += 1;
    else if (a.action !== "scroll" && !forward(acts, a) && ((a.size === "page" && circling(acts.slice(0, acts.indexOf(a) + 1))) || been(acts, a)) && !fromNew(acts, a)) n += 1;
    // One after another of the same kind: another name on a page that looks alike.
    // As long as each of them gives a fact that was written down, it is the way the goal needs.
    else if (a.opened && a.size === "some") n += wrote(p, i) ? 0 : 0.5;
    // Something new came up and less is left to do, so this way may lead there.
    else if (!s.left || s.left !== p.sent[i - 1]?.left) n = Math.max(0, n - 1);
  }
  return n;
}
// A control that did nothing twice does nothing the third time, wherever it is
// shown again. Once is enough when a look at the whole gave that way up. It ends
// when something was cleared away in between.
const bare = (v) => String(v || "").replace(/\s/gu, "");
const givenUp = (p, label) => bare(label).length >= 4 && (p.plan?.closed || []).some((w) => bare(w).includes(bare(label)));
const cleared = (x) => ["window", "open"].includes(x.action) || (x.action === "key" && x.text === "esc");
// The same words stand a second time on this page, in the menu at the top and in the list below it, and only one of
// the two was tried. That is another control with a chance of its own. Two such chances are enough for one name.
const MANY_PLACES = 3;
function another(p, s, same) {
  if (!Number.isFinite(s.x) || !Number.isFinite(s.y)) return false;
  const apart = (a, b) => !Number.isFinite(a.x) || Math.abs(a.x - b.x) > 45 || Math.abs(a.y - b.y) > 45,
    tried = same.filter((a) => a.outcome === "none"),
    spots = [];
  for (const a of tried) if (!spots.some((q) => !apart(a, q))) spots.push(a);
  return spots.length > 0 && spots.length < MANY_PLACES && spots.every((q) => Number.isFinite(q.x) && apart(q, s)) && named(p, s) && tried.length < 2 * MANY_PLACES;
}
// Its words, or most of them, were read right there.
const named = (p, s) => (p.items || []).some((i) => Math.abs(i.y - s.y) <= 16 && Math.abs(i.x - s.x) <= i.w / 2 + 14 && like(i.v, s.label) >= 0.6);
// The words stand right at this point, and the press before went past them on the same page, onto bare ground. That
// says nothing about the control.
function beside(p, s, a) {
  const at = (p.items || []).find((i) => within(i, s, 0) && like(i.v, s.label) >= 0.6);
  return !!at && Number.isFinite(a.x) && !within(at, a, 2) && Math.abs(a.y - at.y) <= 45 && !(p.items || []).some((i) => within(i, a, 1)) && difference(a.before, picture(p)) === "none";
}
// The picture that is seen now, in the form in which each step keeps its own.
const picture = (p) => ({ frame: p.frame, grid: p.grid, words: p.words, whole: p.whole, short: p.short, top: p.top });
const within = (i, q, more) => Math.abs(q.x - i.x) <= i.w / 2 + more && Math.abs(q.y - i.y) <= i.h / 2 + more;
function dead(p, d) {
  const s = d.summary;
  if (!d.a?.includes("click") || !s?.label) return false;
  const from = p.sent.findLastIndex(cleared);
  // A short word such as "open" stands in many rows, and then the row counts too.
  const one = (a) =>
    a.label &&
    like(a.label, s.label) >= 0.9 &&
    (s.label.replace(/\s/gu, "").length >= 5 || (a.row || "") === (s.row || "") || like(a.row || "", s.row || "") >= 0.9);
  const same = history(p).filter((a) => a.index > from && a.action?.includes("click") && one(a));
  if (another(p, s, same)) return false;
  return (
    same.filter((a) => a.outcome === "none" && !beside(p, s, a)).length >= (givenUp(p, s.label) ? 1 : 2) &&
    !same.some((a) => a.outcome === "changed" || a.outcome === "moved")
  );
}
// Names of the controls that are dead by the same measure.
function deadNames(p) {
  const n = new Map(),
    alive = new Set(),
    key = bare;
  for (const a of history(p))
    if (a.action?.includes("click") && a.label) {
      if (a.outcome === "none") n.set(key(a.label), (n.get(key(a.label)) || 0) + 1);
      else if (["changed", "moved"].includes(a.outcome)) alive.add(key(a.label));
    }
  // Refused because it was dead counts as well: the model came back to it.
  for (const s of p.sent) {
    const t = s.asked?.code === "dead_control" && s.asked.tried?.label;
    if (t) n.set(key(t), (n.get(key(t)) || 0) + 1);
  }
  // One that stands at a place on this page where it was never tried is not given up yet.
  const open = (v) => {
    const same = history(p).filter((a) => a.action?.includes("click") && a.label && key(a.label) === v);
    return (p.items || []).some((i) => like(i.v, v) >= 0.75 && another(p, { label: v, x: i.x, y: i.y }, same));
  };
  return [...n].filter(([v, c]) => c >= (givenUp(p, v) ? 1 : 2) && v.length >= 4 && !alive.has(v) && !open(v)).map(([v]) => v);
}
// The step after it noted something that was not noted before.
const wrote = (p, i) => {
  const note = bare(p.sent[i + 1]?.note);
  return note.length >= 8 && !p.sent.slice(0, i + 1).some((s) => bare(s.note).includes(note));
};
const moves = (p) =>
  p.sent.slice(since(p)).filter((s) => !s.asked && !["scroll", "wait", "zoom"].includes(s.action)).length;
const may = (p) =>
  !p.readOnly && !p.detail && !!p.context?.goal && (p.plan?.n || 0) < MOST_LOOKS && (p.plan?.dry || 0) < MOST_DRY && (!p.plan || since(p) < p.sent.length);
// A long way that has just come to its end needs no look at the whole. The
// answer is held against the goal anyway.
// The last step opened a page that was not seen before in this request. After
// some misses that is the way out of them, so this page is read first.
const cameThrough = (p) => {
  const acts = history(p),
    a = acts.at(-1);
  return !!a && a.index === p.sent.length - 1 && a.outcome === "changed" && a.size === "page" && !(a.action === "fill" && emptied(p, a.index)) && !been(acts, a);
};
const due = (p) => may(p) && p.sent.length > 0 && ((points(p) >= DUE && !cameThrough(p)) || (moves(p) >= FAR && !accepted(p)));

// What was tried and what came of it, from the record and not from the model.
function failed(p) {
  const out = new Map();
  for (const a of history(p)) {
    const what =
      a.action === "fill"
        ? `search or type ${JSON.stringify(a.text.length > 60 ? a.text.slice(0, 60) + "…" : a.text)}`
        : a.action === "scroll"
          ? ""
          : `${a.action} ${JSON.stringify(a.label || a.text || "")}`;
    const came =
      a.outcome === "none" ? "no reaction" : a.action === "fill" && emptied(p, a.index) ? "nothing found" : a.astray ? "opened something else" : "";
    if (!what || !came) continue;
    const key = what + ": " + came;
    out.set(key, (out.get(key) || 0) + 1);
  }
  for (const s of p.sent)
    if (s.asked?.tried?.action) {
      const t = s.asked.tried,
        key = `${t.action} ${JSON.stringify(String(t.label || t.text || "").slice(0, 80))}: not possible here`;
      if (["result", "blocked"].includes(t.action)) continue;
      out.set(key, (out.get(key) || 0) + 1);
    }
  return [...out].slice(-10).map(([k, n]) => (n > 1 ? `${k}, ${n} times` : k));
}
// What was opened on the way. The goal was not reached there, so nobody has to
// go and look again.
function visited(p) {
  const out = new Map();
  for (const a of history(p))
    if (a.action?.includes("click") && a.label && ["changed", "moved"].includes(a.outcome)) out.set(a.label, (out.get(a.label) || 0) + 1);
  return [...out].slice(-12).map(([k, n]) => (n > 1 ? `${k} (${n} times)` : k));
}
// What stands in one row or column with the menu entries that were opened, and was never opened itself.
function neverOpened(p) {
  const { unopened } = require("./finish.cjs"),
    out = new Set();
  for (const a of history(p).filter((x) => x.action?.includes("click") && x.label && ["changed", "moved"].includes(x.outcome)).slice(-8)) for (const v of unopened(p, a)) out.add(v);
  return [...out].slice(0, 8);
}
// Pages that were read down to their end: opened, and then the wheel moved
// nothing any more. What was not on them is not there.
function readOut(p) {
  const out = [];
  let on = "";
  for (const a of history(p))
    if (a.action === "scroll") {
      if (on && !wentOn(a) && a.outcome !== "unknown" && !out.includes(on)) out.push(on);
    } else if (["changed", "moved"].includes(a.outcome)) on = a.action?.includes("click") ? a.label || "" : "";
  return out;
}
// A way that opens such a page once more to read it again is no other way.
const ONCE_MORE = /다시|재확인|재방문|끝까지|자세히|again|re-?(?:open|read|check)/iu;
const readAgain = (p, w) => ONCE_MORE.test(w) && readOut(p).some((v) => bare(v).length >= 2 && bare(w).includes(bare(v)));
// Going back by itself leads only to where the task was already.
const BACK = /^\W*(?:이전(?:\s*화면)?|뒤)(?:으로)?(?:\s*(?:가기|돌아가기|돌아간다))?\W*$|^\W*(?:go )?back\W*$/iu;
const ASK =
  'Do not act now. Step back and look at the whole request, because the ways so far do not lead there. failedSoFar lists what was tried and what came of it, openedSoFar what was opened, neverOpened what stands beside it and was not opened yet, untrustedVisits what was read there, closedWays what was already given up. Reply with ONE flat JSON object of strings and nothing else. If every part of the request is already done, or was already read on the way, it holds one thing only: {"answer":"the full answer for the person, with the facts"}. Seen once is enough, nothing has to be opened again to make sure. Otherwise settle briefly which one reason explains the failures, and reply {"learned":"facts found so far that stay useful","drop":"the way that failed, named as narrowly as failedSoFar proves it, closed from now on","next":"the way to take now, as a first step: the one that needs the fewest steps in all","ways":"two more ways that differ in kind from next, from drop and from closedWays, separated by |"}. ' +
  "Another kind of way is another route to the same end, not another spot, another word or one more try. The same control pressed by mouse, by keyboard, in a list of results or after opening the page again is still the same way. Only what failedSoFar names is proven not to work. One single press without reaction can be a miss: a source that was found but not opened yet is no failed way, so press its name again at its middle. After two presses without reaction the control is dead: zooming in on it, aiming better, the keyboard or a search that leads to it are all the same closed way. One dead control says nothing about the others, so whatever in neverOpened may lead to the same facts comes before leaving this program or site. Think like a skilled person who finds this door locked. Examples only, anything else is as welcome: a part of this program or site that was not opened yet and may hold the same (help, notices, overview, settings), another menu, another program or site that does or knows the same, removing what stands in the way, doing a smaller part first, reading how it is done, or a wrong guess about what the person meant. Every way has to be possible with the actions you have. Never switch, change or send something only to see what it does: find out first what it is called. But when another assistant or a web page named the place, pressing exactly that is the next step and no guess: try it and see what it shows, before any other way. Every value has at most 15 words, only answer may be longer.";
// Somebody who thinks it over can find that nothing is missing any more.
const NOT_YET = /^(?:없음|없다|미정|아직|비어|빈|해당|none|empty|not yet|n\/a|-)/iu;
// The question for the look at the whole. Same rules and same picture as the
// step itself, so the engine does not have to read them again.
function question(p, request, helpers = "") {
  const at = request.messages.at(-1).content.at(-1);
  const tried = failed(p);
  at.text +=
    "\n" +
    JSON.stringify({
      ...(tried.length ? { failedSoFar: tried } : {}),
      ...(visited(p).length ? { openedSoFar: visited(p) } : {}),
      ...(neverOpened(p).length ? { neverOpened: neverOpened(p) } : {}),
      ...(readOut(p).length ? { readToTheEnd: readOut(p), aboutThose: "These pages were read whole. What was not on them is not stated there, so never open them again." } : {}),
      ...(took(p).length ? { takenByThePage: took(p), aboutTaken: "The page itself said yes to these presses, so what they did is done and must not be done again. A change often shows only later: after a new start, in another place or for new things. If nothing else of the request is open, it is finished: put into answer what was set, and what still looks as before." } : {}),
      ...(p.plan?.closed?.length ? { closedWays: p.plan.closed } : {}),
      ...(p.plan ? { wayThatJustFailed: p.plan.next } : {}),
    }) +
    "\n" +
    ASK +
    (helpers ? " " + helpers : "");
  return request;
}
const words = (v, most) =>
  typeof v === "string"
    ? v.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ").replace(/\s+/gu, " ").trim().slice(0, most)
    : "";
// A control that ignores the mouse seldom listens to the keyboard. So walking
// there with keys is the last way inside a program and is offered once, unless
// the page itself speaks of the keyboard (the text reader mistakes 키 for 기).
const KEYS = "키보드로 열기: tab으로 표시를 옮기고 enter로 열기";
const keysLeft = (p) => !!p.windows?.length && !p.sent.some((s) => s.action === "key" && marks.includes(s.text));
const speaksOfKeys = (p) => /[키기]보드|keyboard/iu.test(`${p.whole || ""}\n${p.words || ""}`);
const impossible = (w) => /\btab\b|키보드|포커스|keyboard|focus/iu.test(w);
// Knowledge from outside the program: the web, or somebody who may know.
const outside = (w) => /웹|인터넷|주소창|새\s*탭|클로드|챗\s*지피티|claude|chatgpt|antigravity|안티그래비티|\bweb\b/iu.test(w);
// Whether anything outside the first program was used at all: a new tab, another
// window or program, or a question to somebody.
const went = (p, from = 0) =>
  p.sent.slice(from).some((s) => !s.asked && ((s.action === "key" && s.text === "newtab") || ["window", "open", "ask"].includes(s.action) || (s.action === "fill" && s.y < 90 && /https?|\.(?:com|net|kr|org)\b/iu.test(s.text || ""))));
// The look at the whole chose a way outside, and the very next step stays inside.
// The model is held to its own thought once.
const strays = (p, d) =>
  !!p.plan?.next &&
  !p.plan.answer &&
  since(p) === p.sent.length &&
  outside(p.plan.next) &&
  !went(p) &&
  (["click", "double_click", "scroll"].includes(d.a) || (d.a === "fill" && d.summary.y >= 90)) &&
  !p.asked.some((a) => a.code === "own_way");
const names = (v) =>
  (Array.isArray(v) ? v : String(v || "").split(/[|,·;]/u)).map((x) => words(x, 40)).filter(Boolean).slice(0, 10);
// The same dead control once more, only aimed at better or reached by keyboard.
const AIM_BETTER = /정확한\s*(?:중심|위치|지점|좌표)|가운데를?\s*다시|확대(?:해|한|하)|(?:키보드|Tab|탭\s*키).{0,20}(?:포커스|Enter|엔터|이동)|exact (?:center|centre|position)/iu;
const close = (a, list) => list.some((b) => like(a, b) >= SAME);
// The model's own thoughts, kept for this task only. Null when unusable.
function read(p, raw, beyond = "") {
  let o;
  try {
    const from = raw.indexOf("{"),
      to = raw.lastIndexOf("}");
    o = JSON.parse(raw.slice(from, to + 1));
  } catch {
    return null;
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  // A way that was taken and brought the task back here is closed, whatever
  // the model says about it now.
  const closed = [...(p.plan?.closed || [])];
  // A way outside that was named and never taken has not failed. It is offered
  // once more.
  const waits = p.plan?.next && p.windows?.length && !p.plan.waited && outside(p.plan.next) && !went(p) ? p.plan.next : "";
  for (const w of [points(p) >= DUE ? p.plan?.next : "", words(o.drop, 160)])
    if (w && w !== waits && !(waits && outside(w)) && !close(w, closed)) closed.push(w);
  const list = Array.isArray(o.ways) ? o.ways : String(o.ways || "").split("|");
  // A dead control by its name again, whatever the means. And without a list of
  // windows nothing outside can be reached.
  const gone = deadNames({ ...p, plan: { ...p.plan, closed } });
  const again = (w) => gone.some((v) => bare(w).includes(v)) || (gone.length > 0 && AIM_BETTER.test(w));
  const fits = (w) =>
    w && !close(w, closed) && !impossible(w) && !readAgain(p, w) &&
    (outside(w) ? !!p.windows?.length : !again(w));
  const ways = list.map((w) => words(w, 160)).filter(fits),
    unopened = [...new Set([...names(o.unopened), ...neverOpened(p)])].slice(0, 10),
    // It names something that stands here and was never pressed: that is new.
    ready = (p.items || []).some((i) => bare(i.v).length >= 2 && bare(o.next).includes(bare(i.v)) && !history(p).some((a) => a.action?.includes("click") && bare(a.label) === bare(i.v))),
    // The model itself named a way outside, and what it chose last time inside the
    // program led back here. Then it is the turn of the other one.
    turn =
      p.plan?.next && !ready && !outside(words(o.next, 200))
        ? waits || (!outside(p.plan.next) && ways.find(outside)) || (fits(beyond) ? beyond : "")
        : "",
    said = turn || words(o.next, 200),
    // Without a usable way there is still what was never opened.
    // Pressed without effect, or chosen again and held back for that reason.
    unheard =
      history(p).filter((a) => a.action?.includes("click") && a.outcome === "none").length +
      p.sent.filter((s) => ["same_control", "dead_control"].includes(s.asked?.code)).length,
    byKeys = unheard >= 2 && keysLeft(p) ? KEYS : "",
    next =
      (speaksOfKeys(p) && byKeys) ||
      (fits(said) && !(BACK.test(said) && ways[0]) ? said : ways[0] || (unopened.length ? "처음 여는 곳부터 차례로: " + unopened.slice(0, 3).join(", ") : "")) ||
      byKeys,
    full = words(o.answer, 400),
    // Believed once. If the task still went on after it, something was missing.
    answer = full.length >= 6 && !NOT_YET.test(full) && !p.plan?.told && p.sent.some((s) => !s.asked) ? full : "";
  if (!next && !answer) return null;
  return {
    at: p.sent.length,
    n: (p.plan?.n || 0) + 1,
    dry: history(p).some((a) => a.index >= since(p) && a.outcome !== "none") ? 0 : (p.plan?.dry || 0) + 1,
    closed: closed.slice(-6),
    finished: words(o.finished, 200),
    learned: words(o.learned, 300),
    // Two looks at the whole with several steps between them, and what is known
    // is the same. Then these places have no more to give.
    nothingNew:
      p.sent.length >= 9 &&
      !!p.plan?.learned &&
      like(p.plan.learned, words(o.learned, 300)) >= 0.85 &&
      history(p).filter((a) => a.index >= since(p) && a.outcome !== "none").length >= 2,
    cause: words(o.cause, 200),
    unopened,
    answer,
    told: p.plan?.told || !!answer,
    waited: p.plan?.waited || !!waits,
    next,
    others: ways.filter((w) => !close(w, [next])).slice(0, 3),
  };
}
// Without a usable thought there is no other way to try, so nothing starts anew:
// what failed goes on counting and the task ends with what was found.
const without = (p) => ({
  closed: [],
  next: "",
  others: [],
  at: 0,
  ...p.plan,
  n: MOST_LOOKS,
});
// Whether this step took that way: its name was pressed, opened or searched for.
const RELOADS = /새로\s*고침|다시\s*불러|\b(?:reload|refresh)/iu,
  ROLLS = /스크롤|아래로|내려|\bscroll/iu,
  RETURNS = /이전\s*화면|뒤로|되돌아|\bback\b/iu;
function takes(s, way) {
  const name = (v) => bare(v).length >= 2 && bare(way).includes(bare(v));
  if (s.action === "key") return (s.text === "reload" && RELOADS.test(way)) || (s.text === "newtab" && outside(way)) || (s.text === "back" && RETURNS.test(way));
  if (s.action === "scroll") return ROLLS.test(way);
  return name(s.label) || (["fill", "open"].includes(s.action) && name(s.text));
}
// Steps after the one that took the chosen way, or -1 while it still waits. A
// way that is told as still to go, though it was gone, only makes one wonder.
function gone(p) {
  // What had no effect took nobody anywhere.
  const steps = history(p).filter((s) => s.index >= p.plan.at && s.outcome !== "none" && !["wait", "zoom"].includes(s.action)),
    i = steps.findIndex((s) => takes(s, p.plan.next));
  // Three steps past it, only a way outside is still waiting to be taken.
  return i >= 0 ? steps.length - 1 - i : steps.length >= 3 && !(outside(p.plan.next) && !went(p, p.plan.at)) ? steps.length : -1;
}
function note(p) {
  if (p.plan?.answer && since(p) >= p.sent.length) {
    delete p.context.leftSoFar;
    p.context.widerView = {
      allDone: p.plan.answer,
      now: "Your own thoughts from a look at the whole request: every part is done or was read already. Answer the person now in result with these facts. Take another step only for a part of the request that is not in allDone, never to make sure once more.",
    };
    return;
  }
  if (!p.plan?.next) return;
  if (require("./finish.cjs").enough(p)) {
    delete p.context.leftSoFar;
    p.context.widerView = { ...(p.plan.learned ? { learned: p.plan.learned } : {}), now: "Your own thoughts from a look at the whole request. The search is over. Answer from what is known." };
    return;
  }
  if (require("./finish.cjs").settled(p)) {
    delete p.context.leftSoFar;
    p.context.widerView = { ...(p.plan.learned ? { learned: p.plan.learned } : {}), takenByThePage: took(p), now: "Your own thoughts from two looks at the whole request, and they are the same. What the page took is done. Answer now with result: what was set, and what still looks as before." };
    return;
  }
  // What was left to do was written on the way that is closed now.
  if (p.sent.findLastIndex((s) => s.left) < p.plan.at && p.context.leftSoFar)
    p.context.leftSoFar = p.plan.next + (p.plan.finished ? ", so that in the end: " + p.plan.finished : "");
  const { finished, learned, cause, closed, next } = p.plan,
    after = gone(p),
    steps = p.sent.slice(p.plan.at).filter((s) => !s.asked),
    others = p.plan.others.filter((w) => !steps.some((s) => takes(s, w)));
  // Where the question itself is nearly settled, one thing is said about it.
  if (after >= 0 && p.context.alreadyLooked) {
    if (learned) p.context.widerView = { learned };
    return;
  }
  const pressed = p.sent.filter((s) => s.label && !s.asked).map((s) => s.label);
  const unopened = (p.plan.unopened || []).filter((n) => !close(n, pressed));
  p.context.widerView = {
    ...(finished ? { finished } : {}),
    ...(learned ? { learned } : {}),
    ...(cause && after < 0 ? { cause } : {}),
    ...(unopened.length ? { neverOpened: unopened } : {}),
    ...(visited(p).length ? { openedAlready: visited(p) } : {}),
    ...(closed.length ? { closedWays: closed } : {}),
    ...(after < 0 ? { wayNow: next } : after === 0 ? { wayBegun: next } : {}),
    ...(others.length ? { otherWays: others } : {}),
    now:
      "Your own thoughts from a look at the whole request. " +
      (after < 0
        ? "Press no switch whose meaning is not known yet. Follow wayNow with the best step on this image, or something better that this image shows. Never go back to a closed way, and do not open again what gave nothing."
        : after === 0
          ? "Your last step began wayBegun, and this is what it shows. Go on with it here. Only if this image has nothing for the goal, take one of otherWays or neverOpened."
          : "The way chosen then was gone. Go on from what this image shows. If nothing here leads closer, take one of otherWays or neverOpened, never a closed way."),
  };
}
module.exports = { readOut, strays, VAIN, points, dead, deadNames, due, may, since, failed, question, read, without, note, DUE, FAR, MOST_LOOKS };
