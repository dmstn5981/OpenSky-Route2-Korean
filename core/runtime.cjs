"use strict";
const path = require("node:path"),
  fs = require("node:fs"),
  net = require("node:net"),
  os = require("node:os");
const { spawn, spawnSync, execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto"),
  { setTimeout: delay } = require("node:timers/promises");
const { need, MODEL, Fault } = require("./decision.cjs");
const { server, healthy } = require("./adapter.cjs");
const home = path.resolve(__dirname, ".."),
  voiceDir = path.join(home, "voice");
const voiceFile = path.join(voiceDir, "whisper-server.exe");
const modelHome = require("./own.cjs").folder("bxd", ["engines", "bxd"]);
const bxd = path.join(modelHome, "build", "bxd.exe");
const names = [
  "muse_glimmer_1_5_30b_blackwell_win12g_dflash.gguf",
  "muse_glimmer_1_5_30b_dflash2_vtq_t3.gguf",
  "muse_glimmer_1_5_vision_qat_mxfp8_nvfp4.gguf",
];
const [weights, draft, vision] = names.map((n) =>
  path.join(modelHome, "dist", n),
);
const bxdArgs = [
  "serve",
  "--model",
  weights,
  "--drafter",
  draft,
  "--mmproj",
  vision,
  "--vision-mode",
  "hybrid",
  "--host",
  "127.0.0.1",
  "--port",
  "18081",
  "--model-id",
  MODEL,
  "--ctx",
  "8192",
  "--kv-q8",
  "--spec-m",
  "16",
  "--threads",
  "12",
  "--no-relax",
  "--vision-vram-layers",
  "1",
];
const win = process.env.SystemRoot || process.env.SYSTEMROOT || "C:\\Windows";
const system = path.join(win, "System32");
function env() {
  const keep =
    /^(SYSTEMROOT|SYSTEMDRIVE|WINDOWS|WINDIR|COMSPEC|TEMP|TMP|USERPROFILE|USERNAME|HOMEDRIVE|HOMEPATH|LOCALAPPDATA|APPDATA|PROGRAMDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|PATHEXT|OS|COMMONPROGRAMFILES|PUBLIC|PROGRAMW6432)$/i;
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => keep.test(k)),
  );
  clean.PATH = [
    system,
    win,
    path.join(system, "Wbem"),
    path.join(system, "WindowsPowerShell", "v1.0"),
    "C:\\Program Files\\NVIDIA GPU Computing Toolkit\\CUDA\\v13.3\\bin\\x64",
  ].join(";");
  return clean;
}
const sum = (file) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const childOptions = (cwd, environment = env()) => ({
  cwd,
  windowsHide: true,
  shell: false,
  stdio: ["pipe", "ignore", "ignore"],
  env: environment,
});
// Who listens on the three ports, and whether bxd.exe runs at all. Two small
// tools of Windows tell that in a quarter of a second. Its management service
// took nine seconds for the same on a busy evening, three times in one start.
// It is asked only when there is something to look at more closely: null.
function glance(netstat, processes, ram, self = process.pid) {
  if (netstat.status !== 0 || typeof netstat.stdout !== "string") return null;
  const rows = netstat.stdout
      .split(/\r?\n/)
      .map((l) => l.trim().split(/\s+/))
      .filter((c) => c[0] === "TCP" && c[2]?.endsWith(":0") && /^\d+$/.test(c.at(-1))),
    on = (port) => rows.filter((c) => c[1].endsWith(":" + port));
  // An answer without any row at all is no answer.
  if (!rows.length) return null;
  if (processes.status !== 1 || /\d\s+bxd\.exe\s*$/im.test(processes.stdout || "")) return null;
  const door = on(18081),
    pid = door.length ? Number(door[0].at(-1)) : null;
  if (door.length > 1 || (pid !== null && pid !== self)) return null;
  return {
    pid,
    ip: door[0]?.[1].slice(0, -6) ?? null,
    exe: null,
    cmd: null,
    bxdCount: 0,
    count: door.length,
    adapter: on(18087).length,
    asr: on(18088).length,
    ram,
  };
}
function owner() {
  const ask = (file, args) =>
    spawnSync(path.join(system, file), args, {
      env: env(),
      windowsHide: true,
      timeout: 5000,
      encoding: "latin1",
    });
  return (
    glance(
      ask("netstat.exe", ["-ano"]),
      ask("qprocess.exe", ["bxd.exe"]),
      Math.round(os.freemem() / 1048576),
    ) ?? closely()
  );
}
function closely() {
  // Fixed query. No voice, screen, generated text, or external data enters a shell command.
  const script = [
    '$ErrorActionPreference="Stop"',
    "$ports=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -in @(18081,18087,18088) })",
    "$p=@($ports | Where-Object LocalPort -eq 18081)",
    "$b=@(Get-CimInstance Win32_Process -Filter \"Name='bxd.exe'\")",
    "$proc=@($b|Where-Object ProcessId -eq $p[0].OwningProcess)",
    "[PSCustomObject]@{pid=$p[0].OwningProcess;ip=$p[0].LocalAddress;exe=$proc[0].ExecutablePath;cmd=$proc[0].CommandLine;bxdCount=$b.Count;count=$p.Count;adapter=@($ports|Where-Object LocalPort -eq 18087).Count;asr=@($ports|Where-Object LocalPort -eq 18088).Count;ram=[int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)}|ConvertTo-Json -Compress",
  ].join(";");
  return JSON.parse(
    execFileSync(
      path.join(system, "WindowsPowerShell", "v1.0", "powershell.exe"),
      ["-NoLogo", "-NonInteractive", "-NoProfile", "-Command", script],
      { env: env(), windowsHide: true, timeout: 18000, encoding: "utf8" },
    ),
  );
}
function matching(s) {
  return (
    s.count === 1 &&
    s.pid > 0 &&
    s.ip === "127.0.0.1" &&
    s.exe?.toLowerCase() === bxd.toLowerCase() &&
    [bxd, '"' + bxd + '"'].some((x) => s.cmd === [x, ...bxdArgs].join(" "))
  );
}
function gpu() {
  const s = execFileSync(
    path.join(system, "nvidia-smi.exe"),
    [
      "--query-gpu=memory.free,temperature.gpu,utilization.gpu",
      "--format=csv,noheader,nounits",
    ],
    { env: env(), windowsHide: true, timeout: 6000, encoding: "utf8" },
  )
    .trim()
    .split(",")
    .map(Number);
  need(s.length === 3 && s.every(Number.isFinite), "gpu");
  return { free: s[0], temp: s[1], busy: s[2] };
}
function spawnLocal(file, args, where, environment) {
  const child = spawn(file, args, childOptions(where, environment));
  child.on("error", () => {
    child.launchError = true;
  });
  return child;
}
const alive = (c) =>
  c?.pid && !c.launchError && c.exitCode === null && c.signalCode === null;
