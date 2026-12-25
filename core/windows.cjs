"use strict";
// What the open windows say about a task: where it stands, what lies on top of
// what, and where the last request ended. The app lists the windows with each
// picture. Titles stay in memory here and are written nowhere. Without that
// list (older app, other system) everything here keeps quiet.
const addresses = require("../keyboard0914/app/places.js");
const MARK = "OPENSKY_WINDOWS ";
const RECENT = 1800000;
const PLACES = 40;
const text = (v, n) =>
  typeof v === "string"
    ? v.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, " ").trim().slice(0, n)
    : "";
const whole = (n) => Number.isInteger(n) && n >= 0 && n <= 1000;
const isList = (v) => v?.type === "text" && typeof v.text === "string" && v.text.startsWith(MARK);
function parse(content) {
  const found = content.find(isList);
  if (!found || found.text.length > 6000) return [];
  let rows;
  try {
    rows = JSON.parse(found.text.slice(MARK.length));
  } catch {
    return [];
  }
  if (!Array.isArray(rows)) return [];
  return rows
    .slice(0, 12)
    .filter((w) => Number.isInteger(w?.id) && w.id > 0 && w.id < 10000 && text(w.title, 90))
    .map((w) => ({
      id: w.id,
      app: text(w.app, 40),
      title: text(w.title, 90),
      ...(Array.isArray(w.box) && w.box.length === 4 && w.box.every(whole) ? { box: w.box } : {}),
      ...(w.min === true ? { min: true } : {}),
      ...(w.onTop === true ? { onTop: true } : {}),
      ...(w.console === true ? { console: true } : {}),
      ...(w.typing === true || (typeof w.typing === "string" && w.typing) ? { typing: w.typing === true ? true : text(w.typing, 40) || true } : {}),
    }));
}
const open = (list) => (list || []).filter((w) => w.box && !w.min);
// The window people see on top. A small tool that always stays on top is not it.
const front = (list) => open(list).find((w) => !w.onTop) || open(list)[0];
const inside = (w, x, y) => x >= w.box[0] && x <= w.box[2] && y >= w.box[1] && y <= w.box[3];
// All windows at a point, the visible one first.
const at = (list, x, y) =>
  Number.isFinite(x) && Number.isFinite(y) ? open(list).filter((w) => inside(w, x, y)) : [];
const by = (list, id) => (list || []).find((w) => w.id === id);
const overlap = (a, b) =>
  Math.min(a.box[2], b.box[2]) - Math.max(a.box[0], b.box[0]) > 15 &&
  Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]) > 15;
