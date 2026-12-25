"use strict";
// What two small Windows tools say about the ports and bxd.exe. Made-up output only.
const test = require("node:test"),
  assert = require("node:assert/strict");
const { glance, owner } = require("../core/runtime.cjs");
const net = (...lines) => ({ status: 0, stdout: ["", "  \u00c8\u00b0", ...lines].join("\r\n") });
const other = "  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1228",
  none = { status: 1, stdout: "bxd.exe\u00bf\u00a1 \u00b4\u00eb\u00c7\u00d1" },
  on = (port, pid) => `  TCP    127.0.0.1:${port}        0.0.0.0:0              LISTENING       ${pid}`;
test("nothing there: the ports are free and no engine runs", () => {
  assert.deepEqual(glance(net(other), none, 9000, 77), { pid: null, ip: null, exe: null, cmd: null, bxdCount: 0, count: 0, adapter: 0, asr: 0, ram: 9000 });
});
test("this program's own door is told apart from another one's", () => {
  const mine = glance(net(other, on(18081, 77), on(18087, 5), on(18088, 6)), none, 9000, 77);
  assert.equal(mine.pid, 77);
  assert.equal(mine.ip, "127.0.0.1");
  assert.deepEqual([mine.count, mine.adapter, mine.asr, mine.bxdCount], [1, 1, 1, 0]);
  assert.equal(glance(net(other, on(18081, 78)), none, 9000, 77), null, "another program's door needs the closer look");
});
test("connections in use are no listeners", () => {
  const busy = "  TCP    127.0.0.1:18087        127.0.0.1:50211        ESTABLISHED     5";
  assert.equal(glance(net(other, busy), none, 1, 77).adapter, 0);
});
test("whatever is unclear goes to the closer look", () => {
  assert.equal(glance({ status: 1, stdout: "" }, none, 1), null);
  assert.equal(glance(net(), none, 1), null, "no rows at all");
  assert.equal(glance({ status: null, stdout: null }, none, 1), null);
  assert.equal(glance(net(other), { status: 0, stdout: ">pc  console  1  181548  bxd.exe\r\n" }, 1), null);
  assert.equal(glance(net(other), { status: 1, stdout: ">pc  console  1  181548  bxd.exe\r\n" }, 1), null);
  assert.equal(glance(net(other), { status: null, stdout: "" }, 1), null, "the tool did not answer");
});
test("the real tools answer, quickly", { skip: process.platform !== "win32" }, () => {
  const t = Date.now(),
    o = owner();
  assert(o.ram > 0 && Number.isInteger(o.count) && Number.isInteger(o.bxdCount));
  assert(Date.now() - t < 20000);
});
