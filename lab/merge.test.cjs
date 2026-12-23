"use strict";
// What has to stay true now that the private app is built on 0.9.11. Files and
// pretended windows only: no screen, microphone or input.
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  crypto = require("node:crypto");
const app = path.join(__dirname, "../keyboard0911"),
  official = path.join(__dirname, "../upstream-0.9.11");
const source = fs.readFileSync(path.join(app, "app/main.js"), "utf8");
const between = (a, b) => { const i = source.indexOf(a), j = source.indexOf(b, i); assert(i >= 0 && j > i, a); return source.slice(i, j); };
// The helper is a program of the official release and not part of this repository.
test("the signed helper for reading buttons is where the app looks for it, unchanged", { skip: !fs.existsSync(path.join(app, "vendor")) }, () => {
  const { helperPath } = require("../keyboard0911/app/controls/windows");
  const file = path.resolve(helperPath("x64"));
  assert.equal(file, path.resolve(app, "vendor/controls/win-x64/opensky-controls.exe"));
  assert.equal(crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex"), "40d110e8c850c3c8b35890443d6692a1dede24198042728a1ca6e2352daae58a");
});
test("only the files that were merged differ from the official 0.9.11", () => {
  const mine = new Set(["app/bar.js", "app/chat-completions.js", "app/commands.js", "app/controls/cost.js", "app/controls/guard.js", "app/controls/review.js", "app/controls/small.js", "app/i18n.js", "app/input-guard.js", "app/main.js", "app/open-windows.js", "app/speech.js", "app/start-apps.js"]);
  const list = (root, dir = "") => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).filter((e) => !["node_modules", "vendor"].includes(e.name)).flatMap((e) => { const f = (dir ? dir + "/" : "") + e.name; return e.isDirectory() ? list(root, f) : [f]; });
  const same = (f) => fs.existsSync(path.join(official, f)) && fs.readFileSync(path.join(official, f)).equals(fs.readFileSync(path.join(app, f)));
  assert.deepEqual(list(app).filter((f) => !f.startsWith("assets/") && !same(f)).sort(), [...mine].sort());
  assert.equal(require("../keyboard0911/package.json").version, "0.9.11");
});
test("no part of a merge was left behind, and every merged file can be read", () => {
  for (const f of fs.readdirSync(path.join(app, "app"), { recursive: true }).filter((f) => f.endsWith(".js"))) {
    const text = fs.readFileSync(path.join(app, "app", f), "utf8");
    assert.doesNotMatch(text, /^(?:<{7}|={7}|>{7}|\|{7})/m, f);
    new vm.Script("(function(){" + text.replace(/^#!.*/, "") + "\n})", { filename: f });
  }
});
function hands({ typing = () => false, front = () => 5 } = {}) {
  let now = 0; const said = [];
  const box = vm.createContext({ Math, performance: { now: () => now }, delay: async (ms) => { now += ms; }, ownPointer: true, visibility: { restore() {} }, voiceHandoff: undefined, origin: () => 5, letGo() {}, status: (t) => said.push(t), tr: (t) => t, guard: {}, startApps: {}, bar: { isDestroyed: () => false, isFocused: () => false }, driver: { typing: () => typing(now), pressing: () => false, strokes: () => 0, clicks: () => 0, active: () => front(now), focus() {} } });
  vm.runInContext(between("const quietFor = 1500;", "// What the model hears about an input"), box);
  return { said, at: () => now, go: () => vm.runInContext("handsFree({ throwIfAborted() {} })", box) };
}
test("hands on the keyboard hold the next input back, and it goes on by itself", async () => {
  const free = hands(); assert.equal(await free.go(), false); assert.deepEqual(free.said, []);
  const busy = hands({ typing: (t) => t < 900 }); assert.equal(await busy.go(), true);
  assert.deepEqual(busy.said, ["Waiting while you work. I will go on by myself."]); assert(busy.at() >= 2300 && busy.at() < 2700, String(busy.at()));
});
test("a key that stays down is named, and the work goes on as soon as it is up", async () => {
  const stuck = hands({ typing: (t) => t < 9000 }); assert.equal(await stuck.go(), true);
  assert(stuck.said.length <= 3); assert.match(stuck.said[1], /key is still held down/); assert(stuck.at() < 10900);
  const korean = fs.readFileSync(path.join(app, "app/i18n.js"), "utf8"); assert(korean.includes('"' + stuck.said[1] + '"'));
});
test("the bar with Stop comes back while the model thinks, and leaves before the next step", () => {
  assert.match(source, /if \(background !== true\) offerStop\(token\);/);
  assert.match(source, /const hiding = hideThinkingBar\(\);\s+if \(hiding\) await hiding;\s+if \(token !== epoch \|\| reviewing\(\)\) throw Error\("Cancelled"\);\s+const progress = \{ index: 0, result: "" \};\s+try \{\s+return await execute\(/);
  assert.match(between("function finish(message", "// Only monitor physical input"), /clearThinkingBar\(\);/);
});
