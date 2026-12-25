// Changed here: programs from the Start menu, opened the way a click there does.
// Windows itself lists them. Nothing is searched on the disk, no arguments are
// passed on, and consoles and system tools that could change the PC are left out.
const { spawn, execFile } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const fold = (s) =>
  String(s).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const denied =
  /powershell|\bcmd(?:\.exe)?\b|명령 프롬프트|terminal|터미널|\bwsl|\bbash\b|ubuntu|regedit|레지스트리|msconfig|시스템 구성|정책|서비스|스케줄러|디스크 정리|uninstall|제거|삭제|remove|\bmmc\b|\.msc\b|odbc|iscsi|recovery|복구/i;
const command =
  "[Console]::OutputEncoding=[Text.Encoding]::UTF8;Get-StartApps|Select-Object Name,AppID|ConvertTo-Json -Compress";
let apps = [],
  loading;

function accept(rows) {
  const out = [];
  for (const { Name, AppID } of Array.isArray(rows) ? rows : [rows]) {
    if (typeof Name !== "string" || typeof AppID !== "string") continue;
    // An entry that is a web address or holds quotes is not a program.
    if (!Name.trim() || Name.length > 80 || !/^[^"<>|\r\n]{2,260}$/.test(AppID)) continue;
    if (/^https?:/i.test(AppID) || denied.test(Name) || denied.test(AppID)) continue;
    out.push({ name: Name.trim(), id: AppID });
  }
  return out;
}
function load(run = execFile) {
  if (process.platform !== "win32") return Promise.resolve();
  return (loading ??= new Promise((resolve) => {
    const exe = path.join(
      process.env.SystemRoot || "C:\\Windows",
      "System32/WindowsPowerShell/v1.0/powershell.exe",
    );
    run(
      exe,
      ["-NoProfile", "-NonInteractive", "-Command", command],
      { windowsHide: true, timeout: 20000, maxBuffer: 4e6, encoding: "utf8" },
      (error, text) => {
        try {
          if (!error) apps = accept(JSON.parse(text));
        } catch {}
        if (!apps.length) loading = undefined;
        resolve();
      },
    );
  }));
}
// The exact name, or the only program whose name holds the words.
function find(text) {
  const want = fold(text);
  if (want.length < 2) return null;
  const same = apps.find((a) => fold(a.name) === want);
  if (same) return same;
  const near = apps.filter((a) => fold(a.name).includes(want));
  if (near.length === 1) return near[0];
  const starts = near.filter((a) => fold(a.name).startsWith(want));
  return starts.length === 1 ? starts[0] : null;
}
// What the model could have meant, so its next try is a name that exists.
function similar(text) {
  const pairs = (s) => {
    const t = fold(s).normalize("NFD"),
      out = new Set();
    for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
    return out;
  };
  const want = pairs(text);
  return apps
    .map((a) => {
      const has = pairs(a.name);
      let n = 0;
      for (const q of want) if (has.has(q)) n++;
      return { name: a.name, score: (2 * n) / (want.size + has.size || 1) };
    })
    .filter((a) => a.score > 0.25)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((a) => a.name);
}
// Blender can be handed a helper that builds what is written down for it, see scene.js. It only works in the window that
// was opened here. Without it Blender starts like any other program.
function listening(app) {
  const m = /^\{6D809377-6AF0-444B-8957-A3773F02200E\}\\(.*\\blender(?:-launcher)?\.exe)$/i.exec(app.id),
    exe = m && path.join(process.env.ProgramFiles || "C:\\Program Files", m[1]),
    helper = path.join(__dirname, "blender_scene.py");
  return exe && fs.existsSync(exe) && fs.existsSync(helper) ? [exe, ["--python", helper]] : null;
}
async function launch(name, run = spawn) {
  const app = apps.find((a) => a.name === name);
  if (!app) throw Error("Unsupported app");
  const [exe, args] = listening(app) || [
    path.join(process.env.SystemRoot || "C:\\Windows", "explorer.exe"),
    ["shell:AppsFolder\\" + app.id],
  ];
  const child = run(exe, args, { detached: true, stdio: "ignore", shell: false, ...(exe.endsWith("explorer.exe") ? {} : { cwd: path.dirname(exe) }) });
  await new Promise((resolve, reject) => {
    child.once("error", () => reject(Error("Could not open " + app.name + ".")));
    child.once("spawn", resolve);
  });
  child.unref();
}
module.exports = {
  load,
  find,
  similar,
  launch,
  accept,
  has: (name) => apps.some((a) => a.name === name),
  use: (list) => (apps = list),
};
