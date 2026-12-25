"use strict";
// What this computer is. Read once from Windows and the graphics driver when the
// connector starts, so a question about "my PC" does not end at a missing fact.
const os = require("node:os"),
  fs = require("node:fs"),
  path = require("node:path");
const { execFileSync } = require("node:child_process");
const GB = 1024 ** 3;
function graphics(run = execFileSync) {
  try {
    const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "nvidia-smi.exe");
    return run(exe, ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], {
      encoding: "utf8",
      timeout: 4000,
      windowsHide: true,
    })
      .trim()
      .split(/\r?\n/u)
      .map((line) => {
        const [name, mib] = line.split(",").map((s) => s.trim());
        return `${name} ${Math.round(mib / 1024)} GB VRAM`;
      })
      .join(", ");
  } catch {
    return "";
  }
}
// Where the person's things lie, so that no path has to be guessed: their own folders, and the first level of every other drive.
function folders(disks) {
  const home = os.homedir(),
    out = [];
  const there = (p) => {
    try {
      return fs.statSync(p).isDirectory();
    } catch {
      return false;
    }
  };
  const synced = process.env.OneDrive;
  const own = [["Desktop", "바탕 화면"], ["Documents", "문서"], ["Downloads"], ["Pictures", "사진"], ["Videos"]].flatMap((names) => {
    const found = names.flatMap((n) => [synced && path.join(synced, n), path.join(home, n)]).find((p) => p && there(p));
    return found ? [found.replaceAll("\\", "/")] : [];
  });
  if (own.length) out.push("Own folders " + own.join(", "));
  for (const d of disks)
    if (d[0].toUpperCase() !== (process.env.SystemDrive || "C:")[0].toUpperCase())
      try {
        const names = fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !/^(?:\$|System Volume|found\.)/iu.test(e.name)).map((e) => e.name);
        if (names.length) out.push(`Folders on ${d[0]}: ${names.slice(0, 24).join(", ")}${names.length > 24 ? " …" : ""}`);
      } catch {}
  return out;
}
function computer({ run, disks = ["C:\\", "D:\\"] } = {}) {
  const free = disks.flatMap((d) => {
    try {
      const s = fs.statfsSync(d);
      return [`${d[0]}: ${Math.round((s.bavail * s.bsize) / GB)} GB free`];
    } catch {
      return [];
    }
  });
  const card = graphics(run);
  return [
    os.version?.() || "Windows",
    "CPU " + (os.cpus()[0]?.model || "").replace(/\s+/gu, " ").trim() + `, ${os.cpus().length} threads`,
    `RAM ${Math.ceil(os.totalmem() / GB)} GB`,
    ...(card ? ["GPU " + card] : []),
    ...(free.length ? ["Disk " + free.join(", ")] : []),
    ...folders(disks),
  ].join("; ");
}
module.exports = { computer };
