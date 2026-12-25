// Changed here: a drawing that lies over the screen, written down in short lines. Both the connector and the app read them with
// these same rules. A line holds a colour, numbers and at most a few words that are shown as they are, nothing else.
const COLOUR = "#[0-9a-f]{3}(?:[0-9a-f]{3})?",
  SPOT = "-?\\d{1,4}(?:\\.\\d+)?,-?\\d{1,4}(?:\\.\\d+)?",
  SIZE = "\\d{1,4}(?:\\.\\d+)?";
const forms = {
  line: new RegExp(`^(line|curve)\\s+(${COLOUR})\\s+(${SIZE})\\s+(${SPOT}(?:\\s+${SPOT}){1,79})$`, "i"),
  area: new RegExp(`^(area|blob)\\s+(${COLOUR})\\s+(${SPOT}(?:\\s+${SPOT}){2,79})$`, "i"),
  oval: new RegExp(`^(oval)\\s+(${COLOUR})\\s+(${SPOT})\\s+(${SIZE})(?:\\s+(${SIZE}))?$`, "i"),
  ring: new RegExp(`^(ring)\\s+(${COLOUR})\\s+(${SIZE})\\s+(${SPOT})\\s+(${SIZE})(?:\\s+(${SIZE}))?$`, "i"),
  // For pointing: an arrow from its tail to its tip, and what goes around the box of a thing, given by two corners.
  arrow: new RegExp(`^(arrow)\\s+(${COLOUR})\\s+(${SIZE})\\s+(${SPOT}\\s+${SPOT}(?:\\s+${SPOT})?)$`, "i"),
  around: new RegExp(`^(round|frame)\\s+(${COLOUR})\\s+(${SIZE})\\s+(${SPOT}\\s+${SPOT})$`, "i"),
  text: new RegExp(`^(text)\\s+(${COLOUR})\\s+(${SIZE})\\s+(${SPOT})\\s+([^\\p{Cc}\\p{Cf}]{1,60})$`, "iu"),
};
const spots = (s) => s.trim().split(/\s+/).map((p) => p.split(",").map(Number));
const within = (list) => list.every(([x, y]) => x >= -200 && x <= 1200 && y >= -200 && y <= 1200);
function one(line) {
  const s = String(line).trim().replace(/\s*,\s*/g, ",");
  let m;
  if ((m = forms.line.exec(s))) {
    const at = spots(m[4]);
    return within(at) ? { kind: m[1].toLowerCase(), colour: m[2], wide: Math.min(60, +m[3]), at } : null;
  }
  if ((m = forms.area.exec(s))) {
    const at = spots(m[3]);
    return within(at) ? { kind: m[1].toLowerCase(), colour: m[2], at } : null;
  }
  if ((m = forms.oval.exec(s))) return { kind: "oval", colour: m[2], at: spots(m[3]), rx: +m[4], ry: +(m[5] ?? m[4]) };
  if ((m = forms.ring.exec(s))) return { kind: "ring", colour: m[2], wide: Math.min(60, +m[3]), at: spots(m[4]), rx: +m[5], ry: +(m[6] ?? m[5]) };
  if ((m = forms.arrow.exec(s) || forms.around.exec(s))) {
    const at = spots(m[4]);
    return within(at) && at[0].some((v, i) => Math.abs(v - at.at(-1)[i]) >= 1) ? { kind: m[1].toLowerCase(), colour: m[2], wide: Math.min(20, +m[3]), at } : null;
  }
  if ((m = forms.text.exec(s))) return { kind: "text", colour: m[2], size: Math.min(300, +m[3]), at: spots(m[4]), words: m[5].trim() };
  return null;
}
// The same shape on the other side of the middle.
const mirror = (line) => line.replace(/(-?\d{1,4}(?:\.\d+)?)(\s*,\s*-?\d)/g, (_, x, rest) => +(1000 - x).toFixed(1) + rest);
// "draw clear", or "draw desk" / "draw screen" and the lines of the drawing.
// desk: a square in the middle, on the desktop behind all windows. screen: the picture of the screen itself, over everything.
function parse(value) {
  const text = String(value);
  if (text === "draw clear") return { clear: true, parts: [] };
  const m = /^draw (desk|screen)\n([\s\S]{3,4800})$/.exec(text);
  if (!m) return null;
  const parts = m[2].split("\n").map(one);
  return parts.length <= 60 && parts.every(Boolean) ? { on: m[1], parts } : null;
}
const is = (value) => typeof value === "string" && /^draw (?:clear$|desk\n|screen\n)/.test(value);
// Marks that only point at something. They are of no use once the screen has moved on.
const points = (d) => d?.on === "screen" && d.parts.some((p) => ["arrow", "round", "frame", "ring"].includes(p.kind)) && d.parts.every((p) => !["area", "blob", "oval"].includes(p.kind));
module.exports = { points, parse, one, is, mirror };
