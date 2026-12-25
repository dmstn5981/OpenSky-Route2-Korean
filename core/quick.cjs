"use strict";
// A step is settled as soon as its effect is written. What the model writes after
// that are only notes for its own next look. The step passes every check and goes
// out at that moment, and the notes are written down while the mouse moves.
const { parse, Fault } = require("./decision.cjs");
const { unclear } = require("./observations.cjs");
// The longest the next picture waits for notes that are still being written.
const NOTES = 1500;
// The answer up to its notes, as a whole object. Words inside of a value that
// only look like a key leave no whole object behind.
function decided(text, noteToo) {
  if (!/^\s*\{/u.test(text)) return "";
  for (const m of text.matchAll(/,\s*"(left|note)"\s*:/gu)) {
    const head = text.slice(0, m.index) + "}";
    try {
      const o = JSON.parse(head);
      if (!o.effect || (noteToo && !o.note)) continue;
      return head;
    } catch {}
  }
  return "";
}
// The checked step, or null when the whole answer has to be waited for.
function atOnce(p, head, deliver) {
  try {
    p.hasty = true;
    const d = parse(head);
    if (!d.steps || d.a === "ask" || d.steps.some((s) => s.effect !== "none")) return null;
    if (d.summary.note && unclear(p, d.summary.note)) return null;
    return { d, msg: deliver(p, d) };
  } catch (e) {
    if (e instanceof Fault) return null;
    throw e;
  } finally {
    delete p.hasty;
  }
}
// What was written after the step, also when the end is missing.
function notes(text) {
  for (const end of ["", '"}', "}"])
    try {
      const { steps, summary = {} } = parse(text + end);
      return { steps, note: summary.note, left: summary.left, then: summary.then };
    } catch {}
  return {};
}
// The notes go to the step that is already under way.
function complete(p, d, text) {
  const { steps, note, left, then } = notes(text);
  if (left) d.summary.left = left;
  if (then && !d.summary.then) d.summary.then = then;
  if (note) {
    const faint = unclear(p, note);
    // The page may be gone by now, so the doubt itself is written down.
    d.summary.note = faint ? note.replace(faint.said, faint.said + "(?)") : note;
  }
  return !steps || JSON.stringify(steps) === JSON.stringify(d.steps);
}
module.exports = { decided, atOnce, complete, NOTES };
