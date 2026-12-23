"use strict";
// Small text is easy to miss by a few pixels. The model says which words it
// wants to press and where. Local reading knows where words are to the pixel.
// Together they give the place, without any rule for a site or a program:
//  - the named words are at the point: nothing changes, or it moves to their
//    middle when it was at the very edge
//  - they were read close by, once: the point goes onto them
//  - the point is on other words and the named ones are elsewhere: ask again
// Words that were not read, icons and drawings stay with the model's point.
const { history } = require("./progress.cjs");
const { like: near } = require("./panel.cjs");
const fold = (s) =>
  (s || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]/gu, "");
// What people add when they describe a control. Not part of its words.
const kinds =
  /(?:\s|^)(?:버튼|단추|링크|탭|메뉴|아이콘|항목|입력란|입력창|입력칸|검색창|검색란|텍스트|제목|스위치|토글|체크박스|칸|button|link|tab|menu|icon|item|field|box|switch|toggle|checkbox|text|title)(?=\s|$)/giu;
const NEAR_X = 90;
const NEAR_Y = 42;
// How far a point can be off and still be a slip, for words that exist once.
const FAR_Y = 130;

const box = (o) => ({
  l: o.x - o.w / 2,
  r: o.x + o.w / 2,
  t: o.y - o.h / 2,
  b: o.y + o.h / 2,
});
const inside = (o, x, y, pad = 0) => {
  const e = box(o);
  return x >= e.l - pad && x <= e.r + pad && y >= e.t - pad && y <= e.b + pad;
};
// The part of a line that holds the words, as its own box. Words that stand far
// apart are often read as one line, so only the place of each word counts.
function part(o, name) {
  const words = o.words || [];
  if (!words.length) return null;
  let flat = "";
  const from = [];
  words.forEach((w, i) => {
    for (const f of fold(w.v)) {
      flat += f;
      from.push(i);
    }
  });
  const at = flat.indexOf(name);
  // The same words twice in one line do not tell which one is meant.
  if (at < 0 || flat.indexOf(name, at + 1) >= 0) return null;
  const first = words[from[at]],
    last = words[from[at + name.length - 1]];
  const l = first.l,
    w = last.l + last.w - first.l;
  const v = words
    .slice(from[at], from[at + name.length - 1] + 1)
    .map((q) => q.v)
    .join(" ");
  return { x: l + w / 2, y: o.y, w, h: o.h, v };
}
// How alike two readings are, for single letters that were misread. A number
// that differs is never a misreading: March is not August.
const numbers = (s) => s.replace(/\D/g, "");
const alike = (a, b) =>
  Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 3 || numbers(a) !== numbers(b)
    ? 0
    : likeness(a, b);
// Two small syllables are misread most often. Korean is then compared by its
// single sounds: 켜짐 and 켜침 differ in one of five. Short words that are
// really different can be as close, so this needs a row to go with it.
const sounds = (a, b) =>
  numbers(a) === numbers(b) ? likeness(a.normalize("NFD"), b.normalize("NFD")) : 0;
