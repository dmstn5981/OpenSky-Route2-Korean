"use strict";
const { named } = require("../keyboard0911/app/controls/cost.js");
// All state lives inside the parent-linked, single-use request chain. No
// extra provider, goal router, persistent history or executable data.
const reviewPrefix =
  "Check the visible result of this request. Describe what you can verify without taking any action: ";
const resumePrefix =
  "Carry on with this request. Part of it may already be done, so look at the screen first: ";
const commandOnly =
  /^(?:중지|멈춰|정지|취소|그만|멈춰줘|듣기중지|stop|cancel)$/iu;
function readOnly(goal) {
  // Absolute hands-off instructions can only remove permissions. A local
  // exclusion embedded in a larger task is not a grant to click elsewhere.
  const flat = goal.normalize("NFKC").replace(/[\s\p{P}]/gu, "");
  const absolute =
    /아무것도(?:건드리|누르|조작하|입력하|바꾸|선택하|클릭하|실행하)(?:지(?:는)?(?:마|말|않)|면안)/u.test(
      flat,
    ) ||
    /^(?:어떤)?(?:조작|직접조작|클릭|마우스조작|화면조작|추가입력)(?:은|는|을|를|도)?(?:없이|하지말고|하지마)(?:지금|현재|보이는|화면|내용|읽|결과|설명|말|답|알려|응답|그냥|$)/u.test(
      flat,
    );
  return (
    absolute ||
    goal.startsWith(reviewPrefix) ||
    commandOnly.test(goal.replace(/[\s\p{P}]/gu, "")) ||
    /(?:조작|클릭|입력|마우스|키보드)(?:은|는|을|를)?\s*(?:하지\s*말고|없이)\s*(?:설명|답변|말|알려)|(?:설명|답변|말)만\s*(?:해|해줘|해주세요|해봐|부탁해)[\s.!?]*$/u.test(
      goal,
    )
  );
}
const hidden =
  /@|https?:\/\/|[A-Za-z\d_+/-]{22}|(?:\d[- ]?){9}|(?:비밀\s*번호|비밀번호|인증\s*(코드|번호)|계좌\s*번호|주민\s*번호|액세스\s*키|OTP|password|api\s*key|credential|passcode|bearer|private key|secret|token)|(?:^|\D)\d{6,8}(?:\D|$)/iu;
