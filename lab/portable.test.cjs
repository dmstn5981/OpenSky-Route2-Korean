"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { build } = require("../core/profile.cjs");
const {
  plan,
  eligible,
  run,
  checkReady,
} = require("../portable.cjs");
const home = path.resolve(__dirname, "..");
const prefs = build(true);
const state = { bxdCount: 0, count: 0, adapter: 0, asr: 0, ram: 20000 };
const green = { free: 15000, temp: 37 };
const info = {
  model: "muse-glimmer-1.5",
  effort: "medium",
  dflash: true,
  vision: true,
  asr: "ok",
};
const fake = (overrides = {}) => {
  const events = [];
  const config = {
    state: () => state,
    gpu: () => green,
    start: async (opts) => {
      events.push("start");
      assert.equal(opts.effort, "medium");
      assert.equal(opts.mode, "small-gpu");
      assert.equal(opts.ocr, true);
      return {
        info: { pid: 222, voice: 333, ownsModel: false },
        close: () => events.push("close"),
      };
    },
    ready: async () => info,
    launch: async (p) => {
      assert.equal(p.exe, path.join(home, "app", "Opensky.exe"));
      events.push("launch");
      return 0;
    },
    ...overrides,
  };
  return { config, events };
};
test("the start uses an isolated profile and a clean environment", () => {
  const pc = plan(prefs);
  assert.equal(pc.exe, path.join(home, "app", "Opensky.exe"));
  assert.deepEqual(
    pc.args.filter((x) => x.startsWith("--user-data-dir=")),
    ["--user-data-dir=" + path.join(home, "profile")],
  );
  assert.equal(pc.env.OPENSKY_WHISPER_PORT, "18087");
  assert(
    !Object.keys(pc.env).some((k) =>
      /SECRET|TOKEN|OPTIONS|_KEY|CREDENTIAL|PROXY|RUN_AS_NODE/i.test(k),
    ),
  );
  assert(
    !pc.args.some((v) =>
      /remote-debug|no-sandbox|disable-web-security/i.test(v),
    ),
  );
});
test("respect manual voice stop and reject an unexpected destination, credentials or automation", () => {
  const muted = { ...prefs, autoListen: false, voice: false };
  assert.doesNotThrow(() => plan(muted));
  assert.equal(muted.voice, false);
  for (const entry of [
    { customBaseUrl: "https://example.invalid/v1" },
    { provider: "openai" },
    { reviewMode: "other" },
    { secret: "fake" },
    { automaticUpdates: true },
    { models: { custom: "other" } },
  ])
    assert.throws(() => plan({ ...prefs, ...entry }));
});
test("no second model, no takeover of occupied endpoints, no GPU load below threshold", async () => {
  for (const x of [
    { adapter: 1 },
    { asr: 1 },
    { bxdCount: 1 },
    { count: 1 },
    { ram: 12000 },
  ])
    assert.throws(() => eligible({ ...state, ...x }, green));
  for (const g of [
    { free: 13699, temp: 39 },
    { free: 15000, temp: 80 },
  ]) {
    const { config, events } = fake({ gpu: () => g });
    await assert.rejects(run(prefs, config), (e) => e.code === "headroom");
    assert.deepEqual(events, []);
  }
});
test("rejects incompatible health and stops only the owned session", async () => {
  for (const x of [
    { vision: false },
    { dflash: false },
    { effort: "high" },
    { asr: "down" },
    { model: "wrong" },
  ])
    assert.throws(() => checkReady({ ...info, ...x }));
  const { config, events } = fake({
    ready: async () => ({ ...info, vision: false }),
  });
  await assert.rejects(run(prefs, config));
  assert.deepEqual(events, ["start", "close"]);
});
test("one packaged app lifetime owns the local adapter and cleans up after exit or error", async () => {
  const ok = fake();
  await run(prefs, ok.config);
  assert.deepEqual(ok.events, ["start", "launch", "close"]);
  const f = fake({
    launch: async () => {
      throw Error("test");
    },
  });
  await assert.rejects(run(prefs, f.config));
  assert.deepEqual(f.events, ["start", "close"]);
});