function likeness(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}
// Every place where the named words were read. 3: these words and no others,
// 2: among other words of a line, 1: a part of a long title or a misreading.
function places(p, name) {
  const found = [];
  for (const o of p.items || []) {
    const v = fold(o.v);
    if (!v) continue;
    if (v === name) found.push({ ...o, grade: 3 });
    else if (name.length >= 2 && v.includes(name)) {
      const q = part(o, name);
      if (q) found.push({ ...q, grade: fold(q.v) === name ? 3 : 2 });
    } else if (v.length >= 4 && name.includes(v) && v.length / name.length >= 0.5)
      found.push({ ...o, grade: 1 });
    // A misreading, or simply a neighbour with a similar name: 월요일, 수요일.
    else if (alike(v, name) >= 0.72) found.push({ ...o, grade: 1, doubt: true });
  }
  return found;
}
// "자동 재생 켜짐" names a row and the button in it.
function inRow(p, name) {
  const rows = p.context?.untrustedButtonRows || p.lateRows || [];
  return rows.filter(([title, label]) => {
    const t = fold(title),
      l = fold(label);
    return (
      t.length >= 2 &&
      l &&
      name.includes(t) &&
      name.replace(t, "").includes(l) &&
      name.length <= t.length + l.length + 4
    );
  });
}
// "3월 보고서 열기": the words of a row first, then those of the control in it.
// Works for any list or table, also when each row has the same control.
function inLine(p, name, x) {
  const out = [];
  for (const o of p.items || []) {
    const words = o.words?.length ? o.words : [];
    for (let i = 0; i < words.length; i++) {
      let v = "";
      for (let j = i; j < words.length && j < i + 5; j++) {
        v += fold(words[j].v);
        const rest = name.slice(0, -v.length);
        if (!v || v.length > name.length - 2) break;
        if (!name.endsWith(v) || rest.length < 2) continue;
        const l = words[i].l,
          w = words[j].l + words[j].w - l;
        const c = { x: l + w / 2, y: o.y, w, h: o.h, v: words.slice(i, j + 1).map((q) => q.v).join(" ") };
        for (const t of p.items) {
          if (Math.abs(t.y - o.y) > Math.max(6, 0.6 * Math.max(t.h, o.h))) continue;
          const row = fold(t.v);
          const own = t === o ? part(t, rest) : null;
          if (t === o && (!own || Math.abs(own.x - c.x) < 1)) continue;
          const q = own || (row === rest ? t : row.includes(rest) ? part(t, rest) : null);
          const grade = q && fold(q.v) === rest ? 3 : q ? 2 : alike(row, rest) >= 0.72 ? 1 : 0;
          if (grade) out.push({ ...c, grade });
        }
      }
    }
  }
  const top = Math.max(0, ...out.map((o) => o.grade));
  const best = out.filter((o) => o.grade === top);
  const lines = new Set(best.map((o) => Math.round(o.y)));
  if (!top || lines.size !== 1) return null;
  return best.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
}
// The same control in several rows. The row the model named, or else the one
// its note is about, tells which of them it means.
function whichRow(p, s, found) {
  const same = found.filter((o) => o.grade >= 2);
  if (same.length < 2) return null;
  const said = fold(s.row),
    note = fold(s.note);
  const beside = (c) =>
    (p.items || []).filter(
      (t) =>
        Math.abs(t.y - c.y) <= Math.max(6, 0.6 * Math.max(t.h, c.h)) &&
        (Math.abs(t.x - c.x) > (t.w + c.w) / 2 || t.w > c.w * 2),
    );
  const by = (test) => {
    const hits = same.filter((c) => beside(c).some((t) => test(fold(t.v))));
    return hits.length === 1 ? hits[0] : null;
  };
  // A link often is its own row, and then the row tells nothing more.
  if (said.length >= 2 && said !== fold(s.label)) {
    const one =
      by((v) => v === said) ||
      by((v) => v.includes(said) || (v.length >= 3 && said.includes(v))) ||
      by((v) => alike(v, said) >= 0.72);
    return one && { ...one, sure: true };
  }
  return note.length >= 3 ? by((v) => v.length >= 3 && note.includes(v)) : null;
}
// Two syllables of a short name are misread now and then: 알림 소리 as 일렁 소리.
// Then the one line that sounds by far the most like it is the named row, but
// only if the point stands in a line that is clearly another one.
const resembles = (v, said) =>
  /\d/.test(said)
    ? sounds(v, said)
    : likeness(v.replace(/\d/g, "").normalize("NFD"), said.normalize("NFD"));
