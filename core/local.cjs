"use strict";
// What stands on this very computer, read at once and without any window: folders, code and text files, and what Windows
// says about itself. It only reads. The rules for what may be read are the app's own (places.js), and what is found stays here.
const fs = require("node:fs"),
  path = require("node:path").win32;
const { execFile } = require("node:child_process");
const places = require("../keyboard0914/app/places.js");
const LONG = 1900, // letters of one answer
  KEPT = 3800, // letters of all answers that stay readable, the newest first, older ones only by what in them names the request
  BRIEF = 2400, // the same for an ordinary request. Every step reads all of it again.
  PER_STEP = 5,
  IN_ALL = 24;
const skipped = /^(?:node_modules|\.git|\.svn|\.venv|venv|__pycache__|dist|build|out|target|\.next|\.cache|cache|\$recycle\.bin|system volume information|windows|winsxs|appdata)$/i;
// The files somebody opens first to understand a project.
const first = /^(?:readme(?:\..*)?|package\.json|pyproject\.toml|requirements\.txt|setup\.py|cargo\.toml|go\.mod|pom\.xml|build\.gradle(?:\.kts)?|cmakelists\.txt|makefile|dockerfile|docker-compose\.ya?ml|.*\.sln|.*\.csproj|main\.(?:py|js|cjs|mjs|ts|c|cpp|cs|go|rs|java|dart)|index\.(?:js|cjs|mjs|ts|tsx|html)|app\.(?:py|js|ts|tsx|vue)|server\.(?:js|ts|py)|manage\.py|program\.cs|start.*\.(?:bat|cmd|ps1))$/i;
const size = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : n >= 1e6 ? (n / 1e6).toFixed(1) + " MB" : n >= 1000 ? Math.round(n / 1000) + " KB" : n + " B");
const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// A key or a password inside of a setting is never shown, not even to the model here.
const masked = (s) =>
  s
    .replace(/((?:pass(?:word|wd)?|pwd|secret|token|api[-_ ]?key|access[-_ ]?key|private[-_ ]?key|authorization|bearer|비밀\s*번호|암호)["'\]]?\s*[:=]\s*["']?)[^\s"',;]{4,}/giu, "$1(hidden)")
    .replace(/\b(?:sk|pk|ghp|gho|github_pat|xox[abp]|AKIA|AIza|hf)[-_A-Za-z0-9]{14,}/gu, "(hidden)")
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[^]*?(?:-----END [^-]*-----|$)/gu, "(hidden)");
const clean = (s) => masked(String(s).replace(/\r\n?/gu, "\n").replace(/[^\P{Cc}\n\t]/gu, ""));
function decode(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.toString("utf16le").slice(1);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("euc-kr").decode(buffer);
  }
}
// From is the first entry to show: a long folder is read in parts.
function folder(at, only = "", from = 1) {
  const like = only && new RegExp("^" + only.replace(/[.+^${}()|[\]\\]/gu, "\\$&").replaceAll("*", ".*").replaceAll("?", ".") + "$", "iu");
  const all = fs.readdirSync(at, { withFileTypes: true }).filter((e) => !places.secret.test(path.join(at, e.name)) && !/^(?:\$recycle\.bin|system volume information|desktop\.ini|thumbs\.db)$/iu.test(e.name) && (!like || like.test(e.name)));
  const dirs = all.filter((e) => e.isDirectory()).map((e) => e.name),
    files = all.filter((e) => !e.isDirectory());
  const rows = files.slice(0, 1200).map((e) => {
    try {
      const s = fs.statSync(path.join(at, e.name));
      return { name: e.name, size: s.size, at: s.mtime };
    } catch {
      return { name: e.name };
    }
  });
  // The ones to begin with stand first, then the newest.
  rows.sort((a, b) => first.test(b.name) - first.test(a.name) || (b.at || 0) - (a.at || 0));
  const start = rows.filter((r) => first.test(r.name)).map((r) => r.name).slice(0, 5);
  // A folder with few parts says at once what lies in them, so that nobody has to ask for each.
  const inner = !only && from === 1 && dirs.length && dirs.length <= 14 ? new Map(dirs.map((n) => [n, skipped.test(n) ? "" : within(path.join(at, n))])) : null;
  const told = rows.map((r) => `${r.name}${r.size === undefined ? "" : ` (${size(r.size)}, ${day(r.at)})`}`),
    list = [...told.slice(0, 10), ...dirs.map((n) => n + "\\" + (inner?.get(n) ? ` (${inner.get(n)})` : "")), ...told.slice(10)];
  const head = `${at}: ${dirs.length} folders, ${files.length} files${files.length > 10 ? ", the newest files first" : ""}${start.length ? ". Begin with: " + start.join(", ") : ""}${from > 1 ? `. From entry ${from} on` : ""}`;
  let out = "",
    i = Math.max(1, from);
  for (; i <= list.length && head.length + out.length + list[i - 1].length < LONG - 90; i++) out += (out ? " | " : "") + list[i - 1];
  // Windows shows two folders on one desktop, the person's own and the one of all users.
  const all2 = !only && from === 1 ? everyones(at) : [];
  if (all2.length) out += ` | and for all users of this PC, on the same desktop, from ${slash(PUBLIC)}: ${all2.slice(0, 20).join(" | ")}`;
  return `${head}\n${out}${i <= list.length ? `\n… ${list.length - i + 1} more, read on with: dir ${at.replaceAll("\\", "/")} ${i}` : ""}`;
}
const PUBLIC = path.join(process.env.PUBLIC || "C:\\Users\\Public", "Desktop");
function everyones(at) {
  if (!/\\desktop$/iu.test(at) || at.toLowerCase() === PUBLIC.toLowerCase()) return [];
  try {
    return fs.readdirSync(PUBLIC).filter((n) => !/^desktop\.ini$/iu.test(n) && !places.secret.test(path.join(PUBLIC, n)));
  } catch {
    return [];
  }
}
function within(at) {
  try {
    const names = fs.readdirSync(at, { withFileTypes: true }).filter((e) => !places.secret.test(path.join(at, e.name))).map((e) => e.name + (e.isDirectory() ? "\\" : ""));
    return names.length ? names.slice(0, 12).join(", ") + (names.length > 12 ? `, … ${names.length} in all` : "") : "empty";
  } catch {
    return "";
  }
}
function lines(at, from = 1) {
  const s = fs.statSync(at);
  if (s.size > 6e6) return `${at} is ${size(s.size)}, too long to read here. Look for words in it with findstr.`;
  const all = clean(decode(fs.readFileSync(at))).split("\n"),
    start = Math.max(1, Math.min(from, all.length));
  let out = "",
    i = start;
  for (; i <= all.length && out.length < LONG - 160; i++) out += `${i} ${all[i - 1].slice(0, 220)}\n`;
  return `${at}, lines ${start} to ${i - 1} of ${all.length}\n${out}${i <= all.length ? `… go on with: type ${at} ${i}` : ""}`;
}
// Every entry below a folder, level by level, several folders at a time and only for a moment: a large disk has no end.
// Nothing else waits for it. "seen" ends it by saying false.
async function below(at, until, seen, depth = 7) {
  let level = [at],
    on = true;
  for (let d = 0; d <= depth && level.length && on; d++) {
    const next = [];
    let i = 0;
    const one = async () => {
      while (on && i < level.length) {
        if (Date.now() >= until()) return;
        const dir = level[i++];
        const list = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
        for (const e of list) {
          const to = path.join(dir, e.name);
          if (places.secret.test(to)) continue;
          const isDir = e.isDirectory();
          if (isDir && !skipped.test(e.name)) next.push(to);
          if ((await seen(to, isDir)) === false) return void (on = false);
        }
      }
    };
    await Promise.all(Array.from({ length: 8 }, one));
    level = next;
  }
}
const fold = (s) => s.normalize("NFC").toLowerCase().replace(/[\s_-]+/gu, "");
const pairs = (s) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
const slash = (s) => s.replaceAll("\\", "/");
async function named(want, at, ms = 7000) {
  let end = Date.now() + ms;
  const key = fold(want.replaceAll("*", "")),
    mine = pairs(key),
    hits = [],
    close = [];
  let n = 0;
  await below(
    at,
    () => end,
    (to, dir) => {
      n++;
      const name = fold(path.basename(to));
      if (key && name.includes(key)) {
        hits.push(slash(to) + (dir ? "/" : ""));
        // The very name: what else is there may still turn up for a moment, not longer.
        if (name.replace(/\.[^.]+$/u, "") === key || name === key) end = Math.min(end, Date.now() + 700);
      } else if (dir && mine.size >= 2) {
        const same = [...pairs(name)].filter((x) => mine.has(x)).length / mine.size;
        if (same >= 0.5) close.push([same, slash(to) + "/"]);
      }
      return hits.length < 60;
    },
  );
  const early = !hits.length && Date.now() >= end;
  hits.sort((a, b) => a.split("/").length - b.split("/").length || a.length - b.length);
  const only = hits.length === 1 && hits[0].endsWith("/") ? "\n" + folder(hits[0].slice(0, -1).replaceAll("/", "\\")) : "";
  if (hits.length) return `${want} in ${slash(at)}:\n${hits.slice(0, 25).join("\n")}${only}`;
  const like = close.sort((a, b) => b[0] - a[0]).slice(0, 6).map((x) => x[1]);
  return `Nothing named like "${want}" among ${n} entries in ${slash(at)}${early ? " (a very large folder, not all of it was seen: dir it and choose a smaller one)" : ""}.${like.length ? " Names a little like it: " + like.join(", ") : " It may have a name in another language or another spelling."}`;
}
async function inside(want, at, ms = 7000) {
  const end = Date.now() + ms,
    key = want.normalize("NFC").toLowerCase(),
    out = [];
  let n = 0;
  const one = async (to, dir) => {
    if (dir || !places.text.test(to)) return true;
    try {
      if ((await fs.promises.stat(to)).size > 2e6) return true;
      const s = clean(decode(await fs.promises.readFile(to)));
      n++;
      if (!s.toLowerCase().includes(key)) return true;
      let k = 0;
      for (const [i, l] of s.split("\n").entries()) if (l.toLowerCase().includes(key) && k++ < 4) out.push(`${slash(to)}:${i + 1} ${l.trim().slice(0, 140)}`);
    } catch {}
    return out.length < 24;
  };
  if (fs.statSync(at).isDirectory()) await below(at, () => end, one);
  else await one(at, false);
  return out.length ? out.join("\n") : `"${want}" stands in none of ${n} text files in ${slash(at)}${Date.now() >= end ? ", but the time was up, name a smaller folder" : ""}.`;
}
const run = (file, args, cwd) =>
  new Promise((ok) => {
    execFile(file, args, { ...(cwd && { cwd }), windowsHide: true, timeout: 7000, maxBuffer: 3e6, encoding: "buffer", env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_PAGER: "", NO_COLOR: "1" } }, (e, a, b) => ok(clean(decode(a?.length ? a : b || Buffer.alloc(0))) || (e ? "This command gave no answer." : "Nothing.")));
  });
