// Tests marked "skip" need pictures or a build of the developer that are not published.
"use strict";
// What has to stay true now that the private app is built on 0.9.14. Files and
// pretended windows only: no screen, microphone or input.
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  crypto = require("node:crypto");
const app = path.join(__dirname, "../keyboard0914"),
  official = path.join(__dirname, "../upstream-0.9.14");
const source = fs.readFileSync(path.join(app, "app/main.js"), "utf8");
const between = (a, b) => { const i = source.indexOf(a), j = source.indexOf(b, i); assert(i >= 0 && j > i, a); return source.slice(i, j); };
// Since 2026-12-25 it is built here from the source beside it (app/controls/windows-helper.cs), because the signed one can't load itself ahead of a request.
// The signed one is kept in backups/pre-ahead-20261225 (634b1872be49...).
test.skip("the helper for reading buttons is where the app looks for it, and is the one that was built here", () => {
  const { helperPath } = require("../keyboard0914/app/controls/windows");
  const file = path.resolve(helperPath("x64"));
  assert.equal(file, path.resolve(app, "vendor/controls/win-x64/opensky-controls.exe"));
  assert.equal(crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex"), "ebf97c34f5267d3bd3a2bda32f79819455d89ce4acccdace9e0e14443baaa014");
});
test("only the files that were merged differ from the official 0.9.14", () => {
  const mine = new Set(["app/blender_scene.py", "app/camera.js", "app/canvas-view.js", "app/canvas.html", "app/canvas.js", "app/controls/platform.js", "app/controls/question.js", "app/native.js", "app/scene.js", "app/stroke.js", "app/strokes.js", "app/bar.js", "app/chat-completions.js", "app/commands.js", "app/complete.js", "app/controls/cost.js", "app/controls/guard.js", "app/controls/outcome.js", "app/controls/review.js", "app/controls/small.js", "app/controls/windows-helper.cs", "app/controls/windows.js", "app/i18n.js", "app/input-guard.js", "app/main.js", "app/open-windows.js", "app/places.js", "app/pointer.js", "app/screen-sample.js", "app/speech.js", "app/start-apps.js", "app/vercel.js", "app/zoom.js", "vendor/controls/win-x64/opensky-controls.exe"]);
  const list = (root, dir = "") => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => { const f = (dir ? dir + "/" : "") + e.name; return e.isDirectory() ? list(root, f) : [f]; });
  const same = (f) => fs.existsSync(path.join(official, f)) && fs.readFileSync(path.join(official, f)).equals(fs.readFileSync(path.join(app, f)));
  assert.deepEqual(list(app).filter((f) => !f.startsWith("assets/") && !same(f)).sort(), [...mine].sort());
  assert.equal(require("../keyboard0914/package.json").version, "0.9.14");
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
test("the bar with Stop stays during a whole request, and only makes room for what lies under it", async () => {
  // It is left out of the pictures. Focus and a click on it are still checked before every step.
  assert.match(source, /if \(steady\(\) && !visibility\?\.parked\) beforeNextStep = putAway\(token, barFocusVersion, null, true\);\s+else \{\s+offerStop\(token\);\s+bare\(\);/);
  assert.match(source, /check\(\);\s+if \(stays\) return;\s+prepare\(\);/);
  const vm = require("node:vm"), code = between("const steady = ", "// The task bar is no part");
  const at = (x, y, w, h) => ({ x, y, width: w, height: h }), parked = [];
  const make = (o = {}) => { let waited = 0; const box = vm.createContext({ veiled: 5, windowOnly: {}, readsHere: () => true, shared: () => 0, monitorPixels: () => at(0, 0, 2560, 1440), screen: { screenToDipPoint: (p) => ({ x: p.x / 1.25, y: p.y / 1.25 }) },
    gridPoint: (b, s) => ({ x: (s.x * b.width) / 1000, y: (s.y * b.height) / 1000 }), delay: async (n) => { waited += n; },
    visibility: { parked: false, park: (p) => { const b = at(900, 10, 300, 50), under = p.x >= b.x && p.y >= b.y && p.x < b.x + b.width && p.y < b.y + b.height; if (under) parked.push(p); return under; } }, ...o });
    vm.runInContext(code, box); return async (steps) => { waited = 0; box.steps = steps; await vm.runInContext("makeRoom(steps)", box); return waited; }; };
  const go = make();
  assert.equal(await go([{ action: "click", x: 500, y: 20 }]), 55); assert.equal(parked.length, 1);
  assert.equal(await go([{ action: "click", x: 500, y: 500 }, { action: "type", text: "a" }]), 0);
  assert.equal(await go([{ action: "scroll", dy: 600 }]), 0);
  assert.equal(await make({ veiled: 0 })([{ action: "click", x: 500, y: 20 }]), 0);
  assert.equal(parked.length, 1);
  assert.match(source, /const hiding = hideThinkingBar\(\);\s+if \(hiding\) await hiding;\s+await makeRoom\(steps\);\s+if \(token !== epoch \|\| reviewing\(\)\) throw Error\("Cancelled"\);\s+const progress = \{ index: 0, result: "" \};\s+try \{\s+return await execute\(/);
  assert.match(between("function finish(message", "// Only monitor physical input"), /clearThinkingBar\(\);/);
});