// What still lies over a window, the top one first.
function over(list, w) {
  const all = open(list);
  return w?.box && !w.min ? all.slice(0, all.indexOf(w)).filter((o) => overlap(o, w)) : [];
}
const named = (w) => `${w.id} ${JSON.stringify(w.title.slice(0, 60))}`;
function rows(list) {
  const top = front(list);
  if (!top) return null;
  const others = (list || []).filter((w) => w !== top).slice(0, 6);
  return {
    front: `${named(top)} (${top.app})`,
    ...(others.length
      ? {
          others: others.map(
            (w) =>
              `${named(w)} (${w.app}${w.min ? ", minimised" : w.onTop ? ", always on top" : over(list, w).length ? ", covered" : ""})`,
          ),
        }
      : {}),
  };
}
// The window this request worked in last: where it pressed or typed, or what it
// brought to the front itself.
function working(p) {
  for (const s of p.sent.toReversed()) {
    if (s.action === "window" && s.do === "front") return s.id;
    if (Number.isInteger(s.win) && !s.asked && !["wait", "zoom"].includes(s.action)) return s.win;
  }
  return p.from?.id;
}
// Every new look: what is open, and whether something came in front of the work.
function note(p) {
  const list = p.windows;
  if (!list?.length || p.detail) return;
  p.context.untrustedWindows = rows(list);
  const mine = by(list, working(p)),
    top = front(list);
  // A program this request opened itself is no obstacle.
  const own = p.sent.at(-1)?.action === "open" || p.sent.at(-1)?.action === "window";
  // A question or a second window of the same program belongs to the work.
  // Another assistant was asked: its window is where the task is for now.
  if (!mine || !top || own || require("./helpers.cjs").visiting(p)) return;
  const last = p.sent.at(-1);
  // A small window that always stays on top is no obstacle by itself. It is one
  // when the last press went into it.
  const lid = mine.min
    ? top
    : over(list, mine).find(
        (w) => w.app !== mine.app && (!w.onTop || (Number.isFinite(last?.x) && inside(w, last.x, last.y))),
      );
  if (!lid) return;
  p.cover = { mine, top: lid };
  p.context.inTheWay =
    `Window ${named(p.cover.top)} ` +
    (mine.min ? "is there now and window " : "lies in front of window ") +
    `${named(mine)}, where you worked${mine.min ? ", is minimised" : ""}. ` +
    "What you press goes to the window that is visible at that point. " +
    `If the goal needs window ${mine.id}, first send ${step(p.cover.mine.id, "front")}` +
    (p.cover.top.onTop ? ` or move the other one away with ${step(p.cover.top.id, "away")}` : "") +
    ", then press your control again.";
}
const step = (id, how) => `{"action":"window","id":${id},"do":"${how}","effect":"none"}`;
// Said after an input without effect: what lies at that very point.
function atPoint(p, s) {
  if (p.detail || !Number.isFinite(s?.x)) return "";
  const [top, ...rest] = at(p.windows, s.x, s.y);
  if (!top || !rest.length) return "";
  return (
    `At x ${Math.round(s.x)}, y ${Math.round(s.y)} the visible window is ${named(top)}. ` +
    `Behind it there: ${rest.slice(0, 3).map(named).join(", ")}. ` +
    "If your control belongs to one of those, it was covered: bring that window to the front, then press again."
  );
}
// A harmless step that changes the picture when the model keeps asking for what
// cannot work: the window it needs comes to the front. Once for each window.
const fold = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
function wayOut(p, tried) {
  if (!p.windows?.length || p.detail || p.readOnly) return null;
  const done = new Set(p.sent.filter((s) => s.action === "window" && s.do === "front").map((s) => s.id));
  // Where the work stands is not known. Only if the control that was named can
  // be read nowhere on this picture, it may be on the window behind.
  const name = fold(tried?.label);
  const hidden = name.length >= 2 && p.items?.length > 0 && !p.items.some((o) => fold(o.v).includes(name));
  const behind = hidden && Number.isFinite(tried?.x) ? at(p.windows, tried.x, tried.y).slice(1) : [];
  const next = [p.cover?.mine, ...behind].find((w) => w && !w.console && !done.has(w.id));
  if (!next) return null;
  // What always stays on top is put away instead.
  const lid = over(p.windows, next).find((w) => w.onTop);
  return lid ? { id: lid.id, do: "away" } : { id: next.id, do: "front" };
}
// The window of a program that is open already, for a model that wants to open it
// once more. Only when exactly one window goes by that name.
// The names Windows shows for the person's own folders, whatever they are called on the disk.
const shownAs = { downloads: "다운로드", documents: "문서", desktop: "바탕화면", pictures: "사진", videos: "동영상", music: "음악" };
// The address that was opened last stands in the window in front.
function shows(p, text) {
  const f = front(p.windows),
    to = f && addresses.parse(text);
  if (!to) return false;
  if (to.kind === "console") return !!f.console;
  if (to.kind === "page") return /^ms-settings:/iu.test(to.to) ? /settings|applicationframe/iu.test(f.app) || /^(?:설정|settings)/iu.test(f.title) : /^explorer/iu.test(f.app);
  const name = fold(addresses.said(text)),
    title = fold(f.title);
  return name.length > 0 && (title.includes(name) || (!!shownAs[name] && title.includes(shownAs[name])));
}
function opened(p, name) {
  const want = fold(addresses.is(name) ? addresses.said(name) : name);
  if (want.length < 2) return "";
  const hits = (p.windows || []).filter((w) => !w.console && (fold(w.title).includes(want) || (w.app.length > 2 && want.includes(fold(w.app)))));
  return hits.length === 1 && hits[0] !== front(p.windows)
    ? `It is open already: window ${named(hits[0])}. Send ${step(hits[0].id, "front")}`
    : "";
}
// Back to the window that was left with the very last step, while nothing was
// done in the one that came forward. Said once: who still wants to go, goes.
function justLeft(p, id) {
  const last = p.sent.at(-1);
  return (
    last?.action === "window" && last.do === "front" && !last.asked && last.top?.id === id &&
    front(p.windows)?.id === last.id && !p.asked?.some((a) => a.code === "just_left")
  );
}
// What stood in the window that was just left and can't be read here now.
function readThere(p) {
  const here = new Set((p.whole || p.words || "").split("\n").map(fold)),
    last = p.sent.at(-1);
  return (last?.whole || last?.words || "").split("\n").filter((l) => fold(l).length > 1 && !here.has(fold(l))).join("\n").slice(0, 700);
}
// "" when a window step can be sent.
function refuse(p, s) {
  if (s.id === 0) return p.windows?.length ? "" : "no_window";
  const w = by(p.windows, s.id);
  if (!w) return "no_window";
  if (s.do === "close" && !/닫|종료|꺼|끄|끈|나가|\bclose\b|\bquit\b|\bexit\b/iu.test(p.context?.goal || "")) return "not_asked_close";
  if (!w.min && !w.console && ["full", "left", "right", "top", "bottom", "close"].includes(s.do)) return p.sent.filter((x) => x.action === "window" && x.id === s.id && x.do === s.do).length >= 2 ? "in_front" : "";
  if (w.console && s.do !== "away") return "console";
  if (s.do !== "away") {
    if (!w.min && w === open(p.windows)[0]) return "in_front";
    if (!w.min && w === front(p.windows) && !over(p.windows, w).length) return "in_front";
  } else if (w.min) return "in_front";
  if (s.do === "front" && justLeft(p, s.id)) return "just_left";
  const same = p.sent.filter((x) => x.action === "window" && x.id === s.id && x.do === s.do);
  return same.length >= 4 ? "in_front" : "";
}