function closest(all, said, y, level) {
  if (said.length < 3) return [];
  const [a, b] = all
    .map((q) => ({ ...q, like: resembles(q.v, said) }))
    .sort((m, n) => n.like - m.like);
  if (!a || a.like < 0.66 || (b && b.like > a.like - 0.12)) return [];
  const here = all.filter(({ o }) => level(o, y));
  return here.length && here.every(({ v }) => resembles(v, said) < 0.55)
    ? [a.o]
    : [];
}
const level = (o, at) => Math.abs(o.y - at) <= Math.max(6, 0.6 * o.h);
// The one line that is the row the model named.
function theRow(p, said, y) {
  const all = p.items.map((o) => ({ o, v: fold(o.v) }));
  const pick = (test) => all.filter(({ v }) => test(v)).map(({ o }) => o);
  let rows = pick((v) => v === said);
  if (!rows.length) rows = pick((v) => v.includes(said));
  if (!rows.length) rows = pick((v) => alike(v, said) >= 0.72);
  if (!rows.length) rows = closest(all, said, y, level);
  return rows.length === 1 ? rows[0] : null;
}
// Halfway down a row: its title and a second line right under it.
function middle(p, row) {
  const left = (o) => o.x - o.w / 2;
  const lines = p.items.filter(
    (o) =>
      Math.abs(left(o) - left(row)) <= 6 &&
      Math.abs(o.y - row.y) <= 1.9 * Math.max(o.h, row.h),
  );
  return lines.reduce((n, o) => n + o.y, 0) / lines.length;
}
// The point is beside the rows of a list and clearly nearer to another one.
// A second line right under a title belongs to the same row.
function strays(p, row, x, y) {
  const left = (o) => o.x - o.w / 2,
    away = Math.abs(row.y - y);
  if (level(row, y) || Math.abs(x - row.x) <= row.w / 2 + 6) return null;
  const [other] = p.items
    .filter(
      (o) =>
        o !== row &&
        !inside(o, x, y, 1) &&
        Math.abs(left(o) - left(row)) <= 6 &&
        Math.abs(o.y - row.y) > 1.9 * Math.max(o.h, row.h),
    )
    .sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y));
  if (!other || (!level(other, y) && Math.abs(other.y - y) >= 0.6 * away))
    return null;
  return {
    off: `x ${x}, y ${y} is in the row of "${other.v.slice(0, 40)}". The row "${row.v.slice(0, 40)}" was read at y ${Math.round(row.y)}.`,
    // Where the control of the named row is, if the model stays with that row.
    level: { x: Math.round(x), y: Math.round(middle(p, row)) },
  };
}
// The same control in the same row was already pressed right here and nothing
// happened, so the height was wrong. The words of the row were read, and the
// control stands level with them. Before a miss the point is never moved for this.
function afterMiss(p, s, row) {
  const { x, y } = s;
  if (!p.sent?.length || Math.abs(x - row.x) <= row.w / 2 + 6) return null;
  const missed = history(p).some(
    (a) =>
      a.outcome === "none" &&
      a.action?.includes("click") &&
      fold(a.row) === fold(s.row) &&
      (a.label || "") === s.label &&
      Math.abs(a.x - x) <= 25 &&
      Math.abs(a.y - y) <= 12,
  );
  if (!missed) return null;
  const to = middle(p, row);
  return Math.abs(to - y) > 6 && Math.abs(to - y) <= NEAR_Y
    ? { x, y: to }
    : null;
}
// The model named a row, and its point is in another one. What stands in the
// named row, right above or below the point, is the control if it reads about
// the same. If it only resembles it, the model has to look again.
function namedRow(p, s, name) {
  const said = fold(s.row),
    { x, y } = s;
  if (said.length < 2 || said === name) return null;
  const row = theRow(p, said, y);
  if (!row || level(row, y)) return null;
  const cells = p.items.filter(
    (o) => o !== row && level(o, row.y) && Math.abs(o.x - x) <= Math.max(25, o.w / 2),
  );
  if (cells.length !== 1) {
    // The control in the named row could not be read, as happens with small
    // switches. The row is certain, and the point stands in the row of
    // something else, so the model looks again.
    return strays(p, row, x, y);
  }
  const [cell] = cells,
    like = sounds(fold(cell.v), name);
  if (like >= 0.72) return cell;
  if (like < 0.5) return null;
  const beside = p.items.find((o) => level(o, y) && Math.abs(o.x - o.w / 2 - row.x + row.w / 2) <= 6);
  return {
    off: `x ${x}, y ${y} is ${beside ? `in the row of "${beside.v.slice(0, 40)}"` : "in another row"}. The row "${row.v.slice(0, 40)}" was read at y ${Math.round(row.y)}, with "${cell.v.slice(0, 20)}" at x ${Math.round(cell.x)}.`,
  };
}
// The point is on nothing, and a line or two beside it stands something that was
// read badly but sounds more like the named words than all else on the page.
function blurred(p, name, x, y) {
  if (name.length < 4) return null;
  // With other words right under the point, only a long name is sure enough,
  // and only if those words have nothing to do with it.
  const long = name.length >= 10,
    hit = under(p, x, y);
  const far = (o) =>
    likeness(fold(o.v).normalize("NFD"), name.normalize("NFD")) <= 0.35;
  if (hit.length && !(long && hit.every(far))) return null;
  const [a, b] = p.items
    .map((o) => {
      const v = fold(o.v),
        like = likeness(v.normalize("NFD"), name.normalize("NFD"));
      // Read well, a different number is a different thing. Read badly, the
      // number is as doubtful as the rest.
      return { o, like: like >= 0.8 && numbers(v) !== numbers(name) ? 0 : like };
    })
    .sort((m, n) => n.like - m.like);
  if (!a || a.like < (long ? 0.52 : 0.58) || (b && b.like > a.like - 0.15)) return null;
  const e = box(a.o);
  return Math.max(e.l - x, x - e.r, 0) <= 30 &&
    // A short name a row further is a neighbour with a similar name.
    Math.max(e.t - y, y - e.b, 0) <= (long ? NEAR_Y : 1.2 * a.o.h)
    ? a.o
    : null;
}
// The words right under a point, not the whole line around them.
function under(p, x, y) {
  const out = [];
  for (const o of p.items || []) {
    if (!inside(o, x, y, 1)) continue;
    const w = (o.words || []).find((q) => x >= q.l - 2 && x <= q.l + q.w + 2);
    if (w || !o.words?.length) out.push({ v: w ? w.v : o.v, line: o.v });
  }
  return out;
}
// The point already stands level with the row the model named, but the words it
// names are not in that row. The same words in another row are another control.
function rowWithout(p, s, name) {
  const said = fold(s.row),
    { x, y } = s;
  if (said.length < 2 || said === name || name.includes(said)) return null;
  const row = theRow(p, said, y);
  if (!row || !level(row, y) || inside(row, x, y, 1)) return null;
  if (places(p, name).some((o) => level(o, row.y))) return null;
  const cells = p.items.filter((o) => o !== row && inside(o, x, y, 3));
  if (cells.length !== 1 || fold(cells[0].v).length < 2 || near(cells[0].v, name) >= 0.5)
    return { stay: true };
  const v = cells[0].v.slice(0, 40);
  const pressed = history(p).findLast(
    (a) => a.outcome === "changed" && a.action?.includes("click") && Math.abs(a.x - x) <= 25 && Math.abs(a.y - y) <= 12,
  );
  return {
    off:
      `In the row "${row.v.slice(0, 40)}" the words at x ${Math.round(x)} are "${v}", not "${s.label.slice(0, 40)}".` +
      (pressed
        ? ` You pressed it in step ${pressed.index + 1} and it changed. That part is done.`
        : ""),
  };
}
function aim(p, s, action) {
  // A text box is chosen by its place. Its words are often a hint beside it.
  if (action === "fill" || !p.items?.length || !s?.label) return null;
  const { x, y } = s;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const spoken = s.label.normalize("NFKC");
  const name = fold(spoken.replace(kinds, " ")) || fold(spoken);
  if (!name) {
    // A sign such as + or × has no words. Its row still has to be the named one.
    const said = fold(s.row),
      row = said.length >= 2 && theRow(p, said, y);
    if (!row) return null;
    const level = afterMiss(p, s, row);
    return level
      ? { x: Math.round(x), y: Math.round(level.y) }
      : strays(p, row, x, y);
  }
  const put = (o) => ({
    x: Math.max(0, Math.min(1000, Math.round(o.x))),
    y: Math.max(0, Math.min(1000, Math.round(o.y))),
  });
  const found = places(p, name);
  // Exactly the named words stand at the point, so it is right. Only a row that
  // was named as well and stands elsewhere says otherwise.
  const exact = found.find((o) => o.grade === 3 && inside(o, x, y, 2));
  const meant = whichRow(p, s, found);
  if (exact && (!meant || inside(meant, x, y))) {
    const said = fold(s.row),
      row = said.length >= 2 && said !== name && theRow(p, said, y);
    // A button of its own, such as "go back", stands on the page only once. Then
    // the row adds nothing. Short words such as "on" need their row.
    const single = name.length >= 4 && found.filter((o) => o.grade > 1).length === 1;
    if (!row || single || level(row, y) || inside(row, x, y, 2)) return settle(exact, x, y);
  }
  const rows = inRow(p, name);
  if (rows.length === 1) {
    const [, , rx, ry] = rows[0];
    if (Math.abs(rx - x) <= 25 && Math.abs(ry - y) <= 12) return null;
    // Right column, wrong row: the words say which row was meant.
    if (Math.abs(rx - x) <= NEAR_X && Math.abs(ry - y) <= FAR_Y)
      return { x: rx, y: ry };
  }
  if (meant) {
    if (inside(meant, x, y)) return null;
    const { dx, dy } = { dx: Math.abs(meant.x - x), dy: Math.abs(meant.y - y) };
    if (meant.sure || (dx <= NEAR_X && dy <= FAR_Y)) return put(meant);
  }
  const without = meant ? null : rowWithout(p, s, name);
  if (without) return without.stay ? null : without;
  const cell = meant ? null : namedRow(p, s, name);
  if (cell) return cell.off ? cell : put(cell);
  // Similar words at the point are not the named ones if those were read too.
  const read = found.some((o) => o.grade > 1);
  const hit = found.find((o) => inside(o, x, y) && !(o.doubt && read));
  if (hit) return settle(hit, x, y);
  // The whole name is on no control, but its row and its control may be.
  const line = found.some((o) => o.grade > 1) ? null : inLine(p, name, x);
  if (line) return inside(line, x, y) ? null : put(line);
  // Only a part of the name was read, and far away: the name of the site in the
  // title of an article. The whole name, badly read, may stand at the point.
  const apart = found.every((o) => o.grade === 1 && !o.doubt && fold(o.v).length < name.length && !inside(o, x, y, 12));
  const whole = found.length && apart ? blurred(p, name, x, y) : null;
  if (whole) return put(whole);
  if (!found.length) {
    const said = fold(s.row),
      row = said.length >= 2 && said !== name && theRow(p, said, y),
      near = (row && afterMiss(p, s, row)) || blurred(p, name, x, y);
    return near ? put(near) : null;
  }
  const score = (o) => Math.hypot((o.x - x) / 1.6, o.y - y);
  const gap = (o) => {
    const e = box(o);
    return {
      dx: Math.max(e.l - x, x - e.r, 0),
      dy: Math.max(e.t - y, y - e.b, 0),
    };
  };
  const other = under(p, x, y).filter(
    ({ v, line }) =>
      (read && found.some((o) => o.doubt && o.v === line)) ||
      (!name.includes(fold(v)) && !fold(v).includes(name)),
  );
  const close = found
    // Words that only resemble the named ones are the same thing misread when
    // they are at the point. A row further they are the neighbour.
    .filter((o) => gap(o).dx <= NEAR_X && gap(o).dy <= (o.doubt ? o.h * 0.6 : NEAR_Y))
    .sort((a, b) => b.grade - a.grade || score(a) - score(b));
  // In a named row that could not be read, almost the named words stand at the
  // point. The same words read better in the next row are that row's control.
  const alone = s.row && fold(s.row) !== name && other.some(({ v }) => near(v, name) >= 0.7);
  // The row was named but not read, and the same words stand in another line.
  // There they belong to another row, so nothing is moved. What stands at the
  // point says more: a switch that reads "on" already is on.
  if (close.length && !alone && s.row && fold(s.row) !== name && name.length < 4 && !close.some((o) => level(o, y)))
    return other.length === 1 && fold(other[0].v).length >= 2 && !theRow(p, fold(s.row), y)
      ? { off: `The words at x ${Math.round(x)}, y ${Math.round(y)} are "${other[0].v.slice(0, 40)}", not "${s.label.slice(0, 40)}". The same words in another line belong to another row.` }
      : null;
  if (close.length && !alone) {
    const [a, b] = close;
    // Two equal candidates about as far away: the words alone do not decide.
    if (b && b.grade === a.grade && score(b) < score(a) * 1.8)
      return other.length ? off(x, y, other[0], a) : null;
    // A point beside the words of a wide button or a card can be right. It is
    // moved when it lies on other words, or just beside the named ones.
    const { dx, dy } = gap(a);
    return other.length || (dy <= Math.max(12, a.h * 1.5) && dx <= 30)
      ? put(a)
      : null;
  }
  const only = found.filter((o) => o.grade === 3);
  // The words at the point may be the named ones with a letter misread.
  if (other.some(({ v }) => near(v, name) >= 0.7)) return null;
  return other.length && only.length === 1 ? off(x, y, other[0], only[0]) : null;
}
// On the words already. Only leave the very edge of small text.
function settle(o, x, y) {
  const e = box(o);
  return Math.min(y - e.t, e.b - y) < o.h * 0.2 ? { x, y: Math.round(o.y) } : null;
}
const off = (x, y, on, named) => ({
  off: `x ${x}, y ${y} is on "${on.v.slice(0, 40)}". "${named.v.slice(0, 40)}" was read at x ${Math.round(named.x)}, y ${Math.round(named.y)}.`,
});
module.exports = { aim, places, fold };
