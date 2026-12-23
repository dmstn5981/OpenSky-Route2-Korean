"use strict";
// When a way leads nowhere, one more try of the same kind is no help. Then the
// task stops acting for a moment and is looked at as a whole: what is wanted in
// the end, what all failures have in common, which kind of way is closed for
// good, and which other kinds there are. Nothing here knows a site, a program
// or a kind of task. It counts what the pictures say about each input, and the
// ways themselves come from the model.
const { history, circling } = require("./progress.cjs");
const { like } = require("./panel.cjs");

// Points since the last look at the whole. Three mean that it is time again:
// two inputs without any effect, or one and a round of refused ideas.
const DUE = 3;
// Also a long way that seems to go well is held against the goal now and then.
const FAR = 12;
// So often in one request. After that it ends with what was found.
const MOST_LOOKS = 6;
// Looks in a row after which nothing at all moved on the screen.
const MOST_DRY = 3;
const SAME = 0.72;

// Refusals that say: this was tried already, or leads nowhere.
const VAIN = new Set("same_control same_field same_scroll same_spot same_zoom same_key pressed typed circling loop stuck waiting gave_up dead_control no_key no_browser".split(" "));
const since = (p) => p.plan?.at || 0;
const emptied = (p, i) => (p.sent[i + 1] ? p.sent[i + 1].emptied : p.context?.nothingFound);
// The text of this page was read before in this task, so nothing new came up.
const lines = (v) => new Set(String(v?.whole || "").split("\n").map((x) => x.replace(/\s/gu, "")).filter((x) => x.length > 1));
function been(acts, a) {
  const now = lines(a.after);
  if (now.size < 3) return false;
  return acts.some((x) => {
    if (x.index >= a.index || (x.before?.top && a.after.top && x.before.top.title !== a.after.top.title)) return false;
    const old = lines(x.before);
    return old.size > 2 && [...now].filter((l) => !old.has(l)).length <= 1 && [...old].filter((l) => !now.has(l)).length <= 1;
  });
}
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
    else if (a.action !== "scroll" && ((a.size === "page" && circling(acts.slice(0, acts.indexOf(a) + 1))) || been(acts, a))) n += 1;
    // One after another of the same kind: another name on a page that looks alike.
    else if (a.opened && a.size === "some") n += 0.5;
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
  return (
    same.filter((a) => a.outcome === "none").length >= (givenUp(p, s.label) ? 1 : 2) &&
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
  return [...n].filter(([v, c]) => c >= (givenUp(p, v) ? 1 : 2) && v.length >= 4 && !alive.has(v)).map(([v]) => v);
}
const moves = (p) =>
  p.sent.slice(since(p)).filter((s) => !s.asked && !["scroll", "wait", "zoom"].includes(s.action)).length;
const may = (p) =>
  !p.readOnly && !p.detail && !!p.context?.goal && (p.plan?.n || 0) < MOST_LOOKS && (p.plan?.dry || 0) < MOST_DRY && (!p.plan || since(p) < p.sent.length);
const due = (p) => may(p) && p.sent.length > 0 && (points(p) >= DUE || moves(p) >= FAR);