// Where requests end. A short one that follows usually goes on right there.
function places(now = Date.now) {
  let latest = null;
  const from = new Map();
  return {
    see(p, resumed = false) {
      if (latest && latest.chain !== p.chain && !p.sent.length && !from.has(p.chain)) {
        const { chain, at, ...rest } = latest;
        if (now() - at < RECENT) from.set(p.chain, rest);
        if (from.size > PLACES) from.delete(from.keys().next().value);
      }
      const before = from.get(p.chain);
      const top = p.detail ? null : front(p.windows);
      if (before) {
        const there = by(p.windows, before.id);
        // The place itself is gone, so nothing goes on there.
        if (!p.windows?.length || there) p.from = { ...before, there };
      }
      if (top || !p.windows?.length)
        latest = {
          chain: p.chain,
          goal: p.context.goal.slice(0, 160),
          at: now(),
          ...(top ? { id: top.id, title: top.title } : {}),
        };
      else if (latest?.chain === p.chain) latest.at = now();
      // "Go on with it" has its own record of where that was.
      // Said before the first step. Afterwards the place is where the steps went.
      if (!p.from || p.readOnly || resumed || p.sent.some((s) => !s.asked)) return;
      const { goal, there, id } = p.from;
      const top_ = front(p.windows);
      p.context.goesOnFrom = {
        requestBefore: goal,
        ...(there
          ? {
              place:
                `window ${named(there)}` +
                (top_ === there ? ", in front now" : there.min ? ", minimised now" : ", behind another window now"),
            }
          : {}),
        now:
          "A short new request normally goes on in this very place: search, open, press and read inside that site or program, with its own search box. " +
          "Use the address bar or another program only if the new request names another place or means the whole web. If it is plainly other work, ignore this.",
      };
    },
    forget() {
      latest = null;
      from.clear();
    },
  };
}
// The person named a place in the new request itself: "네이버에서", "설정으로".
// Words that point back at the open page name none.
const pointsHere =
  /^(?:여기|거기|저기|이거|그거|이곳|그곳|(?:이|그|저|해당|지금|현재|방금|아까)?\s*(?:사이트|페이지|화면|창|앱|프로그램|채널|안|곳|데))$/u;
function namesPlace(goal) {
  if (/인터넷|웹\s*(?:에서|검색|전체)|온라인|주소창|새\s*탭|\bweb\b|\binternet\b/iu.test(goal)) return true;
  for (const [, noun] of goal.matchAll(/([\p{L}\p{N}.]+?)(?:에서|에다가?|으로|로)(?=[\s,.]|$)/gu))
    if (!pointsHere.test(noun) && noun.length >= 2 && !/(?:순서|기준|식|대|별|최저가|가격|순|바|그대|새|따|스스|서)$/u.test(noun)) return true;
  return false;
}
const searches = (goal) => /검색|찾아|찾기|\bsearch\b|\bfind\b/iu.test(goal);
const address = /주소|\burl\b|address|[a-z0-9-]+\.[a-z]{2,}(?:[/\s]|$)/iu;
// The bar at the top of a browser window, told by its place and the words in it.
function isAddressBar(p, s) {
  const top = front(p.windows)?.box?.[1] ?? 0;
  if (!Number.isFinite(s.y) || s.y - top > 95) return false;
  const line = (p.items || []).filter((o) => Math.abs(o.y - s.y) <= 12).map((o) => o.v);
  return address.test([s.label, s.row, ...line].filter(Boolean).join(" "));
}
// "Search for A" right after a site was opened means that site. Asked once.
function wholeWeb(p, s) {
  return (
    !!p.from &&
    s.action === "fill" &&
    (!p.from.there || front(p.windows) === p.from.there) &&
    searches(p.context.goal) &&
    !namesPlace(p.context.goal) &&
    !/^\S+\.[a-z]{2,}$/iu.test(s.text || "") &&
    !p.sent.some((x) => x.action === "fill") &&
    !p.asked?.some((a) => a.code === "page_search") &&
    !p.sent.some((x) => x.asked?.code === "page_search") &&
    isAddressBar(p, s)
  );
}
module.exports = {
  shows, MARK, isList, parse, front, at, by, over, note, opened, atPoint, wayOut, refuse, readThere, places, namesPlace, isAddressBar, wholeWeb, step };
