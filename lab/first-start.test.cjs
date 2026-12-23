"use strict";
// Before the first start there is no profile. Looking must not create one, and what a start would write must be valid.
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const { readPreferences, plan } = require("../portable.cjs");
const { location, validate, build } = require("../core/profile.cjs");
test("a check works without a profile and leaves none behind", () => {
  const before = fs.existsSync(location(true));
  const prefs = readPreferences();
  assert.equal(fs.existsSync(location(true)), before);
  assert.ok(plan(prefs).args[0].endsWith("profile"));
});
test("the profile that a first start writes passes the start's own check", () => {
  assert.doesNotThrow(() => validate(build(true), true));
  assert.doesNotThrow(() => validate(build(false), false));
});
