"use strict";
// Reads each picture once, on this computer. A slow page is never punished:
// the reader keeps running, and an answer that comes late can still be used
// while the model is thinking. No files, network, retry or permanent cache.
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const path = require("node:path"),
  fs = require("node:fs");
const { placements } = require("./read.cjs");
// Built from ReadWords.cs by Build-Readers.ps1. Like ReadView, and it also says where each word is.
const exe = path.join(__dirname, "ReadWords.exe");
const HASH = require("./local.cjs").built("ReadWords.exe");
const HANG = 6000;
const QUEUE = 3;
const nothing = () => ({
  grid: Promise.resolve(null),
  text: Promise.resolve(""),
});
function viewReader(env, { scale = 150, bands = 4, file = exe } = {}) {
  if (
    ![scale, bands].every(Number.isInteger) ||
    scale < 100 ||
    scale > 200 ||
    bands < 1 ||
    bands > 8 ||
    (file === exe &&
      createHash("sha256").update(fs.readFileSync(file)).digest("hex") !== HASH)
  )
    throw Error("reader");
  let child,
    timer,
    active,
    closed = false;
  const queue = [];
  function finish(job) {
    job.grid(null);
    job.text("");
  }
  function drop() {
    clearTimeout(timer);
    const p = child,
      job = active;
    child = active = undefined;
    if (job) finish(job);
    if (p && p.exitCode === null && !p.killed) p.kill();
  }
  function receive(line) {
    if (!active || !/^[ST][A-Za-z0-9+/]*={0,2}$/u.test(line)) return drop();
    const value = Buffer.from(line.slice(1), "base64");
    if (line[0] === "S") return active.grid(value.length > 2 ? value : null);
    const job = active;
    active = undefined;
    clearTimeout(timer);
    job.grid(null);
    // Order alone matches an answer to its picture, so a cancelled one is
    // read to its end and thrown away.
    job.text(job.cancelled ? "" : placements(value.toString("utf8"), true));
    next();
  }
  function attach() {
    const p = spawn(file, [String(scale), String(bands)], {
      env,
      cwd: __dirname,
      windowsHide: true,
      shell: false,
      stdio: ["pipe", "pipe", "ignore"],
    });
    child = p;
    let buffer = "";
    const failed = () => {
      if (p !== child) return;
      drop();
      next();
    };
    for (const x of [p, p.stdin, p.stdout]) x.on("error", failed);
    p.on("exit", failed);
    p.stdout.setEncoding("ascii");
    p.stdout.on("data", (s) => {
      if (p !== child) return;
      buffer += s;
      if (buffer.length > 400000) return failed();
      for (let i; p === child && (i = buffer.indexOf("\n")) >= 0;) {
        const line = buffer.slice(0, i).trim();
        buffer = buffer.slice(i + 1);
        receive(line);
      }
    });
  }
  function next() {
    while (!closed && !active && queue.length) {
      const job = queue.shift();
      if (job.cancelled) continue;
      active = job;
      if (!child) attach();
      timer = setTimeout(() => {
        drop();
        next();
      }, HANG);
      child.stdin.write(job.data + "\n", "ascii");
      job.data = "";
    }
  }
  function look(url, signal) {
    signal?.throwIfAborted();
    if (
      closed ||
      queue.length >= QUEUE ||
      typeof url !== "string" ||
      !url.startsWith("data:image/jpeg;base64,") ||
      url.length > 5500000
    )
      return nothing();
    const job = { data: url.slice(23), cancelled: false };
    const grid = new Promise((ok) => (job.grid = ok)),
      text = new Promise((ok) => (job.text = ok));
    const cancel = () => {
      job.cancelled = true;
      finish(job);
    };
    signal?.addEventListener("abort", cancel, { once: true });
    void text.then(() => signal?.removeEventListener("abort", cancel));
    queue.push(job);
    next();
    return { grid, text };
  }
  return {
    look,
    // The first page after a start costs an extra moment. Spend it early.
    warm: (
      url = "data:image/jpeg;base64," +
        fs.readFileSync(path.join(__dirname, "warm.jpg"), "base64"),
    ) => look(url).text.then(() => {}),
    close() {
      closed = true;
      for (const job of queue.splice(0)) finish(job);
      drop();
    },
  };
}
module.exports = { viewReader };
