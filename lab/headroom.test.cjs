"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { waitForSpace } = require("../core/runtime.cjs");
test("temporary VRAM shortage waits without lowering the launch threshold", async () => {
  const levels = [1639, 1649, 1741];
  let waits = 0;
  await waitForSpace(
    1650,
    () => ({ free: levels.shift(), temp: 38 }),
    async () => waits++,
  );
  assert.equal(waits, 2);
  assert.equal(levels.length, 0);
});
test("persistent shortage fails closed and sampling errors are not ignored", async () => {
  let reads = 0;
  await assert.rejects(
    waitForSpace(
      1650,
      () => {
        reads++;
        return { free: 1649, temp: 38 };
      },
      async () => {},
    ),
    (e) => e.code === "headroom",
  );
  assert(reads > 1 && reads <= 31);
  await assert.rejects(
    waitForSpace(
      1650,
      () => {
        throw Error("telemetry");
      },
      async () => {},
    ),
    /telemetry/,
  );
  await assert.rejects(
    waitForSpace(
      1650,
      () => ({ free: 1740, temp: 86 }),
      async () => {},
    ),
    (e) => e.code === "headroom",
  );
});
