"use strict";
// What the assistant knows by heart: what it is itself, and a small dictionary of Windows, files, consoles and code.
// The entries that belong to a request are found by its words, on this PC and at once, and stand in front of the picture.
// So they are read once for a whole request.
const fs = require("node:fs"),
  path = require("node:path");
const MOST = 3;
const bare = (s) => String(s || "").normalize("NFC").toLowerCase().replace(/\s+/gu, "");
function read(file = path.join(__dirname, "..", "knowledge", "basics.txt")) {
  let text = "";
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {}
  return text
    .replace(/^\uFEFF/u, "")
    .split(/\r?\n/u)
    .filter((l) => l.trim() && !l.startsWith("#") && l.includes(" :: "))
    .slice(0, 400)
    .map((l) => {
      const at = l.indexOf(" :: ");
      return { words: l.slice(0, at).split(",").map((w) => w.trim()).filter(Boolean), text: l.slice(at + 4).trim().slice(0, 700) };
    });
}
let entries = null;
const plain = (w) => w.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
// "db" does not stand in "feedback" and "로그" not in "프로그램", so a short word counts only where a word begins, and one of
// a single syllable only as a word of its own. Two words may have a little between them: "글씨가 너무 작아".
// Verbs change their last syllable: 꺼지 is said as 꺼져, 꺼진, 꺼질 and 꺼졌 too.
const BENT = { 지: "지져진질짐졌", 꾸: "꾸꿔꾼꿀꿈꿨", 기: "기겨긴길김겼", 리: "리려린릴림렸" };
const bend = (x) => {
  const last = [...x].at(-1), more = BENT[last];
  return more ? plain([...x].slice(0, -1).join("")) + "[" + more + "]" : plain(x);
};
const shapes = new Map();
function shape(w) {
  if (!shapes.has(w)) {
    const parts = w.split(/\s+/u).map((x) => {
      const one = bend(x);
      if (/^[a-z0-9.+#/-]+$/iu.test(x)) return "(?<![a-z0-9])" + one + "(?![a-z0-9])";
      if ([...x].length > 2) return [...x].map((c, i, all) => (i === all.length - 1 ? bend(c) : plain(c))).join("\\s*");
      return "(?<![가-힣])" + one + ([...x].length === 1 && w === x ? "(?=$|[^가-힣]|[을를이가은는도에의만](?![가-힣]))" : "");
    });
    shapes.set(w, new RegExp(parts.join(".{0,8}?"), "iu"));
  }
  return shapes.get(w);
}
const holds = (goal, w) => shape(w).test(goal);
function find(goal, list = (entries ??= read())) {
  if (!goal) return [];
  const said = String(goal).normalize("NFC");
  return list
    .map((e, i) => {
      const hits = e.words.filter((w) => holds(said, w));
      return { e, i, score: hits.reduce((n, w) => n + bare(w).length, 0) };
    })
    .filter((o) => o.score)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, MOST)
    .map((o) => o.e.text);
}
const VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "keyboard0914", "package.json"), "utf8")).version || "";
  } catch {
    return "";
  }
})();
// True things only. What it cannot know, it says.
const ABOUT = `aboutYou: you are OpenSky${VERSION ? " " + VERSION : ""}, an open-source assistant for Windows, changed for this PC. You think with Muse Glimmer 1.5 30B, an open model with eyes, published by meta-models, squeezed to about 3 bits and run by the engine Basalt on this PC's own graphics card, without the internet. Speech is turned into text on this PC by Whisper. You are not Claude, ChatGPT or Gemini, and neither Anthropic, OpenAI nor Google made you. Whether a newer model is out you do not know by yourself.`;
module.exports = { find, read, ABOUT, MOST };
