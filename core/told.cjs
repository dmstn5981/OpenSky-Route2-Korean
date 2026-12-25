"use strict";
// The model writes down in its own words what is left to do: "take bibim noodles, then two bowls, less spicy". When its press has
// opened a list, that sentence often names the very entry. If exactly one entry of the list is named there as the one to take,
// it is the next press, and nobody has to think about it again. At any doubt the model looks itself.
const lists = require("./lists.cjs");
const NATIVE = { 하나: 1, 한: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 넷: 4, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12, 스무: 20 };
const PEOPLE = "명|사람|인",
  THINGS = "개|그릇|잔|병|봉지|권|장|대|마리|켤레|송이|벌|조각|상자|통|판|인분|묶음|세트",
  OTHER = "시간|시|분|박|일|주|달|층|번|곡|칸|자리",
  UNIT = `${PEOPLE}|${THINGS}|${OTHER}`;
const SPOKEN = new RegExp(`(?<![가-힣])(${Object.keys(NATIVE).sort((a, b) => b.length - a.length).join("|")})\\s*(?=(?:${UNIT})(?![가-힣]{2}))`, "gu");
const figures = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(SPOKEN, (m, n) => NATIVE[n]).replace(/(?<![가-힣])(둘|셋|넷)(?=으?로|을|만|[^가-힣]|$)/gu, (m, n) => NATIVE[n]);
const skip = /[\s\p{P}\p{S}]/u;
// The text without spaces and signs, and where each letter of it stood.
function flat(s) {
  let v = "";
  const at = [];
  for (let i = 0; i < s.length; i++)
    if (!skip.test(s[i])) {
      v += s[i];
      at.push(i);
    }
  return { v, at };
}
// Named to be taken, not to be looked at, left out or done already.
const CHOOSE = "(?:선택|고르|고른|골라|설정|변경|바꾸|바꿔|맞추|맞춰|지정|체크|클릭|누르|눌러)(?!\\s*(?:됨|된|되|돼|했|함|완료|시도))",
  TO = `(?:을|를|으로|로)?\\s*${CHOOSE}|(?:으로|로)(?![가-힣])`,
  SURE = new RegExp(`^["'”’)\\]]*\\s*(?:\\([^()]{0,14}\\))?\\s*(?:${TO})`, "u"),
  TAKE = new RegExp(`^["'”’)\\]]*\\s*(?:\\([^()]{0,14}\\))?\\s*(?:$|[,·/+&|;]|${TO}|(?:하나|\\d{1,3}\\s*(?:${UNIT})?)(?![\\d.:]))`, "u");
const CLOSED = /마감|품절|매진|불가|종료|없음|끝남|팔림|안\s?됨|예약\s?중|sold\s?out|unavailable|closed/iu;
const DAY = /\s*[(\[](?:[월화수목금토일](?:요일)?|sun|mon|tue|wed|thu|fri|sat)[)\]]\s*$/iu;
// Where these words stand in the sentence as the entry to take. The name of the box may stand between: "window seat, choose".
function named(left, words, field = "") {
  const l = flat(left),
    w = flat(words).v,
    f = flat(field).v;
  if (!w) return 0;
  let n = 0;
  for (let i = l.v.indexOf(w); i >= 0; i = l.v.indexOf(w, i + 1)) {
    const from = l.at[i],
      own = f.length >= 2 && l.v.startsWith(f, i + w.length) ? f.length : 0,
      to = l.at[i + w.length + own - 1] + 1,
      before = left[from - 1] || " ",
      rest = left.slice(to);
    if (/[\p{L}\p{N}]/u.test(before) || (/\d$/u.test(w) && /^\d/u.test(rest))) continue;
    if ((w.length < 2 ? SURE : TAKE).test(rest)) n++;
  }
  return n;
}
// The words beside or above the box that was pressed.
const field = (p, a) =>
  (p.items || [])
    .filter((o) => (Math.abs(o.y - a.y) <= 10 && o.x < a.x - 10 && a.x - o.x <= 300) || (a.y - o.y >= 10 && a.y - o.y <= 45 && Math.abs(o.x - a.x) <= 150))
    .sort((m, n) => 4 * Math.abs(m.y - a.y) + Math.abs(m.x - a.x) - 4 * Math.abs(n.y - a.y) - Math.abs(n.x - a.x))[0]?.v || "";
