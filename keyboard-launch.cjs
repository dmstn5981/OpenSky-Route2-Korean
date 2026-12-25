"use strict";
// OpenSky 0.9.14 with our changes (keyboard0914) on a plain Electron (runtime099).
// Both folders are checked before each start. After changing one of them, or with
// another Electron, run: node lab/rehash.cjs
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {need} = require("./core/decision.cjs");
const {location} = require("./core/profile.cjs");
const version = "0.9.14";
const parts = {
  app: ["keyboard0914", "ab52bbd2101c1351a901ab7558d76124e8cb63b0f180919583e4eddc5524104e"],
  electron: ["runtime099", "9423924e00914693a74b62e5f4847b7dcec52f09d80f184fbfc48a3b1137dc4d"],
};
function tree(base) {
  const root = path.join(__dirname, base);
  need(fs.realpathSync(root) === root, "binary");
  const digest = crypto.createHash("sha256");
  function add(dir) {
    for (const name of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, name);
      const entry = fs.lstatSync(file);
      need(!entry.isSymbolicLink(), "binary");
      if (entry.isDirectory()) { add(file); continue; }
      need(entry.isFile() && entry.nlink === 1, "binary");
      const bytes = crypto.createHash("sha256");
      const fd = fs.openSync(file, "r");
      const block = Buffer.allocUnsafe(1024 * 1024);
      try {
        for (let n; (n = fs.readSync(fd, block)) > 0;)
          bytes.update(block.subarray(0, n));
      } finally { fs.closeSync(fd); }
      digest.update(path.relative(root, file) + "\0" + bytes.digest("hex") + "\n");
    }
  }
  add(root);
  return digest.digest("hex");
}
function verify() {
  for (const [folder, hash] of Object.values(parts)) need(tree(folder) === hash, "binary");
  return true;
}
function plan(p) {
  need([true, false].some(live => p.args[0] === "--user-data-dir=" + location(live)), "profile");
  const cwd = path.join(__dirname, parts.app[0]);
  return {...p, exe: path.join(__dirname, "runtime099", "electron.exe"), args: [cwd, ...p.args], cwd};
}
module.exports = {verify, plan, tree, parts, version};
