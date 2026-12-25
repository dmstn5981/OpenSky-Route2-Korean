"use strict";
// Numbers that identify something: a phone, a booking, a parcel. One wrong digit makes them worthless, and a model
// that did not hear or read one well writes a likely one instead.
const DIGITS = { 공: 0, 영: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 };
const D = "공영일이삼사오육륙칠팔구";
const ENDS = "(?:이?야|이?에요|예요|입니다|이?고|이?니까|이?라고|이?랑|이?면|으?로|번(?:으로|이야|이고|이에요|입니다|이|은|을)?|하고|에|을|를|은|는|이|가|와|과)?";
const SPOKEN = new RegExp(`^([${D}]+)(${ENDS})$`, "u"),
  WRITTEN = new RegExp(`^(\\d+)(${ENDS})$`, "u"),
  // After a digit that ends in a consonant the "이" belongs to what follows it.
  JOINED = new RegExp(`^([${D}]*[일삼육륙칠팔])(이(?:야|에요|고|니까|라고|랑|면))$`, "u");
function token(t) {
  const m = t.match(JOINED) || t.match(SPOKEN);
  if (m) return { said: m[1], digits: [...m[1]].map((c) => DIGITS[c]).join(""), spoken: true, ends: m[2] };
  const n = t.match(WRITTEN);
  return n && { said: n[1], digits: n[1], spoken: false, ends: n[2] };
}
// A phone number is written with dashes in Korea, and most forms take nothing else.
const phone = (n) => (n.match(/^(010)(\d{4})(\d{4})$/u) || n.match(/^(01[16-9]|02|0[3-7]\d|080)(\d{3,4})(\d{4})$/u))?.slice(1).join("-") || "";
// Digits that somebody read out one by one, as speech recognition writes them. Short words such as 이사 or 오이 are made
// of the same syllables, so a longer group has to stand among them.
// "만 팔천팔십이" is 18082. A number of several parts is worked out here, because a model easily drops one of them. With one
// part only it may be another word: 이천 is a town as well.
const UNIT = { 십: 10, 백: 100, 천: 1000 };
function amounts(text) {
  const out = [];
  for (const m of String(text).normalize("NFC").matchAll(/(?<![가-힣])[일이삼사오육륙칠팔구십백천만억]+(?: [일이삼사오육륙칠팔구십백천만]+)*/gu)) {
    const words = m[0],
      flat = words.replaceAll(" ", "");
    if (new Set(flat.match(/[십백천만억]/gu) || []).size < 2 || (flat === "천만" && /^(?:에|의)/u.test(String(text).normalize("NFC").slice(m.index + words.length)))) continue;
    let all = 0,
      part = 0,
      one = 0,
      last = Infinity,
      big = Infinity,
      fine = true;
    for (const c of flat) {
      if (DIGITS[c]) {
        if (one) fine = false;
        one = DIGITS[c];
      } else if (UNIT[c]) {
        if (UNIT[c] >= last) fine = false;
        part += (one || 1) * UNIT[c];
        last = UNIT[c];
        one = 0;
      } else {
        const by = c === "만" ? 1e4 : 1e8;
        if (by >= big) fine = false;
        all += (part + one || 1) * by;
        part = one = 0;
        last = Infinity;
        big = by;
      }
    }
    // The last 이 can be a particle: 이만 오천이 더.
    if (flat.endsWith("이") && !/^\s*(?:번|원|개|호|명|년|층|킬로|미터|점|쪽|권|도|퍼센트|프로)/u.test(String(text).normalize("NFC").slice(m.index + words.length))) fine = false;
    if (fine) out.push({ said: words, digits: String(all + part + one) });
  }
  return out;
}
// "한 사 분" is about four minutes. With the word for "about" in front, which is also the one for "one", a model easily hears an
// hour or one of something.
const FEW = { 두: 2, 세: 3, 서: 3, 석: 3, 네: 4, 너: 4, 넉: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9 },
  TENS = { 열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40, 쉰: 50, 예순: 60, 일흔: 70, 여든: 80, 아흔: 90 },
  NEAR = new RegExp(
    `(?<![가-힣])한 ?((?:${Object.keys(TENS).join("|")})?(?:${Object.keys(FEW).join("|")})?|[일이삼사오육륙칠팔구]?십?[일이삼사오육륙칠팔구]?) ?(분|초|시간|시|일|주일|주|달|개월|년|명|사람|개|장|권|병|잔|킬로|미터|도|퍼센트|프로|페이지|쪽|번|원)(?![가-힣]{0,2}(?:들|께서))`,
    "gu",
  );