// What was tried and what came of it, from the record and not from the model.
function failed(p) {
  const out = new Map();
  for (const a of history(p)) {
    const what =
      a.action === "fill"
        ? `search or type ${JSON.stringify(a.text)}`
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
        key = `${t.action} ${JSON.stringify(t.label || t.text || "")}: not possible here`;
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
const ASK =
  'Do not act now and do not answer yet. Step back and look at the whole request, because the ways so far do not lead there. failedSoFar lists what was tried and what came of it, openedSoFar what was opened, untrustedVisits what was read there, closedWays what was already given up. Reply with ONE flat JSON object of strings and nothing else: {"finished":"what the person has in the end when this is done","learned":"facts found so far that stay useful","answer":"only when every part of the request is already done, or was already read on the way: the full answer for the person, with the facts. Seen once is enough, nothing has to be opened again to make sure. Otherwise empty","cause":"the one reason that best explains all the failures together","unopened":"up to eight names of menus, links, sections or windows you see now or saw before that were never opened in this task","drop":"the way that failed, named as narrowly as failedSoFar proves it, closed from now on","ways":"three ways that differ in kind from drop, from closedWays and from each other, separated by |","next":"the one that needs the fewest steps in all, as a first step"}. ' +
  "Another kind of way is another route to the same end, not another spot, another word or one more try. The same control pressed by mouse, by keyboard, in a list of results or after opening the page again is still the same way. Only what failedSoFar names is proven not to work. One single press without reaction can be a miss: a source that was found but not opened yet is no failed way, so press its name again at its middle. After two presses without reaction the control is dead: zooming in on it, aiming better, the keyboard or a search that leads to it are all the same closed way. One dead control says nothing about the others, so whatever in unopened may lead to the same facts comes before leaving this program or site. Think like a skilled person who finds this door locked. Examples only, anything else is as welcome: a part of this program or site that was not opened yet and may hold the same (help, notices, overview, settings), another menu, another program or site that does or knows the same, removing what stands in the way, doing a smaller part first, reading how it is done, or a wrong guess about what the person meant. Every way has to be possible with the actions you have. Never switch, change or send something only to see what it does: find out first what it is called. But when another assistant or a web page named the place, pressing exactly that is the next step and no guess: try it and see what it shows, before any other way. Keep every value but answer under 15 words.";
// Somebody who thinks it over can find that nothing is missing any more.
const NOT_YET = /^(?:없음|없다|미정|아직|비어|빈|해당|none|empty|not yet|n\/a|-)/iu;
// The question for the look at the whole. Same rules and same picture as the
// step itself, so the engine does not have to read them again.
function question(p, request, helpers = "") {
  const at = request.messages[1].content.at(-1);
  const tried = failed(p);
  at.text +=
    "\n" +
    JSON.stringify({
      ...(tried.length ? { failedSoFar: tried } : {}),
      ...(visited(p).length ? { openedSoFar: visited(p) } : {}),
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
// The keyboard cannot walk from control to control here.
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
    w && !close(w, closed) && !impossible(w) &&
    (outside(w) ? !!p.windows?.length : !again(w));
  const ways = list.map((w) => words(w, 160)).filter(fits),
    unopened = names(o.unopened),
    // The model itself named a way outside, and what it chose last time inside the
    // program led back here. Then it is the turn of the other one.
    turn =
      p.plan?.next && !outside(words(o.next, 200))
        ? waits || (!outside(p.plan.next) && ways.find(outside)) || (fits(beyond) ? beyond : "")
        : "",
    said = turn || words(o.next, 200),
    // Without a usable way there is still what was never opened.
    next = fits(said) ? said : ways[0] || (unopened.length ? "처음 여는 곳부터 차례로: " + unopened.slice(0, 3).join(", ") : ""),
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
  // What was left to do was written on the way that is closed now.
  if (p.sent.findLastIndex((s) => s.left) < p.plan.at && p.context.leftSoFar)
    p.context.leftSoFar = p.plan.next + (p.plan.finished ? ", so that in the end: " + p.plan.finished : "");
  const { finished, learned, cause, closed, next, others } = p.plan;
  const pressed = p.sent.filter((s) => s.label && !s.asked).map((s) => s.label);
  const unopened = (p.plan.unopened || []).filter((n) => !close(n, pressed));
  p.context.widerView = {
    ...(finished ? { finished } : {}),
    ...(learned ? { learned } : {}),
    ...(cause ? { cause } : {}),
    ...(unopened.length ? { neverOpened: unopened } : {}),
    ...(visited(p).length ? { openedAlready: visited(p) } : {}),
    ...(closed.length ? { closedWays: closed } : {}),
    wayNow: next,
    ...(others.length ? { otherWays: others } : {}),
    now: "Your own thoughts from a look at the whole request. Press no switch whose meaning is not known yet. Follow wayNow with the best step on this image, or something better that this image shows. Never go back to a closed way, and do not open again what gave nothing.",
  };
}
module.exports = { strays, VAIN, points, dead, due, may, since, failed, question, read, without, note, DUE, FAR, MOST_LOOKS };
