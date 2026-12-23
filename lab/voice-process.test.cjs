"use strict";
// The speech process changes to the small model by itself. Children and their
// readiness are made here: no model, no graphics card, no microphone.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { voiceProcess } = require("../core/runtime.cjs");
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
function rig({ bad = [], slow = 5, dying = 0 } = {}) {
  const log = [], children = [];
  const voice = voiceProcess({
    mode: "turbo-gpu",
    launch(mode) {
      const c = { pid: children.length + 1, mode, exitCode: null, signalCode: null };
      children.push(c);
      log.push(mode);
      return c;
    },
    async ready(c) {
      await wait(slow);
      if (bad.includes(c.mode) || c.exitCode !== null) throw Error("startup");
    },
    stop(c) {
      if (c && c.exitCode === null) setTimeout(() => (c.exitCode = 1), dying);
    },
    failed: () => log.push("failed"),
  });
  const living = () => children.filter((c) => c.exitCode === null).map((c) => c.mode);
  return { voice, log, living };
}
test("the large speech model stays when nothing is wrong", async () => {
  const { voice, log } = rig();
  await voice.start();
  assert.equal(voice.mode, "turbo-gpu");
  assert(voice.running);
  assert.deepEqual(log, ["turbo-gpu"]);
});
test("a large model that does not start is replaced, and the start goes on", async () => {
  const { voice, log, living } = rig({ bad: ["turbo-gpu"] });
  await voice.start();
  assert.equal(voice.mode, "small");
  assert.deepEqual(log, ["turbo-gpu", "small"]);
  await wait(5);
  assert.deepEqual(living(), ["small"]);
});
test("short memory during the start and a failed start lead to one change, not two", async () => {
  const { voice, log } = rig({ slow: 40, dying: 10 });
  const started = voice.start();
  await wait(5);
  void voice.smaller();
  await started;
  assert.equal(voice.mode, "small");
  assert.deepEqual(log, ["turbo-gpu", "small"]);
});
test("while it changes the service is not taken for dead, and it changes once", async () => {
  const { voice, log } = rig({ dying: 10 });
  await voice.start();
  const change = voice.smaller();
  assert.equal(voice.smaller(), change);
  for (let i = 0; i < 5; i++) { assert(voice.running); await wait(20); }
  await change;
  assert(voice.running);
  await voice.smaller();
  assert.deepEqual(log, ["turbo-gpu", "small"]);
});
test("closing in the middle of a change leaves nothing behind", async () => {
  for (const [dying, before] of [[0, 0], [30, 0], [30, 45]]) {
    const { voice, log, living } = rig({ dying, slow: 30 });
    await voice.start();
    const change = voice.smaller();
    await wait(before);
    voice.close();
    await change;
    await wait(80);
    assert.deepEqual(living(), []);
    assert(!voice.running && !log.includes("failed"));
  }
});
test("when neither model starts, the start fails and says so once", async () => {
  const { voice, log } = rig({ bad: ["turbo-gpu", "small"] });
  await assert.rejects(voice.start(), { code: "whisper" });
  assert(!voice.running);
  assert.deepEqual(log, ["turbo-gpu", "small", "failed"]);
});