function about(text) {
  const out = [];
  for (const m of String(text).normalize("NFC").matchAll(NEAR)) {
    const w = m[1];
    if (!w) continue;
    let n = 0;
    const ten = Object.keys(TENS).find((k) => w.startsWith(k));
    if (ten || FEW[w]) n = (TENS[ten] || 0) + (FEW[ten ? w.slice(ten.length) : w] || 0);
    else {
      const s = /^([^십]?)(십?)([^십]?)$/u.exec(w);
      n = s[2] ? (DIGITS[s[1]] || 1) * 10 + (DIGITS[s[3]] || 0) : DIGITS[s[1]] || DIGITS[s[3]] || 0;
    }
    if (n) out.push({ said: m[0], digits: "약 " + n + m[2] });
  }
  return out.slice(0, 3);
}
function said(text) {
  const found = [];
  let run = [];
  const close = () => {
    const words = run.map((r) => r.said).join(" "),
      n = run.reduce((a, r) => a + r.digits.length, 0);
    if (n >= 4 && run.some((r) => r.spoken && r.digits.length >= 3) && /[공영삼육륙칠팔]/u.test(words))
      found.push({ said: words, digits: phone(run.map((r) => r.digits).join("")) || run.map((r) => r.digits).join(" ") });
    run = [];
  };
  for (const part of String(text).normalize("NFC").split(/[\s,.\-–—]+/u)) {
    if (!part || part === "다시") continue;
    const t = token(part);
    if (!t) {
      close();
      continue;
    }
    run.push(t);
    if (t.ends && t.ends !== "에") close();
  }
  close();
  return found.slice(0, 3);
}
const bare = (s) => String(s ?? "").replace(/\D/gu, "");
const dated = (n) => /^(?:19|20)\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:\d{2}|\d{4}|\d{6})?$/u.test(n);
// Seven digits and more that stand together, whatever separates them. Amounts have commas and dates are worked out.
const long = (text) => (String(text).match(/\d(?:[ \-().·]{0,2}\d){6,}/gu) || []).map(bare).filter((n) => !dated(n));
// A number in a text that is to be typed and that no source shows: not the request, no screen, no note.
function invented(p, text) {
  const wanted = long(text);
  if (!wanted.length) return "";
  const c = p.context || {},
    goal = String(c.goal || ""),
    sources = [
      goal,
      said(goal).map((x) => x.digits).join(""),
      goal.split(/[\s,.\-–—]+/u).map((t) => token(t)?.digits || bare(t)).join(""),
      JSON.stringify([c.previous, c.memory, c.orderSoFar, p.looks]),
      p.words,
      p.whole,
      ...(p.items || []).map((o) => o.v),
      (p.items || []).map((o) => o.v).join(" "),
      ...(p.sent || []).flatMap((s) => [s.note, s.left, s.text, s.label]),
      c.untrustedReadBefore?.text,
    ].map((s) => bare(typeof s === "string" ? s : JSON.stringify(s ?? "")));
  return wanted.find((n) => !sources.some((s) => s.includes(n))) || "";
}
// The same thing written another way, or one of the two with more of it. Then the old line has to go.
function corrects(old, text) {
  const flat = (s) => String(s).normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const a = flat(old),
    b = flat(text);
  if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= Math.max(a.length, b.length) * 0.4;
}
// A day taken from an open calendar although nobody named one: the request holds no day, no weekday and no other word for one,
// and no page of this request showed it. "In March" alone is no day.
const DAY = /\d{1,2}\s*일(?!\s*(?:간|동안|치))|(?:^|[^\d.])\d{1,2}\s*[/.\-]\s*\d{1,2}(?!\d)|[월화수목금토일]요일|(?:이번|다음|다다음|지난)\s*주|주말|평일|휴일|연휴|오늘|내일|모레|글피|어제|그제|하루|이틀|사흘|나흘|닷새|엿새|이레|여드레|아흐레|열흘|보름|며칠|일주일|날\s*(?:뒤|후)|말일|월말|월초|초하루|그믐|첫\s*날|마지막\s*날|[일이삼사오육칠팔구십]+\s*일(?=[\s에로날부까이은,.]|$)|아무|빠른|빨리|이른|가까운|설날|추석|성탄|크리스마스|생일|생신|기념일|제사|명절|어린이날|어버이날/u;
function ownDay(p, s) {
  const d = /^(?:\d{1,2}월\s*)?([1-9]|[12]\d|3[01])일?(?:\s*\([월화수목금토일]\))?$/u.exec(String(s?.label || "").trim())?.[1];
  if (!d || DAY.test(p.context?.goal || "") || !require("./aim.cjs").monthOf({ items: p.items || [] }, s.x, s.y)) return "";
  const c = p.context || {},
    known = [JSON.stringify([c.previous, c.memory]), ...(p.sent || []).flatMap((x) => [x.note, x.whole, x.text])].join("\n");
  return new RegExp(`(?<!\\d)0?${d}\\s*일|[./-]\\s?0?${d}(?!\\d)`, "u").test(known) ? "" : d;
}
// Which day “다음 주 금요일” or “사흘 뒤” is, counted here and not guessed by the model. The week begins on Monday. Today is what
// the page itself calls today, or else what this PC says.
const WEEKDAYS = "일월화수목금토",
  BYDAY = { 그제: -2, 그저께: -2, 어제: -1, 오늘: 0, 내일모레: 2, 내일: 1, 모레: 2, 글피: 3 },
  DAYS_ON = { 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 엿새: 6, 이레: 7, 일주일: 7, 여드레: 8, 아흐레: 9, 열흘: 10, 보름: 15 },
  STATED = /오늘은?\s*[:(]?\s*(?:(20\d\d)\s*[년./-]\s*)?(\d{1,2})\s*[월./-]\s*(\d{1,2})\s*일?\s*\(?([일월화수목금토])?/u;
function statedDay(text, now = new Date()) {
  const m = STATED.exec(String(text || ""));
  if (!m) return null;
  // Without a year, it is the one near today in which the weekday fits.
  const years = m[1] ? [+m[1]] : m[4] ? [0, 1, -1].map((n) => now.getFullYear() + n) : [];
  for (const y of years) {
    const d = new Date(y, m[2] - 1, +m[3], 12);
    if (d.getMonth() === m[2] - 1 && d.getDate() === +m[3] && (m[1] || WEEKDAYS[d.getDay()] === m[4])) return d;
  }
  return null;
}
function meant(goal, today = new Date()) {
  const plus = (n) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n, 12),
    name = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${WEEKDAYS[d.getDay()]}요일`,
    monday = -((today.getDay() + 6) % 7),
    out = {};
  const text = String(goal || "");
  for (const m of text.matchAll(/(지난|이번|다음|담|다다음)\s*주\s*([월화수목금토일])요일/gu))
    out[m[0]] = name(plus(monday + { 지난: -7, 이번: 0, 다음: 7, 담: 7, 다다음: 14 }[m[1]] + ((WEEKDAYS.indexOf(m[2]) + 6) % 7)));
  for (const m of text.matchAll(/(지난|이번|다음)\s*(?:주\s*)?주말/gu)) {
    const n = monday + { 지난: -7, 이번: 0, 다음: 7 }[m[1]] + 5;
    out[m[0]] = name(plus(n)) + ", " + name(plus(n + 1));
  }
  for (const m of text.matchAll(/(?<!\p{L})(내일모레|그저께|그제|어제|오늘|내일|모레|글피)/gu)) out[m[1]] = name(plus(BYDAY[m[1]]));
  for (const m of text.matchAll(/(?:(?<!\d)(\d{1,2})\s*일|(하루|이틀|사흘|나흘|닷새|엿새|이레|일주일|여드레|아흐레|열흘|보름))\s*(?:뒤|후|있다가)/gu)) out[m[0]] = name(plus(m[1] ? +m[1] : DAYS_ON[m[2]]));
  return Object.keys(out).length ? { today: name(plus(0)), ...out } : null;
}
// How long somebody wants a thing to go on: “1분 동안”, “삼십 초간”, “한 시간 내내”. Days are never meant that way.
const HOW_MANY = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 열: 10, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 십: 10, 십오: 15, 이십: 20, 삼십: 30, 사십: 40, 오십: 50, 육십: 60 },
  LASTS = { 초: 1000, 분: 60000, 시간: 3600000, second: 1000, minute: 60000, hour: 3600000 };
function span(goal) {
  const t = String(goal || ""),
    m = /(?<![\p{L}\d.])(\d{1,3}|[한두세네일이삼사오십열]|다섯|십오|[이삼사오육]십)\s*(시간|분|초)\s*(반)?\s*(?:정도|쯤)?\s*(?:동안|간(?!격)|내내)/u.exec(t) || /\bfor (\d{1,3}) (second|minute|hour)s?\b/iu.exec(t);
  if (!m) return null;
  const unit = LASTS[m[2].toLowerCase()],
    ms = (HOW_MANY[m[1]] || +m[1]) * unit + (m[3] ? unit / 2 : 0);
  return ms > 0 ? { said: m[0].trim(), ms } : null;
}
module.exports = { said, about, amounts, invented, corrects, ownDay, meant, statedDay, span };
