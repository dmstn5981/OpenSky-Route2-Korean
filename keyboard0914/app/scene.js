// Changed here: solid bodies in Blender, written down in short lines. The connector, the app and the helper inside of Blender read
// them with the same rules. A line names a body, a colour and numbers. No program text ever goes there.
const fs = require("node:fs");
const path = require("node:path");
const NAME = "[a-z][a-z0-9_.]{0,39}",
  COLOUR = "#[0-9a-f]{3}(?:[0-9a-f]{3})?",
  NUM = "-?\\d{1,3}(?:\\.\\d{1,3})?",
  THREE = `${NUM},${NUM},${NUM}`;
const lines = [
  new RegExp(`^(?:box|roof|ball|cone|pyramid|cylinder|ring) ${NAME} ${COLOUR} ${THREE} ${THREE}(?: ${NUM}(?:,${NUM},${NUM})?)?$`, "i"),
  new RegExp(`^(?:move|turn|size) ${NAME} ${THREE}$`, "i"),
  new RegExp(`^paint ${NAME} ${COLOUR}$`, "i"),
  new RegExp(`^copy ${NAME} ${NAME} ${THREE}$`, "i"),
  new RegExp(`^delete ${NAME}$`, "i"),
  /^delete all$/i,
  /^view (?:front|back|left|right|top|corner|other)$/i,
];
const one = (line) => {
  const s = String(line).trim().replace(/\s*,\s*/g, ",").replace(/\s+/g, " ");
  return lines.some((rx) => rx.test(s)) ? s.toLowerCase() : "";
};
function parse(value) {
  const m = /^scene\n([\s\S]{3,4800})$/.exec(String(value));
  if (!m) return null;
  const out = m[1].split("\n").map(one);
  return out.length <= 80 && out.every(Boolean) ? { lines: out } : null;
}
const is = (value) => typeof value === "string" && value.startsWith("scene\n");
// The place where the app and Blender hand each other these lines.
const folder = () => process.env.OPENSKY_SCENE || path.join(__dirname, "..", "..", "scene");
// What stands in the scene. "" when no Blender listens.
function state(now = Date.now) {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(folder(), "state.json"), "utf8"));
    return now() - s.at * 1000 < 5000 ? s : null;
  } catch {
    return null;
  }
}
let count = 0;
async function run(value, { wait = (ms) => new Promise((r) => setTimeout(r, ms)), most = 4000 } = {}) {
  const p = parse(value);
  if (!p) throw Error("Unsupported scene");
  if (!state()) throw Error("Blender is not listening.");
  const at = path.join(folder(), "in"),
    name = String(Date.now()) + "-" + String(++count).padStart(4, "0");
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, name + ".part"), p.lines.join("\n"));
  fs.renameSync(path.join(at, name + ".part"), path.join(at, name + ".txt"));
  for (let i = 0; i < most / 30; i++) {
    await wait(30);
    if (!fs.existsSync(path.join(at, name + ".txt"))) return;
  }
  throw Error("Blender did not answer.");
}
module.exports = { parse, one, is, state, run, folder };