// The programs of Windows itself come from its own folder, never from the folder that is looked at.
const own = new Set("systeminfo tasklist driverquery getmac ipconfig netstat arp route powercfg schtasks sc hostname whoami where nvidia-smi".split(" "));
const elsewhere = new Set(["ping", "tracert", "nslookup"]);
// Where a program lies, by the PATH alone. One that lies in the folder that is looked at is never started.
function lies(name) {
  for (const dir of String(process.env.PATH || process.env.Path || "").split(";")) {
    const to = path.join(dir.replace(/^"|"$/gu, ""), name + ".exe");
    if (/^[a-z]:\\/iu.test(to) && fs.existsSync(to)) return to;
  }
  return "";
}
// Three hundred lines of processes say little. Added up by name, the largest first, they say what takes the memory.
// tasklist needs five seconds on a busy PC, Windows' own list a half. In the same form as "tasklist /fo csv /nh".
const LIST = '[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Diagnostics.Process]::GetProcesses()|%{\'"\'+$_.ProcessName+\'.exe","\'+$_.Id+\'","","\'+$_.SessionId+\'","\'+[long]($_.WorkingSet64/1KB)+\' K"\'}';
const running = () => run(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoProfile", "-NonInteractive", "-Command", LIST], "");
// The one filter that is asked for all the time: which program is this number, is this program running?
function picks(args) {
  if (!args.length) return () => true;
  const m = args.length === 2 && /^\/fi$/iu.test(args[0]) && /^"?(pid|imagename)\s+eq\s+([^"*]+?)"?$/iu.exec(args[1]);
  return m && ((name, pid) => (/^pid$/iu.test(m[1]) ? pid === m[2] : name.toLowerCase() === m[2].toLowerCase()));
}
function programs(csv) {
  const all = new Map();
  for (const l of csv.split("\n")) {
    const c = [...l.matchAll(/"([^"]*)"/gu)].map((m) => m[1]);
    if (c.length < 5) continue;
    const one = all.get(c[0]) || { n: 0, kb: 0 };
    one.n++;
    one.kb += +c[4].replace(/\D/gu, "") || 0;
    all.set(c[0], one);
  }
  const list = [...all].sort((a, b) => b[1].kb - a[1].kb);
  return list.length ? `${list.reduce((n, [, o]) => n + o.n, 0)} processes, by memory:\n` + list.slice(0, 28).map(([n, o]) => `${n}${o.n > 1 ? " ×" + o.n : ""} ${size(o.kb * 1024)}`).join("\n") : csv;
}
// The same question in the words of PowerShell. Only its place and its name are taken from it.
function simple(s) {
  if (!/^(?:powershell|pwsh)\b|^(?:Get-|gci\b|gc\b)/iu.test(s)) return s;
  const at = s.match(/['"\s]([a-z]:[\\/][^'"|;]*?)['"]?(?=\s+-|\s*[|;"')]|\s*$)/iu)?.[1]?.trim(),
    like = s.match(/(?:-like|-filter|-include|-match)\s*['"]?\*?([^'"*|;)]{2,60})/iu)?.[1]?.trim();
  if (/Get-Process/iu.test(s)) return "tasklist";
  if (at && /Get-Content|\bgc\b/iu.test(s)) return "type " + at;
  if (at && /Select-String/iu.test(s)) return `findstr ${s.match(/-Pattern\s*['"]?([^'"|;]{2,60})/iu)?.[1]?.trim() || ""} in ${at}`;
  if (at && /Get-ChildItem|\bgci\b|\bls\b|\bdir\b/iu.test(s)) return like ? `find ${like} in ${at}` : `dir ${at}`;
  return s;
}
// "find the plan in D:\work" and "findstr words in D:\work" are ours. Everything else is what a console knows.
async function look(asked, folder0 = "") {
  let s = simple(String(asked || "").trim().replace(/^(?:cmd(?:\.exe)?\s+\/c\s+|console\s+)/iu, "")),
    at = folder0;
  const inside0 = !at && /^(?!find\b|findstr\b|grep\b|search\b|where\b)(\S.*?)\s+in\s+([a-z]:[\\/]?.*|%[a-z]+%.*)$/iu.exec(s);
  if (inside0) [, s, at] = inside0;
  const here = at ? places.address(at) : "";
  if (at && (!here || places.secret.test(here))) return "";
  if (at && !fs.existsSync(here)) return missing(here);
  const within = s.match(/^(find|findstr|grep|search|where)\s+(.+?)\s+(?:in|under)\s+(.+)$/iu) || s.match(/^(find|findstr|grep|search)\s+(.+?)\s+((?:[a-z]:[\\/]|%[a-z]+%).*)$/iu),
    to = within && places.address(within[3]);
  try {
    if (within && to && !places.secret.test(to)) {
      const want = within[2].replace(/^["'\s]+|["'\s]+$/gu, "").replace(/^\/[a-z]+\s+/iu, "");
      if (!fs.existsSync(to)) return missing(to);
      return want.length < 2 ? "" : /^(?:find|where)$/iu.test(within[1]) ? await named(want, to) : await inside(want, to);
    }
    const file = s.match(/^(?:type|cat|more|read)\s+(.+?)(?:\s+(\d{1,6}))?$/iu),
      which = file && (places.address(file[1]) || (here && places.address(path.join(here, file[1].replace(/^"|"$/gu, "")))));
    if (which) {
      if (places.secret.test(which)) return "This file holds secrets and is not read.";
      if (!fs.existsSync(which)) return missing(which);
      if (fs.statSync(which).isDirectory()) return folder(which);
      return places.text.test(which) ? lines(which, +file[2] || 1) : `${which} is no text file. Open it with open.`;
    }
    const dir = s.match(/^(?:dir|ls|tree)\b\s*(.*)$/iu);
    if (dir && !dir[1].includes("|")) {
      const plain = dir[1].replace(/(?:^|\s)[/-][a-z:-]+/giu, " ").trim().replace(/^"|"$/gu, ""),
        star = /[*?]/u.test(plain) ? path.basename(plain) : "",
        aim = star ? path.dirname(plain) : plain,
        there = places.address(aim) || (here && places.address(path.join(here, aim === "." ? "" : aim))) || (!aim ? here || process.env.USERPROFILE : "");
      if (!there) return "";
      if (places.secret.test(there)) return "This folder holds secrets and is not read.";
      // "dir D:/work 46" goes on where the list was cut off.
      const on = !fs.existsSync(there) && /^(.*\S)\s+(\d{1,5})$/u.exec(there);
      if (on && fs.existsSync(on[1])) return folder(on[1], star, +on[2]);
      if (!fs.existsSync(there)) return missing(there);
      return fs.statSync(there).isDirectory() ? folder(there, star) : `${there} is a file of ${size(fs.statSync(there).size)}, changed ${day(fs.statSync(there).mtime)}.`;
    }
    const c = places.command(s, at);
    if (!c || c.parts.some((x) => elsewhere.has(x.name))) return "";
    const [head, ...tails] = c.parts;
    if (head.name === "ver") return require("node:os").version() + " " + require("node:os").release();
    if (head.name === "path") return String(process.env.PATH || process.env.Path || "").split(";").filter(Boolean).join("\n");
    if (["dir", "tree", "type", "more", "cd", "vol", "date", "time", "assoc", "find", "findstr", "sort"].includes(head.name)) return "";
    const exe = own.has(head.name) ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", head.name + ".exe") : lies(head.name);
    if (!exe) return `There is no program ${head.name}.exe on this PC's PATH${["npm", "code", "yarn", "pnpm"].includes(head.name) ? ", at most a script of that name" : ""}.`;
    if (head.name === "tasklist" && picks(head.args)) {
      const list = await running(),
        wanted = picks(head.args);
      if (/^"[^"]+","\d+"/mu.test(list)) {
        if (!head.args.length && !tails.length) return programs(list);
        const word = tails.map((t) => t.args.map((x) => x.replace(/^[/-]c:/iu, "")).filter((x) => !/^[/-][a-z]{1,2}(?::|$)/iu.test(x)).join(" ").toLowerCase()).filter(Boolean);
        const rows = [...list.matchAll(/^"([^"]+)","(\d+)","[^"]*","\d*","([^"]+)"/gmu)].filter((m) => wanted(m[1], m[2])).map((m) => `${m[1]} PID ${m[2]}, ${size(parseInt(m[3], 10) * 1024)}`);
        return rows.filter((r) => word.every((w) => r.toLowerCase().includes(w))).join("\n") || "No such program is running.";
      }
    }
    const args = head.args.map((x) => places.expand(x)),
      safe = head.name === "git" ? ["--no-pager", "-c", "core.fsmonitor=false", "-c", "log.showSignature=false", ...args.slice(0, 1), ...(/^(?:diff|show|log)$/iu.test(args[0] || "") ? ["--no-ext-diff", "--no-textconv"] : []), ...args.slice(1)] : args;
    let out = await run(exe, safe, c.folder || process.env.USERPROFILE);
    for (const t of tails) {
      const word = t.args.map((x) => x.replace(/^[/-]c:/iu, "")).filter((x) => !/^[/-][a-z]{1,2}(?::|$)/iu.test(x)).join(" ").toLowerCase();
      if (word && /^find/u.test(t.name)) out = out.split("\n").filter((l) => l.toLowerCase().includes(word)).join("\n") || "No such line.";
    }
    return out.replace(/\n{3,}/gu, "\n\n").trim();
  } catch (e) {
    return e?.code === "EPERM" || e?.code === "EACCES" ? "Windows does not allow reading this." : "This could not be read.";
  }
}
// Not there: how far the address is right, and what is there instead.
function missing(at) {
  let up = path.dirname(at),
    part = path.basename(at);
  while (up.length > 3 && !fs.existsSync(up)) [up, part] = [path.dirname(up), path.basename(up)];
  let names = [];
  try {
    names = fs.readdirSync(up).filter((n) => !places.secret.test(path.join(up, n)));
  } catch {}
  const key = fold(part),
    mine = pairs(key);
  const close = names
    .map((n) => [n, fold(n).includes(key) || key.includes(fold(n)) ? 9 : [...pairs(fold(n))].filter((x) => mine.has(x)).length / (mine.size || 1)])
    .filter(([, k]) => k > 0.34)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([n]) => n);
  return `${at} does not exist. ${up} does${close.length ? ", and in it: " + close.join(", ") : names.length ? ", and in it: " + names.slice(0, 20).join(", ") : ""}.`;
}
const short = (s) => (s.length > LONG ? s.slice(0, LONG).replace(/\n[^\n]*$/u, "") + "\n… cut off, ask narrower for the rest" : s);
// Words read on this PC that are about to go into a web page or to another assistant. Fine when the person said so.
const handsOn = (goal) => /붙여|보내|올려|올리|전송|전달|공유|복사|물어|질문|써\s*(?:줘|넣)|적어|입력|넣어|등록|제출|\b(?:paste|send|post|share|ask|submit)\b/iu.test(goal || "");
function leaks(p, typed) {
  if (!p.looks?.length || handsOn(p.context?.goal)) return false;
  const flat = (s) => String(s).replace(/\s+/gu, " "),
    t = flat(typed);
  if (t.length < 24) return false;
  const found = flat(p.looks.map((l) => l.found).join(" "));
  for (let i = 0; i + 24 <= t.length; i += 6) if (found.includes(t.slice(i, i + 24))) return true;
  return false;
}
// What was read so far in this request, as much of it in full as has room.
const whole = (list, most = KEPT) => {
  let room = most,
    from = list.length;
  while (from > 0 && (room -= list[from - 1].found.length) >= 0) from--;
  return Math.min(from, list.length - 1);
};
// Of an older answer the head stays, and every entry that holds a word of the request.
function gist(found, goal) {
  const words = [...new Set((String(goal || "").toLowerCase().match(/\d+(?:\.\d+)+|[\p{L}\d]{2,}/gu) || []).map((w) => (/^[가-힣]{3,}$/u.test(w) ? w.slice(0, -1) : w)))],
    [head, ...rest] = found.split("\n"),
    hits = rest.join("\n").split(/\n| \| /u).filter((x) => words.some((w) => x.toLowerCase().includes(w)));
  let out = head.slice(0, 120);
  for (const x of hits) if (out.length + x.length < 420) out += " | " + x.trim();
  return out + " …";
}
function shown(list, goal = "", most = KEPT) {
  const from = whole(list, most);
  return list.map((o, i) => ({ asked: o.asked, found: i >= from ? o.found : gist(o.found, goal) }));
}
const same = (a) => a.toLowerCase().replace(/[\s"']+/gu, " ").replaceAll("\\", "/").trim();
// Asked before? 2: and it can still be read. 1: only its name is left, so it is shown once more.
function before(list, what, most = KEPT) {
  const at = list.findLastIndex((l) => same(l.asked) === same(what));
  return at < 0 ? 0 : at >= whole(list, most) ? 2 : 1;
}
// "dir D:/a | type D:/a/README.md" are two questions, "tasklist | findstr sky" is one.
function apart(what) {
  const out = [];
  for (const one of String(what).split(/\s*(?:\||&&|;|\n)\s*/u).filter(Boolean)) {
    const own = /^(?:dir|ls|type|cat|read|tree|git|tasklist|ipconfig|netstat|nvidia-smi|where|systeminfo)\b/iu.test(one) || /^(?:find|findstr|grep|search)\s.+\s(?:in|under)\s+(?:[a-z]:|%)/iu.test(one);
    if (own || !out.length) out.push(one);
    else out[out.length - 1] += " | " + one;
  }
  // The folder named at the very end counts for every part that names none.
  const there = / in ((?:[a-z]:[\\/]|%).*)$/iu.exec(out.at(-1) || "")?.[1];
  return out.slice(0, 5).map((one) => (there && !/(?:^|[\s"])(?:[a-z]:[\\/]|%[a-z]+%)/iu.test(one) ? one + " in " + there : one));
}
module.exports = { KEPT, BRIEF, look, shown, before, apart, short, leaks, missing, folder, lines, named, inside, masked, PER_STEP, IN_ALL };
