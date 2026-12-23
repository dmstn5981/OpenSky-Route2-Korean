"use strict";
const fs = require("node:fs"),
  path = require("node:path");
const { MODEL, need } = require("./decision.cjs");
const root = path.resolve(__dirname, "..");
const url = "http://127.0.0.1:18087/v1";
const location = (live) => path.join(root, live ? "profile" : "check-profile");
function build(live) {
  return {
    provider: "custom",
    models: { custom: MODEL },
    customBaseUrl: url,
    voice: live,
    autoListen: live,
    localVoice: true,
    language: "ko",
    shareControls: false,
    reviewMode: "matters",
    asksLess: true,
    onboarded: true,
    automaticUpdates: false,
  };
}
function validate(p, live) {
  need(
    p?.provider === "custom" &&
      p.models?.custom === MODEL &&
      p.customBaseUrl === url &&
      p.onboarded === true &&
      !Object.keys(p).some(
        (k) => /secret|token|password|api.?key/i.test(k) && p[k],
      ) &&
      // "never" is the person's own choice in the app's settings: then payments,
      // sending and deleting are not asked about. A first start writes "matters",
      // and a test never runs without asking.
      (["matters", "all"].includes(p.reviewMode) ||
        (live === true && p.reviewMode === "never")) &&
      p.automaticUpdates === false,
    "profile",
  );
  need(live || (!p.voice && !p.autoListen), "test_audio");
  return p;
}
function init(dir, live) {
  need(typeof live === "boolean" && dir === location(live), "path");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir);
  need(
    fs.realpathSync(dir) === dir && !fs.lstatSync(dir).isSymbolicLink(),
    "path",
  );
  const file = path.join(dir, "preferences.json");
  if (!fs.existsSync(file))
    fs.writeFileSync(file, JSON.stringify(build(live), null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
  need(
    fs.realpathSync(file) === file &&
      fs.lstatSync(file).isFile() &&
      fs.statSync(file).nlink === 1,
    "path",
  );
  return validate(JSON.parse(fs.readFileSync(file, "utf8")), live);
}
module.exports = { location, build, validate, init };