const alike = (u) => ([PEOPLE, THINGS].find((g) => g.split("|").includes(u)) || u);
const only = (list) => (list.length === 1 ? list[0] : null);
// A list of amounts: the one that stands behind the name or with the unit of this box.
function amount(p, a, list, left) {
  const all = list.map((o) => figures(o.v).trim().match(new RegExp(`^(\\d{1,3})\\s*(${UNIT})?$`, "u")));
  if (!all.every(Boolean)) return null;
  const f = figures(field(p, a)),
    unit = all[0][2] || f.match(new RegExp(`몇\\s*(${UNIT})(?![가-힣])`, "u"))?.[1] || (/수량|개수|갯수|quantity|qty/iu.test(f) ? "개" : /인원/u.test(f) ? "명" : "");
  const found = new Set(),
    take = (m, end) => TAKE.test(left.slice(end)) && found.add(+m[1]);
  if (unit) for (const m of left.matchAll(new RegExp(`(?<![\\d.,:])(\\d{1,3})\\s*(?:${alike(unit)})(?!\\s*(?:간|전|뒤|후에))`, "gu"))) take(m, m.index + m[0].length);
  const name = flat(f).v.replace(/^몇/u, "");
  if (name) {
    const l = flat(left);
    for (let i = l.v.indexOf(name); i >= 0; i = l.v.indexOf(name, i + 1)) {
      const m = left.slice(l.at[i + name.length - 1] + 1).match(/^\s*수?(?:을|를|은|는|이|가)?\s*(\d{1,3})(?![\d.,:]*\d)/u);
      if (m) found.add(+m[1]);
    }
  }
  if (!found.size) for (const m of left.matchAll(/(?<![\d.,:])(\d{1,3})(?![\d.,:]\d)/gu)) if (SURE.test(left.slice(m.index + m[0].length))) found.add(+m[1]);
  return found.size === 1 ? only(list.filter((o, i) => +all[i][1] === [...found][0])) : null;
}
// "7 o'clock" is "7 in the morning" where the list holds no other seven.
const HOUR = /(오전|오후|아침|점심|낮|저녁|밤|새벽)?\s*(\d{1,2})\s*시(?!간)\s*(?:(\d{1,2})\s*분|(반))?/u,
  early = (s) => (/오전|아침|새벽/u.test(s || "") ? 1 : /오후|점심|낮|저녁|밤/u.test(s || "") ? 2 : 0),
  minute = (m) => (m[4] ? 30 : +(m[3] || 0));
function hour(list, left) {
  const all = list.map((o) => figures(o.v).trim().match(new RegExp(`^${HOUR.source}$`, "u")));
  if (all.filter(Boolean).length < Math.max(2, list.length * 0.6)) return null;
  const said = [...left.matchAll(new RegExp(HOUR.source, "gu"))].filter((m) => TAKE.test(left.slice(m.index + m[0].length)));
  const hits = new Set(said.map((s) => only(list.filter((o, i) => all[i] && +all[i][2] === +s[2] && minute(all[i]) === minute(s) && (!early(s[1]) || !early(all[i][1]) || early(s[1]) === early(all[i][1]))))));
  return hits.size === 1 ? [...hits][0] : null;
}
// What is still open between several is not settled by naming one of them.
const OPEN = /중에|중에서|가운데|비교|아니면|또는|없으면|안\s?되면|보다\s/u;
// Choices stand below each other, each in a row of its own, and begin or end at one line.
const even = (list, at) => { const v = list.map(at).sort((m, n) => m - n), mid = v[v.length >> 1]; return v.filter((n) => Math.abs(n - mid) <= 8).length >= Math.max(2, list.length * 0.6); };
function rows(list) {
  for (let i = 1; i < list.length; i++) if (list[i].y - list[i - 1].y < 10) return false;
  return [(o) => o.x - (o.w || 0) / 2, (o) => o.x, (o) => o.x + (o.w || 0) / 2].some((at) => even(list, at));
}
function entry(p, acts, last) {
  const a = acts.at(-1);
  if (!last?.left || last.action !== "click" || !a || a.action !== "click" || p.cover || p.readOnly || p.detail || OPEN.test(last.left)) return null;
  // The arrow of a closed box is read as a comma or a v: that is a box and no entry.
  const list = lists.open(p, acts).filter((o) => !/\s[,vV∨˅⌄▾▼]$/u.test(o.v.trim()));
  if (list.length < 2 || !rows(list)) return null;
  // The days of a month have a head of their own.
  const bare = list.filter((o) => /^\d{1,2}$/u.test(o.v.trim())).length;
  if (bare >= 2 && bare < list.length) return null;
  const left = figures(last.left),
    name = figures(field(p, a)),
    own = flat(figures(last.label)).v,
    hits = list
      .map((o) => ({ o, w: figures(o.v.trim().replace(DAY, "")) }))
      .filter(({ w }) => !/^\d+$/u.test(flat(w).v) && named(left, w, name))
      .map((h) => ({ ...h, f: flat(h.w).v }));
  const best = hits.filter((h) => !hits.some((q) => q !== h && q.f !== h.f && q.f.includes(h.f))),
    hit = best.length === 1 ? best[0].o : best.length ? null : amount(p, a, list, left) || hour(list, left);
  if (!hit || CLOSED.test(hit.v) || (own && flat(figures(hit.v)).v === own)) return null;
  return hit;
}
module.exports = { entry, figures, named, field, rows, CLOSED };
