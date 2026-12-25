"use strict";
// Speech recognition writes a name it has never met as the nearest ordinary
// words. A name that is known, or that stands on the screen, and sounds almost
// the same is offered to the model as a hint. It never changes the goal itself.
const letters = (s) =>
  String(s).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const count = (s) => [...s].length;
const endings =
  /(?:에서는|으로는|에서|으로|에게|한테|까지|부터|이랑|하고|이라는|라는|이라고|라고|에|을|를|은|는|이|가|로|도|의|랑|와|과|만)$/u;
const ending = /[을를은는이가에의도로만와과]$/u;
// Korean is compared by its single sounds: 원리 and 멀리 share three of five.
function closeness(a, b) {
  const x = a.normalize("NFD"),
    y = b.normalize("NFD");
  let row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++)
      next.push(
        Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)),
      );
    row = next;
  }
  return 1 - row[y.length] / Math.max(x.length, y.length);
}
const oneInFour = (a, b) => {
  const x = [...a],
    y = [...b];
  return (
    x.length === y.length &&
    x.filter((s, i) => s !== y[i]).length <= Math.floor(x.length / 4)
  );
};
// A syllable that shares no sound at all with the other one was not misheard for
// it: 산 is no 짐, but 중 can be 층.
const akin = (a, b) => {
  const x = [...a],
    y = [...b];
  return x.length !== y.length || x.every((s, i) => s === y[i] || share(s, y[i]));
};
const share = (a, b) => {
  const x = a.normalize("NFD"),
    y = b.normalize("NFD");
  return [...x].some((s, i) => s === y[i]) || soft(x[0]) === soft(y[0]);
};
// The plain, the tense and the breathy consonant of one kind: ㄱ, ㄲ and ㅋ.
const KINDS = ["ᄀᄁᄏ", "ᄃᄄᄐ", "ᄇᄈᄑ", "ᄉᄊ", "ᄌᄍᄎ"];
const soft = (c) => KINDS.find((k) => k.includes(c)) || c;
const SHORT = 4,
  LONG = 14,
  ENOUGH = 0.68;
// One to three neighbouring words, as said and without the particle at the end.
function phrases(text, most = 3) {
  const words = String(text).match(/[\p{L}\p{N}]+/gu) || [];
  const out = [];
  for (let i = 0; i < words.length; i++)
    for (let n = 1; n <= most && i + n <= words.length; n++) {
      const v = words.slice(i, i + n).join(" ");
      out.push({ v, k: letters(v), from: i, to: i + n });
      const bare = v.replace(endings, "");
      if (bare !== v && count(letters(bare)) >= 2)
        out.push({ v: bare, k: letters(bare), from: i, to: i + n });
    }
  return out;
}
const fits = ({ k }) => {
  const n = count(k);
  return n >= SHORT && n <= LONG && /\p{L}/u.test(k) && !/^\d/u.test(k);
};
// `names` come from memory, `lines` were read on this screen.
function misheard(goal, names = [], lines = []) {
  const every = phrases(goal),
    said = every.filter(fits);
  if (!said.length) return [];
  const known = [
    ...names.map((v) => ({ v, k: letters(v), sure: true })).filter(fits),
    ...lines.flatMap((v) => phrases(v)).filter(fits).map((q) => ({ ...q, sure: false })),
  ];
  const whole = known.map((q) => q.k);
  // Words that stand somewhere exactly as they were heard were heard right.
  const right = new Set();
  for (const q of every)
    if (count(q.k) >= 2 && whole.some((k) => k.includes(q.k)))
      for (let i = q.from; i < q.to; i++) right.add(i);
  const found = [];
  for (const q of said) {
    let sure = 0;
    for (let i = q.from; i < q.to; i++) if (right.has(i)) sure++;
    if (sure === q.to - q.from) continue;
    for (const c of known) {
      // Next to a word that was heard right only one syllable in four may
      // differ. Otherwise two names that begin alike would count as one.
      if (sure && !oneInFour(q.k, c.k)) continue;
      if (Math.abs(count(q.k) - count(c.k)) > (c.sure ? 1 : 0)) continue;
      if (!c.sure && !akin(q.k, c.k)) continue;
      const near = closeness(q.k, c.k);
      if (near < ENOUGH || near === 1) continue;
      // 회의록을 and 회의록은 differ in the ending only.
      if (
        q.k.slice(0, -1) === c.k.slice(0, -1) &&
        ending.test(q.k) &&
        ending.test(c.k)
      )
        continue;
      found.push({ heard: q.v, maybe: c.v.trim(), near: near + (c.sure ? 0.1 : 0), from: q.from, to: q.to });
    }
  }
  found.sort((a, b) => b.near - a.near);
  const out = [];
  for (const f of found) {
    if (out.some((o) => f.from < o.to && o.from < f.to)) continue;
    out.push(f);
    if (out.length === 2) break;
  }
  return out.map(({ heard, maybe }) => ({ heard, maybe }));
}
module.exports = { misheard, closeness, letters };
