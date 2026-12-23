"use strict";
// Where the parts lie that are not in this repository: engines, models and the
// small readers built on this computer. local.json is yours and is never
// published. Without it everything is looked for inside this folder.
const fs = require("node:fs"),
  path = require("node:path");
const home = path.resolve(__dirname, "..");
function read(file) {
  if (!fs.existsSync(file)) return {};
  const o = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/u, ""));
  if (o === null || typeof o !== "object" || Array.isArray(o)) throw Error("local");
  return o;
}
function folder(name, usual, own = read(path.join(home, "local.json"))) {
  const at = own[name];
  if (at === undefined || at === "") return path.join(home, ...usual);
  if (typeof at !== "string" || !path.isAbsolute(at)) throw Error("local");
  return path.normalize(at);
}
// The check value of a reader that Build-Readers.ps1 made here. "" fits no file.
function built(name, file = path.join(__dirname, "readers.json")) {
  const hash = read(file)[name];
  return typeof hash === "string" && /^[0-9a-f]{64}$/u.test(hash) ? hash : "";
}
module.exports = { read, folder, built };