const terminate = (c) => {
  if (alive(c)) c.kill();
};
async function awaitOn(child, test, timeout = 25000) {
  const t = Date.now();
  while (Date.now() - t < timeout) {
    need(alive(child), "child");
    try {
      if (await test()) return;
    } catch {}
    await delay(250);
  }
  throw new Fault("startup");
}
// The display compositor can temporarily retain surfaces after a window closes.
// Wait only before bringing up ASR. Never start under the memory threshold.
async function waitForSpace(minFree, sample = gpu, pause = delay) {
  for (let i = 0; i <= 25; i++) {
    const { free, temp } = sample();
    need(temp < 83 && free >= 550, "headroom");
    if (free >= minFree) return;
    if (i < 25) await pause(500);
  }
  throw new Fault("headroom");
}
async function available(port) {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on("error", () => reject(new Fault("occupied")));
    s.listen({ host: "127.0.0.1", port, exclusive: true }, () =>
      s.close(resolve),
    );
  });
}
function localVoice(threads = 12, mode = "turbo", port = 18088) {
  need(port === 18088 || port === 18086, "port");
  need(
    [4, 6, 8, 10, 12].includes(threads) &&
      ["turbo", "small", "small-gpu", "turbo-gpu"].includes(mode),
    "threads",
  );
  const small = mode.startsWith("small"),
    cuda = mode.endsWith("-gpu");
  const name = small ? "ggml-small-q5_1.bin" : "ggml-large-v3-turbo-q5_1.bin";
  const executable = cuda
    ? path.join(voiceDir, "cuda", "whisper-server.exe")
    : voiceFile;
  need(
    sum(executable) ===
      (cuda
        ? "862888a8ef260094d942bc0778bd8e22608fb5e7f906da28e65decb20c187bf2"
        : "95a7c9c03f0f072e8cfe116c6466045f232d8bb0cf01e63cae99586b39a7fddb") &&
      fs.statSync(path.join(voiceDir, name)).size ===
        (small ? 190085487 : 624065675),
    "whisper",
  );
  return spawnLocal(
    executable,
    [
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--inference-path",
      "/v1/audio/transcriptions",
      "--model",
      path.join(voiceDir, name),
      "--threads",
      String(threads),
      "--language",
      "ko",
      ...(cuda ? [] : ["--no-gpu"]),
      "--best-of",
      "1",
      ...(mode === "small" || mode === "turbo-gpu"
        ? require("./detect.cjs").detector(voiceDir, 600)
        : []),
    ],
    voiceDir,
  );
}
// 12,250.7 MiB measured peak with this exact model + vision setup. CPU
// recognition needs no CUDA allocation. Retain >=1,149 MiB at that peak
// for the 550 MiB guard, display growth and measurement noise. Require
// another 460 MiB at warm admission, before the first image. CUDA speech
// retains the original floor, with an extra desktop reserve in this build.
// The large speech model takes 1,067 MiB of the graphics card when it is loaded
// and 1,245 MiB from its first sentence on.
const VOICE_MIB = 1250;
// Basalt is the optional second engine (core/basalt.cjs). It asks for its room
// when it needs it, so what must stay free beside it is counted differently.
// tight: below it the large speech model gives its memory back. over: below it
// the assistant ends. Basalt takes about 200 MiB more while it looks at a
// picture and keeps 256 for others, so it is fine with less.
// beside: what stays free next to the large speech model when it is chosen. The
// goal is about 1.3 GB left in the Task Manager. That is 1,000 MiB here,
// because Windows counts some 300 MiB as free that nobody can have.
// ram: ordinary memory that must be free at the start. Basalt keeps 3.6 GB of
// it, the usual engine more.
const ENGINES = {
  bxd: { cold: 13400, beside: 750, tight: 650, over: 550, patience: 200000, ram: 13500 },
  basalt: { cold: 13400, beside: 950, tight: 480, over: 300, patience: 400000, ram: 7000 },
  // A service on the internet (core/remote.cjs). The graphics card holds only the
  // speech model, so a full or warm card is no reason to refuse or to end.
  remote: { cold: 0, ram: 5500, beside: 750, tight: 480, over: 0, patience: 15000, remote: true },
  // Another model server on this computer (core/nearby.cjs), which the person starts and which has its memory already.
  nearby: { cold: 0, ram: 5500, beside: 750, tight: 480, over: 0, patience: 120000, remote: true },
};
// Whether the speech model has to change. A dip while a window opens is over
// after a moment and is no reason. It comes back once there is lasting room,
// and each time it had to go it waits twice as long before that.
const DIPS = 3,
  RETURN = 12;
