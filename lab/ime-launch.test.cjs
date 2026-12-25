"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), path = require("node:path"), fs = require("node:fs");
const { build, location } = require("../core/profile.cjs"), { plan } = require("../portable.cjs"), launch = require("../keyboard-launch.cjs");
const root = path.resolve(__dirname, "..");
const whole = ["runtime099", "keyboard0914/node_modules", "keyboard0914/vendor"].every((f) => fs.existsSync(path.join(root, f)));
test("the app and its Electron match the checked files", { skip: !whole }, () => assert.equal(launch.verify(), true));
test("same local profile, reviews and service arguments, also on stop", () => {
  const stock = plan(build(true)), prev = structuredClone(stock);
  for (const args of [stock.args, ["--user-data-dir=" + location(false)], [stock.args[0], "--stop"]]) {
    const current = launch.plan({ ...stock, args });
    assert.equal(current.exe, path.join(root, "runtime099", "electron.exe"));
    assert.deepEqual(current.args, [path.join(root, "keyboard0914"), ...args]);
    assert.equal(current.env, stock.env);
  }
  assert.deepEqual(prev, stock);
  assert.throws(() => launch.plan({ ...stock, args: ["--user-data-dir=C:\\not-ours"] }));
});