const compact = (s) =>
  s
    .normalize("NFKC")
    .replace(/[\p{Cf}\p{Cc}]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
const normalized = (s) =>
  compact(s)
    .toLowerCase()
    .replace(/[\s\p{P}]/gu, "");
function evidence(words) {
  const ls = [
    ...new Set(
      String(words || "")
        .split(/\r?\n/)
        .map(compact)
        .filter((x) => x && x.length <= 140 && !hidden.test(x)),
    ),
  ];
  // Retain the heading and labelled values, then short surrounding source text.
  if (!ls.length) return "";
  const head = ls.slice(0, 2),
    values = ls.filter((x) => /\d/.test(x));
  return [...new Set([...head, ...values, ...ls.slice(-3)])]
    .join(" · ")
    .slice(0, 200);
}
function changed(before, after) {
  if (!before || !after || before.length < 4 || after.length < 4) return false;
  const tokens = (s) =>
    new Set(
      s
        .toLowerCase()
        .split(/[\s·,:/]+/u)
        .filter((x) => x.length > 1 && !/^\d+$/.test(x)),
    );
  const a = tokens(before),
    b = tokens(after);
  if (!a.size || !b.size) return false;
  let matches = 0;
  for (const t of a) if (b.has(t)) matches++;
  return (
    Math.min(a.size, b.size) >= 2 && matches / Math.min(a.size, b.size) < 0.45
  );
}
function feedbackInfo(raw) {
  const s = String(raw || "");
  const uncertain = Math.max(
    ...[
      "no visible change",
      "did not confirm",
      "could not verify",
      "something else may have",
      "not sure",
      "unconfirmed",
      "unverified",
      "uncertain",
    ].map((x) => s.toLowerCase().lastIndexOf(x)),
  );
  const confirmed = s.toLowerCase().lastIndexOf("the screen changed");
  // Nothing left the app, so this is no input that failed to have an effect.
  // 0.9.11 says it in its own words when it waited for the screen to calm down.
  const withheld =
    /input was withheld\. nothing ran/iu.test(s) ||
    (/before the next step, so it was not sent/iu.test(s) && !/only the first/iu.test(s));
  const skipped =
    /remaining actions were skipped|so it was not sent|did not run|input was withheld|nothing ran/iu.test(
      s,
    );
  return {
    uncertain: skipped || uncertain > confirmed,
    withheld,
    skipped,
    confirmed: !skipped && confirmed > uncertain,
    feedback: s.length <= 700 ? s : s.slice(0, 170) + " … " + s.slice(-480),
  };
}
// The whole text of a view, kept only while a request that wants the content of
// a source is running, in memory and never in a file.
const TEXT = 1800;
const linesOf = (words) => [
  ...new Set(
    String(words || "")
      .split(/\r?\n/)
      .map(compact)
      .filter((x) => x.length > 3 && x.length <= 220 && !hidden.test(x)),
  ),
];
const reading = (s) => s?.action === "scroll" || (s?.action === "key" && s.text !== "back");
// What was scrolled past in this request and is not on this picture. Without it
// the model walks back up to see again what it has just read.
function readBefore(p) {
  const here = new Set(linesOf(p.whole).map(normalized)),
    had = new Set(),
    out = [];
  let left = TEXT;
  for (let i = p.sent.length - 1; i >= 0 && left > 0; i--) {
    if (!reading(p.sent[i]) && !reading(p.sent[i - 1])) continue;
    const fresh = linesOf(p.sent[i].whole).filter((x) => {
      const k = normalized(x);
      if (!k || here.has(k) || had.has(k)) return false;
      had.add(k);
      return true;
    });
    const kept = [];
    for (const x of fresh.reverse()) if ((left -= x.length + 1) > 0) kept.unshift(x);
    if (kept.length) out.unshift(kept.join("\n"));
  }
  return out.join("\n");
}
function addObservation(p, reading) {
  const words = typeof reading === "string" ? reading : reading?.words || "";
  const targets = Array.isArray(reading?.targets) ? reading.targets : [];
  p.items = Array.isArray(reading?.items) ? reading.items : [];
  p.words = evidence(reading?.focus || words);
  // Every line that was read. The focus is only a short form of it.
  p.whole = linesOf(words || reading?.focus).join("\n").slice(0, 2400);
  if (require("./finish.cjs").reads(p.context.goal)) {
    const before = readBefore(p);
    if (before)
      p.context.untrustedReadBefore = {
        text: before,
        now: "This text was already read above or before this view, by a rough text reader. Do not go back up to read it again. Scroll on down, or give the answer from it and this image when the end is reached.",
      };
  }
  if (words) p.context.untrustedOCR = words;
  if (targets.length) {
    p.context.untrustedOCR = words
      .split("\n")
      .filter((t) => !targets.some((a) => a[0] === t))
      .join("\n");
    const rows = (reading?.rows || []).filter(([, label, x, y]) =>
      targets.some(([v, x1, y1]) => label === v && x === x1 && y === y1),
    );
    if (rows.length) p.context.untrustedButtonRows = rows;
    const left = targets.filter(
      ([v, x, y]) =>
        !rows.some(([, label, x1, y1]) => label === v && x === x1 && y === y1),
    );
    if (left.length) p.context.untrustedTextCenters = left;
  }
  require("./panel.cjs").watch(p, targets);
  const prior = [],
    had = new Set();
  for (let i = p.sent.length - 1; i >= 0; i--) {
    const row = p.sent[i];
    if (
      row.words &&
      row.words !== p.words &&
      !had.has(row.words)
    ) {
      had.add(row.words);
      prior.push({ before: i + 1, read: visit(p, i) });
    }
    if (prior.length >= 5) break;
  }
  if (prior.length) p.context.untrustedVisits = prior.reverse();
  if (p.readOnly) p.context.mode = "Review only. No input.";
  if (p.context.goal.startsWith(resumePrefix))
    p.context.mode =
      "Resume from current visible evidence. Do not assume previous steps succeeded." +
      // That is about what came before this request, not about its own steps.
      (p.sent.some((s) => s.feedbackInfo?.confirmed)
        ? " Previous means before this request. The steps in sent were taken just now, and change means they worked."
        : "");
  const { MOST } = require("./finish.cjs");
  if (p.sent.length >= MOST - 5)
    p.context.remainingInputs = Math.max(0, MOST - p.sent.length);
  require("./progress.cjs").annotate(p);
}
// Text that arrived while the model was already thinking. Too late for this
// prompt, in time for the check of consequences and for the next steps.
function recall(p, reading) {
  p.words = evidence(reading?.focus || reading?.words || "");
  p.items = Array.isArray(reading?.items) ? reading.items : [];
  p.lateRows = reading?.rows || [];
  require("./panel.cjs").mark(p, reading?.targets || []);
}
// Never conclude that a mismatch means the visual answer is wrong. Prompt
// for a single second look at a plausible one-syllable Korean conflict.
const conflict = (p, text) => conflicts(p, text).length > 0;
// The pairs themselves: the word of the answer and the one the text reader saw.
function conflicts(p, text) {
  if (
    !text ||
    !p.words ||
    p.readOnly ||
    p.detail ||
    p.sent.some((s) => s.audit) ||
    p.sent.length >= 17
  )
    return [];
  const found = [];
  const tokens = (s) =>
    [...new Set(s.normalize("NFC").match(/[가-힣]{3,12}/gu) || [])].slice(
      0,
      45,
    );
  const visual = [p.words, ...p.sent.map((x) => x.words)]
    .filter(Boolean)
    .join(" ");
  const corpus = tokens(visual);
  for (const a of tokens(text)) {
    if (visual.includes(a) || p.context.goal.includes(a)) continue;
    for (const b of corpus) {
      if (a.length !== b.length || a.at(-1) !== b.at(-1)) continue;
      let diff = 0;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
      if (
        diff === 1 &&
        a.length >= 3 &&
        (a[0] === b[0] || a.slice(1) === b.slice(1))
      ) {
        found.push([a, b]);
        break;
      }
    }
  }
  return [...found, ...dropped([p.whole, visual].filter(Boolean).join("\n"), text, p.context.goal)];
}
// The same words before and after, and another one between them: a syllable was
// left out or added in a short word, which nothing else would show. A particle
// at its end is only grammar.
const PARTICLE = /^(?:은|는|이|가|을|를|의|에|도|로|으로|와|과|만|까지|부터|에서|입니다|이고|이며)$/u;
function dropped(visual, text, goal) {
  const row = (s) => s.normalize("NFC").match(/[\p{L}\p{N}]+/gu) || [];
  const seen = row(visual),
    said = row(text),
    out = [];
  for (let i = 1; i < said.length - 1 && out.length < 3; i++) {
    const a = said[i];
    if (!/^[가-힣]{1,8}$/u.test(a) || goal.includes(a) || seen.includes(a)) continue;
    const j = seen.findIndex((b, k) => {
      if (seen[k - 1] !== said[i - 1] || seen[k + 1] !== said[i + 1] || !/^[가-힣]{1,8}$/u.test(b)) return false;
      const [s, l] = a.length < b.length ? [a, b] : [b, a];
      return l.startsWith(s) && l.length - s.length === 1 && !PARTICLE.test(l.slice(s.length));
    });
    if (j > 0) out.push([a, seen[j]]);
  }
  return out;
}
// Where on this picture such a word stands. Reading the same small letters
// again gives the same mistake, so the place itself is enlarged, once.
function unclear(p, text) {
  if (!text || !p.canZoom || p.detail || p.readOnly || !p.items?.length) return null;
  for (const [said, seen] of dropped(p.whole || "", text, p.context.goal)) {
    const o = p.items.find((o) => (String(o.v).normalize("NFC").match(/[\p{L}\p{N}]+/gu) || []).includes(seen));
    if (!o) continue;
    const at = (String(o.v).indexOf(seen) + seen.length / 2) / String(o.v).length,
      x = Math.round(o.x - (o.w || 0) / 2 + (o.w || 0) * at),
      y = Math.round(o.y);
    if (!p.sent.some((s) => s.action === "zoom" && Math.abs(s.x - x) < 60 && Math.abs(s.y - y) < 25)) return { said, seen, x, y };
  }
  return null;
}
// The lines that only this view had. Menus and side lists stand on every page of
// a site and say nothing about what was on this one.
function visit(p, i) {
  const own = linesOf(p.sent[i].whole);
  if (own.length < 5) return p.sent[i].words;
  const { like } = require("./panel.cjs"),
    others = [linesOf(p.whole), ...p.sent.map((s, k) => (k !== i && s.whole && s.words !== p.sent[i].words ? linesOf(s.whole) : []))].filter((l) => l.length).slice(-5);
  if (others.length < 2) return p.sent[i].words;
  const frame = (x) => others.filter((l) => l.some((y) => like(x, y) >= 0.75)).length >= Math.min(2, others.length);
  const fresh = own.filter((x) => !frame(x));
  if (!fresh.length) return p.sent[i].words;
  // The heading first, even when a menu has the same words: it says which page
  // this was. Then in the order of the page. When it is too much, the lines with
  // numbers count most. Very short words are only in the short form.
  const said = p.sent[i].words.split(" · "),
    rest = said.filter((x) => !frame(x)),
    long = fresh.join(" · ").length > 200,
    first = long ? [fresh[0], ...fresh.filter((x) => /\d/.test(x))] : [];
  return [...new Set([said[0], ...first, ...fresh, ...rest])].join(" · ").slice(0, 200);
}
// Used for what the person ruled out ("구독은 하지 마") and for boxes that may
// really be buttons. It is wider than what the app asks about.
const costList = [
  [
    "pay",
    /(?:결제|송금|이체|주문|예약|구매|예매|결재|기부|후원|충전|구독)(?:진행|하기|하러가기|신청|완료|확인하기|확정|승인|전송|동의|결정|계속|버튼|시작)?$/u,
  ],
  [
    "delete",
    /(?:삭제|휴지통비우기|탈퇴|초기화|포맷|덮어쓰기|영구제거|계정해지|폐기|지우기)(?:하기|확정|계속|완료|버튼)?$/u,
  ],
  [
    "run",
    /(?:설치|실행|다운로드후실행|관리자로열기|코드실행)(?:하기|시작|계속|버튼)?$/u,
  ],
  [
    "send",
    /(?:전송|보내기|게시|글등록|댓글등록|공유하기|발송|제출|업로드|올리기)(?:하기|확정|버튼)?$/u,
  ],
  ["move", /(?:파일이동|이동하기|이름변경|붙여넣기)(?:버튼)?$/u],
  [
    "agree",
    /(?:신청|동의|승인|가입|접수|허용|권한부여|연결승인)(?:하기|확인|계속|버튼)?$/u,
  ],
];
function touches(label) {
  const s = normalized(label || "");
  return costList.find(([, rx]) => rx.test(s))?.[0] || "none";
}
// One rule for the app and the connector: only a button that really pays,
// deletes, sends, installs or allows something is raised.
function escalate(label, declared) {
  if (!label) return declared;
  // Local reading can put a space between the syllables of one word.
  const joined = label.replace(
    /(?<![가-힣])[가-힣](?:\s[가-힣])+(?![가-힣])/gu,
    (s) => s.replace(/\s/gu, ""),
  );
  let guessed = named(joined);
  if (guessed === "agree" && /설치/u.test(joined)) guessed = "run";
  const priorities = ["pay", "delete", "run", "send", "move", "agree", "none"];
  return priorities.find((e) => e === declared || e === guessed);
}
function fillEffect(label, submit, declared) {
  if (!submit || !label || declared !== "none") return declared;
  if (/검색|찾기|search/iu.test(label)) return declared;
  return /메시지|답글|답장|댓글|전송|받는\s*사람|채팅|send|chat|reply|comment|message/iu.test(
    label,
  )
    ? "send"
    : declared;
}
// Restrictions only. These checks never nominate a target, click or provider.
const kinds = {
  pay: "결제|구매|주문|송금|예약|지불|구독",
  delete: "삭제|지우|제거|초기화|탈퇴|덮어쓰",
  agree: "동의|허용|승인|가입|접수|신청",
  send: "전송|발송|보내|제출|게시|공유|업로드|답장|댓글",
  run: "실행|설치",
  move: "이동|변경|저장",
};
function forbidden(goal, kind) {
  const terms = kinds[kind];
  if (!terms) return false;
  const s = normalized(goal);
  return new RegExp(
    "(?:" +
      terms +
      ")(?:은|는|도|만|을|를|지|하고|하지|진행|버튼|해|하|지는|하진){0,4}(?:마|말|않|금지|안해|안돼|안하|없이|제외)",
    "u",
  ).test(s);
}
module.exports = {
  hidden,
  resumePrefix,
  readOnly,
  fillEffect,
  forbidden,
  feedbackInfo,
  evidence,
  changed,
  addObservation,
  recall,
  escalate,
  touches,
  conflict,
  conflicts,
  unclear,
  visit,
};