// Readings of the card in a row that may fail, about a minute.
const BLIND = 24;
function keeper(room, need = VOICE_MIB + room.beside) {
  let low = 0,
    high = 0,
    wait = RETURN;
  return (free, mode) => {
    // So little that the assistant itself is at risk. Then at once.
    low = mode !== "turbo-gpu" || free >= room.tight ? 0 : free < room.over ? DIPS : low + 1;
    high = mode === "small" && free >= need ? high + 1 : 0;
    if (low >= DIPS) {
      low = 0;
      wait = Math.min(wait * 2, 240);
      return "smaller";
    }
    if (high >= wait) {
      high = 0;
      return "larger";
    }
    return "";
  };
}
function limits(mode) {
  need(["small", "turbo", "small-gpu", "turbo-gpu"].includes(mode), "mode");
  const extra = mode === "small-gpu" ? 850 : mode === "turbo-gpu" ? 1120 : 0;
  return { cold: 13400 + extra, warm: 1600 + extra };
}
// The better speech model when it fits, the smaller one on the processor when
// it does not. Never a reason to refuse the start.
const fitting = (mode, free, need = limits(mode).cold) =>
  mode === "turbo-gpu" && free < need ? "small" : mode;
function admit(state, g, mode, engine = "bxd") {
  const budget = {
    ...limits(mode),
    ...(engine === "bxd" ? {} : { cold: ENGINES[engine].cold }),
  };
  need(
    !state.asr && !state.adapter && !state.bxdCount && !state.count,
    "occupied",
  );
  need(g.free >= budget.cold && (ENGINES[engine].remote || g.temp < 77) && state.ram >= ENGINES[engine].ram, "headroom");
  return true;
}
// The speech process, and the change it can make while it runs: between the
// large model on the graphics card and the small one on the processor. The
// assistant goes on meanwhile. Only listening pauses for a moment.
function voiceProcess({ mode, launch, ready, failed, stop = terminate }) {
  let child = null,
    changing = null,
    broken = false,
    closed = false;
  async function change(to) {
    const old = child;
    stop(old);
    for (let i = 0; i < 40 && alive(old); i++) await delay(100);
    if (closed) return;
    mode = to;
    child = launch(mode);
    try {
      await ready(child);
    } catch (e) {
      if (to === "small" || closed) throw e;
      return change("small");
    }
  }
  function turn(to) {
    changing = change(to).then(
      () => void (changing = null),
      () => {
        changing = null;
        broken = true;
        if (!closed) failed();
      },
    );
    return changing;
  }
  const voice = {
    get mode() {
      return mode;
    },
    get pid() {
      return child?.pid;
    },
    // Being changed is not the same as being gone.
    get running() {
      return Boolean(changing || (!broken && alive(child)));
    },
    async start() {
      child = launch(mode);
      try {
        await ready(child);
      } catch (e) {
        if (mode !== "turbo-gpu" && !changing) throw e;
        await voice.smaller();
      }
      need(!closed && voice.running, "whisper");
    },
    // The memory watch and a failed start can both ask for it.
    smaller() {
      if (changing) return changing;
      if (closed || !child || mode !== "turbo-gpu") return Promise.resolve();
      return turn("small");
    },
    // There is lasting room again.
    larger() {
      if (changing) return changing;
      if (closed || !child || mode !== "small") return Promise.resolve();
      return turn("turbo-gpu");
    },
    close() {
      closed = true;
      stop(child);
    },
  };
  return voice;
}
async function start({
  effort = "medium",
  allowModelStart = false,
  meter,
  inspect,
  threads = 12,
  mode = "turbo",
  serverFactory = server,
  exclusiveModel = true,
  ocr = false,
  remember = null,
  computer = "",
  engine = "bxd",
  notify = () => {},
  shutdown = () => {},
} = {}) {
  need(Object.hasOwn(ENGINES, engine), "mode");
  const wanted = mode,
    room = ENGINES[engine],
    // Both answer on 18081 from this process.
    basalt = engine === "bxd" ? null : require("./" + engine + ".cjs");
  let textReader, view;
  let model,
    second,
    voice,
    adapter,
    closed = false,
    watch,
    guard,
    bad = 0;
  function close() {
    if (closed) return;
    closed = true;
    clearInterval(watch);
    clearInterval(guard);
    adapter?.close();
    adapter?.closeAllConnections();
    textReader?.close();
    view?.close();
    voice?.close();
    terminate(model);
    second?.close();
  }
  const hears = async () => {
    const r = await fetch("http://127.0.0.1:18088/health", {
      signal: AbortSignal.timeout(1200),
      redirect: "error",
    });
    return r.ok && (await r.json()).status === "ok";
  };
  function fatal(reason) {
    if (closed) return;
    close();
    shutdown(reason);
  }
  try {
    const s = owner(),
      g = gpu();
    need(!s.adapter && !s.asr, "occupied");
    await available(18087);
    await available(18088);
    if (basalt) {
      // Never beside another model, and never another one's server.
      need(!s.count && !s.bxdCount, "occupied");
      if (basalt.PORT) await available(basalt.PORT);
      basalt.verify();
    } else
      need(
        sum(bxd) ===
          "16185153f7a959135aeab5b2700dd60756d769268efc8028f014a8e84484b151",
        "binary",
      );
    if (!s.count) {
      need(allowModelStart && !s.bxdCount, "server");
      // The start needs no more room than the small speech model does. Which
      // one it gets is decided below, when the real room is known.
      admit(s, g, mode === "turbo-gpu" ? "small" : mode, engine);
      need(
        basalt ||
          [weights, draft, vision].every(
          (v, i) =>
            fs.statSync(v).size === [10242267360, 1334629184, 1733100832][i],
        ),
        "weights",
      );
      await available(18081);
      notify("loading");
      if (basalt) {
        second = await basalt.launch(spawnLocal, env(), (why) =>
          notify("fault", { why, ram: Math.round(os.freemem() / 1048576) }),
        );
        model = second.child;
      } else model = spawnLocal(bxd, bxdArgs, modelHome);
      const keep = keeper(room);
      let blind = 0;
      guard = setInterval(() => {
        try {
          const q = gpu();
          blind = 0;
          notify("telemetry", { ...q, speech: voice?.mode });
          bad = q.free < room.over ? bad + 1 : 0;
          // Give the memory back before the assistant has to stop for it. Only
          // a start that asked for the large model gets it back.
          const turn = voice && keep(q.free, voice.mode);
          if (turn === "smaller") void voice.smaller();
          else if (turn === "larger" && wanted === "turbo-gpu") void voice.larger();
          if (room.remote) {
            if (q.temp >= 83) void voice?.smaller();
          } else if (q.temp >= 83 || bad >= 3) fatal("memory");
        } catch {
          // A reading can fail while the computer is short of memory. That
          // alone is no reason to end a running assistant.
          if (++blind >= BLIND) fatal("telemetry");
        }
      }, 2500);
      await awaitOn(
        model,
        async () => (!second || (await second.up())) && healthy(),
        room.patience,
      );
      const now = owner();
      // Basalt's door on 18081 is this very process.
      need(
        basalt
          ? now.count === 1 && now.pid === process.pid && !now.bxdCount
          : matching(now) && now.pid === model.pid,
        "duplicate",
      );
    } else
      need(!exclusiveModel && s.bxdCount === 1 && matching(s), "wrong_server");
    // The check above holds this process up. A connection that was kept open can
    // be gone afterwards, so a failed first try is no answer.
    let health;
    for (let i = 0; !health; i++)
      health = await healthy().catch((e) => {
        if (i >= 3) throw e;
        return delay(300);
      });
    need(
      basalt
        ? basalt.fits(health)
        : health.max_context === 8192 &&
        health.vision_mode === "hybrid" &&
        health.spec_window === 16 &&
        health.vision_vram_layers === 1,
      "parameters",
    );
    if (mode === "turbo-gpu") {
      // Closed windows can keep memory for a moment.
      for (let i = 0; i < 6 && gpu().free < VOICE_MIB + room.beside; i++)
        await delay(500);
      mode = fitting(mode, gpu().free, VOICE_MIB + room.beside);
    }
    const minFree =
      mode === "turbo-gpu"
        ? VOICE_MIB + room.beside
        : basalt
          ? room.beside
          : limits(mode).warm;
    need(s.ram >= 5500, "headroom");
    // The small speech model runs on the processor.
    if (!room.remote || mode !== "small") await waitForSpace(minFree);
    need(!closed, "closed");
    notify("speech");
    voice = voiceProcess({
      mode,
      launch: (which) => localVoice(threads, which),
      ready: (child) => awaitOn(child, hears, 50000),
      failed: () => fatal("whisper_exit"),
    });
    await voice.start();
    const pid = Number(model?.pid || s.pid);
    need(!closed && voice.running, "closed");
    if (ocr === "view") {
      view = require("./view.cjs").viewReader(env());
      // Not awaited longer than a first page may take. A failure here only
      // means that the first page is read a little later.
      await Promise.race([view.warm(), delay(3000)]);
    } else if (ocr) {
      const reader = require("./read.cjs");
      textReader =
        ocr === "layout" ? reader.layoutReader(env()) : reader.reader(env());
    }
    adapter = serverFactory({
      effort,
      meter,
      inspect,
      mode: () => voice.mode,
      readWords: textReader?.readWords,
      look: view?.look,
      // Basalt keeps the rules of the last question by itself.
      lanes: true, keeps: !!basalt,
      remember,
      // A service is not spared by looking at the own graphics card.
      rest: second?.rest ?? require("./pace.cjs").pacer({ sample: gpu }),
      computer,
    });
    await new Promise((ok, fail) => {
      adapter.once("error", fail);
      adapter.listen({ host: "127.0.0.1", port: 18087, exclusive: true }, ok);
    });
    // The first request would otherwise wait until all rules are read.
    adapter.prepare?.();
    watch = setInterval(() => {
      try {
        process.kill(pid, 0);
        if (!voice.running) fatal("whisper_exit");
      } catch {
        fatal("model_exit");
      }
    }, 1500);
    notify("ready");
    return {
      close,
      info: {
        pid,
        ownsModel: Boolean(model),
        voice: voice.pid,
        effort,
        engine,
        model: health.model,
        port: 18087,
        threads,
        mode: voice.mode,
        voiceDetection: ["small", "turbo-gpu"].includes(voice.mode)
          ? "silero-pad600"
          : "off",
        ocr,
      },
    };
  } catch (e) {
    close();
    throw e;
  }
}
module.exports = {
  ENGINES,
  keeper,
  spawnLocal,
  terminate,
  limits,
  fitting,
  voiceProcess,
  localVoice,
  awaitOn,
  admit,
  waitForSpace,
  glance,
  owner,
  matching,
  start,
  gpu,
  env,
  MODEL,
  home,
  bxd,
  bxdArgs,
};
