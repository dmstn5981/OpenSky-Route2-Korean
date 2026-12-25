"use strict";
// Checks the parts, starts the connector and the model, and opens the changed app
// (--ime-fix). Without it the official program in the folder app is opened.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const rt = require("./core/runtime.cjs");
const { validate, location, init, build } = require("./core/profile.cjs");
const { need, Fault } = require("./core/decision.cjs");
const home = __dirname;
const app = path.join(home, "app");
const exe = path.join(app, "Opensky.exe");
const dir = location(true);
const hashes = [
  [exe, "8413bbaae06f6c501c45e975077ee7b75b6b48f7d794d7811a85633f9f0db110"],
  [
    path.join(app, "resources", "app.asar"),
    "1358d5c582bba198a0788230a98badb6b6693a16a117bbe1953e46277e3f0fea",
  ],
];
function identity() {
  for (const [name, expected] of hashes) {
    need(fs.realpathSync(name) === name, "binary");
    const digest = crypto.createHash("sha256");
    const fd = fs.openSync(name, "r"),
      chunk = Buffer.alloc(1024 * 1024);
    try {
      for (let size; (size = fs.readSync(fd, chunk)) > 0;)
        digest.update(chunk.subarray(0, size));
    } finally {
      fs.closeSync(fd);
    }
    need(digest.digest("hex") === expected, "binary");
  }
  return true;
}
// The first real start creates the profile. A check never writes one.
function readPreferences(create = false) {
  const file = path.join(dir, "preferences.json");
  if (!fs.existsSync(file)) return create ? init(dir, true) : build(true);
  need(
    fs.realpathSync(file) === file && fs.lstatSync(file).nlink === 1,
    "profile",
  );
  return JSON.parse(fs.readFileSync(file, "utf8"));
}
function plan(prefs) {
  validate(prefs, true);
  return {
    exe,
    args: [
      "--user-data-dir=" + dir,
      "--disable-gpu",
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-sync",
      "--no-first-run",
    ],
    env: { ...rt.env(), OPENSKY_WHISPER_PORT: "18087" },
  };
}
// The packaged executable and the original shared launcher's policies
// are left untouched. The live preset below always owns its whole process tree.
// The large speech model runs on the graphics card and falls back to the small
// one on the processor when there is no room. Either way the start goes on.
const liveRoute = Object.freeze({
  effort: "medium",
  mode: "turbo-gpu",
  threads: 8,
  ocr: "view",
});
const defaultRoute = Object.freeze({
  effort: "medium",
  mode: "small-gpu",
  threads: 4,
  ocr: true,
});
function eligible(state, g, route = defaultRoute, engine = "bxd") {
  if (route === liveRoute) {
    rt.admit(state, g, rt.fitting(route.mode, g.free), engine);
    return;
  }
  need(!state.adapter && !state.asr, "occupied");
  if (state.count) {
    need(state.bxdCount === 1 && rt.matching(state), "wrong_server");
    need(state.ram >= 5500 && g.free >= 1650 && g.temp < 83, "headroom");
  } else {
    need(!state.bxdCount, "occupied");
    need(g.free >= 13700 && g.temp < 77 && state.ram >= 13500, "headroom");
  }
}
function checkReady(info, route = defaultRoute) {
  need(
    info?.asr === "ok" &&
      info.model === rt.MODEL &&
      info.effort === route.effort &&
      (route !== liveRoute || [route.mode, "small"].includes(info.speechMode)) &&
      info.vision === true &&
      info.dflash === true,
    "ready",
  );
}
async function run(prefs, ops, route = defaultRoute, engine = "bxd") {
  need(route === liveRoute || route === defaultRoute, "mode");
  need(engine === "bxd" || route === liveRoute, "mode");
  const target = plan(prefs);
  const state = ops.state(),
    g = ops.gpu();
  ops.record?.("checking", {
    freeMiB: g.free,
    ramMiB: state.ram,
    minimumMiB:
      route === liveRoute
        ? rt.ENGINES[engine].cold
        : state.count
          ? 1650
          : 13700,
  });
  eligible(state, g, route, engine);
  const begin = (engine) =>
    ops.start({
      ...route,
      engine,
      // On this computer only. See README for how to clear it.
      ...(route === liveRoute
        ? {
            remember: path.join(home, "memory", "mind.json"),
            computer: require("./core/computer.cjs").computer(),
          }
        : {}),
      meter: ops.meter,
      exclusiveModel: true,
      allowModelStart: true,
      notify: (stage, values) =>
        stage === "telemetry"
          ? ops.telemetry?.(values)
          : stage === "fault"
            ? ops.fault?.(values)
            : ops.record?.(stage),
      shutdown: ops.lost,
    });
  let service;
  try {
    try {
      service = await begin(engine);
    } catch (e) {
      // The second engine is a try. Whatever keeps it from starting, the usual
      // one starts in its place, without a question.
      // Another model in place of the service would go unnoticed.
      if (engine === "bxd" || rt.ENGINES[engine].remote) throw e;
      ops.record?.("instead", {
        engine: "bxd",
        basaltFailed: e instanceof Fault ? e.code : "startup",
      });
      await ops.settled?.();
      service = await begin("bxd");
    }
    const ready = await ops.ready();
    checkReady(ready, route);
    ops.record?.("connected", {
      serverPid: service.info.pid,
      voicePid: service.info.voice,
      ownsModel: service.info.ownsModel,
      engine: service.info.engine,
      model: rt.MODEL,
      speech: ready.speechMode ?? route.mode,
      effort: route.effort,
      ocr: route.ocr,
    });
    const code = await ops.launch(target);
    need(code === 0, "app");
  } finally {
    service?.close();
  }
}
async function main() {
  const args = process.argv.slice(2);
  const keyboardFix = args[0] === "--ime-fix";
  if (keyboardFix) args.shift();
  const engine =
    (keyboardFix && { "--basalt": "basalt", "--remote": "remote", "--nearby": "nearby" }[args[0]]) || "bxd";
  if (engine !== "bxd") args.shift();
  const variant = keyboardFix ? require("./keyboard-launch.cjs") : null;
  need(
    args.length === 0 ||
      (args.length === 1 && ["--check", "--test-ui"].includes(args[0])),
    "mode",
  );
  const check = args.includes("--check"),
    test = args.includes("--test-ui");
  fs.mkdirSync(path.join(home, "results"), { recursive: true });
  const file = path.join(
    home,
    "results",
    check ? "preflight.json" : test ? "ui-test.json" : "current.json",
  );
  const counters = require("./core/counters.cjs").sessionCounters();
  const status = {
    version: variant ? variant.version : "0.9.9",
    at: new Date().toISOString(),
    launcherPid: process.pid,
    keyboardFix,
    engine,
  };
  function record(stage, more = {}) {
    try {
      if (!test && !check) status.counters = counters.snapshot();
      Object.assign(status, more, { stage, updated: new Date().toISOString() });
      fs.writeFileSync(file, JSON.stringify(status, null, 2) + "\n");
    } catch {}
  }
  // A session that was ended from outside leaves its last stage behind. That is
  // noted before it is written over, or nobody could tell what happened.
  function lastEnd() {
    try {
      const old = JSON.parse(fs.readFileSync(file, "utf8"));
      if (["closed", "unavailable", "can-start"].includes(old.stage)) return;
      const { at, updated, stage, engine, speech, minFreeMiB, minRamMiB, maxTempC, faults } = old;
      fs.appendFileSync(
        path.join(home, "results", "ended.jsonl"),
        JSON.stringify({ found: new Date().toISOString(), at, updated, stage, engine, speech, minFreeMiB, minRamMiB, maxTempC, faults }) + "\n",
      );
    } catch {}
  }
  let session,
    failed,
    lastReport = 0;
  function telemetry({ free, temp, speech }) {
    const ram = Math.round(os.freemem() / 1048576);
    status.ramMiB = ram;
    status.minRamMiB = Math.min(status.minRamMiB ?? Infinity, ram);
    if (speech) status.speech = speech;
    status.freeMiB = free;
    status.tempC = temp;
    status.minFreeMiB = Math.min(status.minFreeMiB ?? Infinity, free);
    status.maxTempC = Math.max(status.maxTempC ?? -Infinity, temp);
    if (Date.now() - lastReport > 30000 || temp >= 80 || free < 780) {
      lastReport = Date.now();
      record(status.stage);
    }
  }
  // Why the engine did not answer, counted by kind. Never what was asked.
  function fault({ why, ram }) {
    const all = (status.faults ??= {}),
      one = (all[why] ??= { times: 0, first: new Date().toISOString() });
    one.times++;
    one.last = new Date().toISOString();
    one.leastRamMiB = Math.min(one.leastRamMiB ?? Infinity, ram);
    if (one.times < 4 || one.times % 20 === 0) record(status.stage);
  }
  function launch(p) {
    if (variant) p = variant.plan(p);
    return new Promise((resolve, reject) => {
      session = spawn(p.exe, p.args, {
        cwd: p.cwd || app,
        env: p.env,
        stdio: "ignore",
        windowsHide: false,
        shell: false,
      });
      session.once("error", () => reject(new Fault("app")));
      session.once("spawn", () =>
        record("app-started", { appPid: session.pid }),
      );
      session.once("exit", (code) => resolve(code));
    });
  }
  function lost(reason) {
    failed = reason;
    record("unavailable", { reason });
    // The only signal sent on loss of inference is the app's own stop request.
    if (session?.pid && session.exitCode === null) {
      const stock = {exe, args: ["--user-data-dir=" + dir, "--stop"], env: rt.env()};
      const p = variant ? variant.plan(stock) : stock;
      const stop = spawn(p.exe, p.args, {
        cwd: p.cwd || app,
        env: p.env,
        stdio: "ignore",
        windowsHide: true,
        shell: false,
      });
      stop.on("error", () => {});
    }
  }
  try {
    if (!check && !test) lastEnd();
    // Said first, because this is what a new person forgets most easily.
    if (engine === "nearby") require("./core/nearby.cjs").verify();
    // The changed app does not need the official program.
    if (variant) variant.verify();
    else identity();
    const prefs = readPreferences(!check && !test);
    const target = plan(prefs);
    if (check) {
      const state = rt.owner(),
        g = rt.gpu();
      record("checking", {
        freeMiB: g.free,
        ramMiB: state.ram,
        minimumMiB: rt.ENGINES[engine].cold,
        speech: rt.fitting(liveRoute.mode, g.free),
        model: rt.MODEL,
        hasModel: !!state.count,
      });
      eligible(state, g, liveRoute, engine);
      if (engine !== "bxd") require("./core/" + engine + ".cjs").verify();
      record("can-start");
      return;
    }
    if (test) {
      const d = location(false),
        p = validate(
          JSON.parse(fs.readFileSync(path.join(d, "preferences.json"), "utf8")),
          false,
        );
      need(!p.voice && !p.autoListen && d !== dir, "profile");
      target.args[0] = "--user-data-dir=" + d;
      need((await launch(target)) === 0, "app");
    } else {
      await run(
        prefs,
        {
          start: rt.start,
          state: rt.owner,
          gpu: rt.gpu,
          record,
          telemetry,
          fault,
          meter: counters.write,
          lost,
          launch,
          // Up to 30 seconds for a stopped engine to give its memory back.
          settled: async () => {
            failed = undefined;
            for (let i = 0; i < 60; i++) {
              if (rt.gpu().free >= rt.ENGINES.bxd.cold) return;
              await new Promise((ok) => setTimeout(ok, 500));
            }
          },
          ready: async () => {
            const response = await fetch("http://127.0.0.1:18087/ready", {
              signal: AbortSignal.timeout(5000),
              redirect: "error",
            });
            need(response.ok, "ready");
            return response.json();
          },
        },
        liveRoute,
        engine,
      );
    }
    if (failed) throw new Fault(failed);
    record("closed");
  } catch (error) {
    const reason = failed || (error instanceof Fault ? error.code : "startup");
    record("unavailable", { reason });
    process.exitCode =
      {
        headroom: 10,
        occupied: 11,
        wrong_server: 11,
        profile: 12,
        binary: 13,
        weights: 13,
        memory: 14,
        model_exit: 14,
        whisper_exit: 14,
        no_key: 17,
        no_server: 18,
      }[reason] || 15;
  }
}
module.exports = { identity, readPreferences, plan, eligible, run, checkReady, liveRoute };
if (require.main === module)
  main().catch(() => {
    process.exitCode = 15;
  });
