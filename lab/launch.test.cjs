"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const { build, validate, init } = require("../core/profile.cjs");
const { matching, bxd, bxdArgs, env } = require("../core/runtime.cjs");
const {
  readKey,
  listensOnOpen,
  reviewLevel,
} = require("../upstream-0.9.14/app/providers.js");
test("approved profile enables only custom loopback, offline Korean and standard review", () => {
  const p = build(true);
  assert.equal(p.provider, "custom");
  assert.equal(p.language, "ko");
  assert.equal(reviewLevel(p), "matters");
  assert(listensOnOpen(p, { voiceHere: false, direct: false }));
  assert.equal(readKey("custom", p, null, {}), "");
  assert.equal(p.automaticUpdates, false);
  assert.equal(p.models.custom, "muse-glimmer-1.5");
  assert.equal(p.customBaseUrl, "http://127.0.0.1:18087/v1");
  assert.equal(validate(p, true), p);
  assert.equal(build(false).autoListen, false);
  assert.equal(build(false).voice, false);
});
test("keep a manual stop or a stricter review, reject redirection and inherited credentials", () => {
  for (const bad of [
    { provider: "api" },
    { customBaseUrl: "http://example.invalid" },
    { customSecret: "dummy" },
    { reviewMode: "other" },
    { models: { custom: "another" } },
    { automaticUpdates: true },
  ]) {
    assert.throws(() => validate({ ...build(true), ...bad }, true));
  }
  // Allowed by the person on 2026-12-23, only for the real profile.
  const never = { ...build(true), reviewMode: "never" };
  assert.equal(validate(never, true), never);
  assert.equal(never.reviewMode, "never");
  assert.throws(() => validate({ ...build(false), reviewMode: "never" }, false));
  assert.equal(build(true).reviewMode, "matters");
  const stricter = { ...build(true), reviewMode: "all", autoListen: false };
  assert.equal(validate(stricter, true), stricter);
  assert.equal(stricter.autoListen, false);
  assert.throws(() => validate(build(true), false));
});
test("refuse previous working profiles, only create the designated profile if missing", () => {
  const path = require("node:path");
  for (const n of [
    "official",
    "stock097",
    "..",
    "node_modules",
    path.resolve("..", "opensky"),
  ])
    assert.throws(() => init(n, true));
});
test("BXD is reused only under exact identity", () => {
  const cmd = [bxd, ...bxdArgs].join(" "),
    r = { count: 1, ip: "127.0.0.1", exe: bxd, cmd, pid: 31 };
  assert(matching(r));
  for (const v of [
    { cmd: cmd + " x" },
    { exe: "other" },
    { ip: "0.0.0.0" },
    { count: 2 },
    { pid: 0 },
  ])
    assert(!matching({ ...r, ...v }));
  const clean = env();
  assert(
    !Object.keys(clean).some((k) =>
      /token|key|secret|provider|http_proxy|devtools|options|run_as_node/i.test(
        k,
      ),
    ),
  );
});
