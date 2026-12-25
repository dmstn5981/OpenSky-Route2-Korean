// Changed here: a folder, a file or a page of the settings by its very address, and one
// console command that only reads. Both the connector and the app check with these
// same rules, so nothing that a page or a picture says can start anything else.
const fs = require("node:fs");
const { win32: path } = require("node:path");
const { spawn } = require("node:child_process");

// Keys, passwords, sign-ins of browsers and mail. Not listed, not read, not opened.
const secret =
  /(?:^|[\\/])(?:\.env(?:\.[^\\/]*)?|\.ssh|\.gnupg|\.aws|\.azure|\.kube|\.docker|secrets?|credentials?(?:\.[^\\/]*)?|id_(?:rsa|dsa|ecdsa|ed25519)[^\\/]*|login data[^\\/]*|cookies(?:-journal)?|web data[^\\/]*|local state|key[34]\.db|logins\.json|\.netrc|_netrc|\.npmrc|\.pypirc|\.git-credentials|wallet\.dat|ntuser\.dat[^\\/]*|protect|vault)(?:[\\/]|$)|\.(?:key|pem|pfx|p12|ppk|kdbx?|jks|keystore|gpg|ovpn|wallet|pst|ost)$|(?:password|passwd|passwort|비밀\s*번호|비번|암호|api[-_ ]?key|access[-_ ]?token|private[-_ ]?key|secret|credential)[^\\/]*\.[a-z0-9]{2,5}$|opensky-route2[^\\/]*[\\/](?:profile|secret)(?:[\\/]|$)/i;
const text =
  /\.(?:txt|md|markdown|log|csv|tsv|json|jsonc|json5|jsonl|ya?ml|toml|ini|cfg|conf|config|properties|xml|xsd|xaml|srt|vtt|ass|js|cjs|mjs|jsx|ts|tsx|mts|cts|vue|svelte|astro|css|scss|sass|less|py|pyw|pyi|ipynb|java|kt|kts|gradle|scala|groovy|c|h|cc|cpp|cxx|hpp|hh|cu|cl|cs|csproj|sln|vb|fs|go|rs|rb|php|pl|lua|r|jl|swift|m|mm|dart|ex|exs|erl|hs|clj|sql|graphql|proto|sh|bash|zsh|fish|bat|cmd|ps1|psm1|psd1|vbs|ahk|reg|cmake|mk|make|dockerfile|tf|hcl|tex|rst|diff|patch|gitignore|gitattributes|editorconfig|lock)$|(?:^|\\)(?:dockerfile|makefile|cmakelists\.txt|readme|license|licence|copying|changelog|procfile|gemfile|rakefile|\.gitignore|\.gitattributes|\.editorconfig|\.prettierrc|\.eslintrc)$/i;
const shown =
  /\.(?:pdf|html?|png|jpe?g|gif|webp|bmp|svg|ico|tiff?|heic|avif|mp4|mkv|webm|mov|avi|m4v|mp3|wav|flac|m4a|ogg|docx?|xlsx?|pptx?|hwpx?|odt|ods|odp|rtf|epub)$/i;
const variables = {
  userprofile: 1, appdata: 1, localappdata: 1, temp: 1, tmp: 1, programfiles: 1, "programfiles(x86)": 1,
  programdata: 1, systemroot: 1, windir: 1, public: 1, systemdrive: 1, onedrive: 1,
};
const expand = (s, env = process.env) => {
  const names = Object.fromEntries(Object.entries(env).map(([k, v]) => [k.toLowerCase(), v]));
  return s
    .replace(/%([^%\s]{1,30})%/g, (all, k) => (variables[k.toLowerCase()] && names[k.toLowerCase()]) || all)
    .replace(/^~(?=$|[\\/])/, names.userprofile || "~");
};
// The plain address on a disk of this computer, or "". No network, no devices.
function address(value, env) {
  if (typeof value !== "string" || value.length > 260) return "";
  const s = expand(value.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim(), env).replaceAll("/", "\\");
  if (!/^[a-z]:(?:\\|$)/i.test(s) || /[<>|"?*\p{Cc}\p{Cf}]/u.test(s) || s.indexOf(":", 2) >= 0 || s.startsWith("\\\\")) return "";
  const out = path.normalize(s.length === 2 ? s + "\\" : s);
  const plain = out.length > 3 ? out.replace(/\\+$/, "") : out;
  return plain[0].toUpperCase() + plain.slice(1);
}
const pages = /^ms-settings:[a-z0-9-]{0,60}$/i;
const shells = /^shell:(?:startup|common startup|downloads|desktop|personal|my pictures|my video|my music|recyclebinfolder|appdata|local appdata|sendto|fonts|programs|mycomputerfolder|controlpanelfolder)$/i;
// What a console may be asked. Everything here reads and nothing changes.
const flags = (...list) => (a) => a.every((x) => list.includes(x.toLowerCase()));
const switches = (a) => a.every((x) => /^[/-][a-z0-9:-]{1,20}$/i.test(x) || file(x));
const file = (x) => !/^[/-]/.test(x);
const host = (x) => /^[a-z0-9][a-z0-9.:-]{0,120}$/i.test(x);
const version = flags("--version", "-version", "-v", "-V", "version", "--info");
const reads = {
  dir: switches, tree: switches, cd: (a) => a.length <= 1 || (a.length === 2 && /^\/d$/i.test(a[0])),
  type: (a) => a.length === 1 && file(a[0]), more: (a) => a.length <= 1,
  where: switches, ver: flags(), vol: (a) => a.length <= 1, hostname: flags(), whoami: flags("/user", "/groups"), path: flags(),
  date: flags("/t"), time: flags("/t"), assoc: (a) => a.length <= 1 && !/=/.test(a.join("")),
  systeminfo: flags(), tasklist: (a) => switches(a) && !a.some((x) => /^\/[sup]$/i.test(x)), driverquery: flags("/v"), getmac: flags("/v"),
  ipconfig: flags("/all", "/displaydns"), netstat: (a) => a.length <= 1 && a.every((x) => /^-[abefnoqrst]{1,6}$/i.test(x)), arp: flags("-a"), route: flags("print"),
  ping: (a) => (a.length === 1 && host(a[0])) || (a.length === 3 && a.some((x, i) => x.toLowerCase() === "-n" && /^\d$/.test(a[i + 1] || "")) && a.some(host)),
  tracert: (a) => a.length === 1 && host(a[0]), nslookup: (a) => a.length === 1 && host(a[0]),
  findstr: (a) => a.length > 0 && !a.some((x) => /^\/[gfd]:/i.test(x)), find: (a) => a.length > 0, sort: flags("/r"),
  "nvidia-smi": flags("-l", "-L", "-q"), powercfg: flags("/l", "/list", "/a", "/getactivescheme"),
  schtasks: (a) => /^\/query$/i.test(a[0] || "") && !a.some((x) => /^\/[sup]$/i.test(x)), sc: (a) => /^(?:query|qc)$/i.test(a[0] || "") && a.length <= 2,
  git: (a) => {
    const [verb, ...rest] = a.map((x) => x.toLowerCase());
    if (rest.some((x) => /^--(?:output|ext-diff|textconv|exec|upload-pack|receive-pack|open-files-in-pager)|^-o/.test(x))) return false;
    if (["status", "log", "diff", "show", "blame", "ls-files", "describe", "rev-parse", "shortlog"].includes(verb)) return true;
    if (verb === "branch") return rest.every((x) => ["-a", "-r", "-v", "-vv", "--list", "--all"].includes(x));
    if (verb === "remote") return rest.every((x) => x === "-v");
    if (verb === "tag" || verb === "stash") return rest.every((x) => ["-l", "--list", "list"].includes(x)) && (verb === "tag" || rest.length === 1);
    return verb === "--version" && !rest.length;
  },
  npm: (a) => version(a) || (/^(?:ls|list)$/i.test(a[0] || "") && a.slice(1).every((x) => /^(?:-g|--depth=\d|--all)$/.test(x))),
  pip: (a) => version(a) || /^(?:list|freeze)$/i.test(a.join(" ")) || (a[0] === "show" && a.length === 2 && host(a[1])),
  docker: (a) => version(a) || /^(?:ps|ps -a|images)$/i.test(a.join(" ")), ollama: (a) => version(a) || /^(?:list|ps)$/i.test(a.join(" ")),
};
for (const name of ["node", "python", "py", "java", "dotnet", "ffmpeg", "ffprobe", "gcc", "g++", "clang", "cmake", "cargo", "rustc", "go", "deno", "bun", "yarn", "pnpm", "code", "php", "ruby", "perl", "nvcc", "cl", "make", "rg"]) reads[name] ??= version;
// The settings of a project can name programs that git starts by itself. Then it is not asked there.
function startsOthers(folder) {
  for (let at = folder; ; at = path.dirname(at)) {
    try {
      const own = fs.readFileSync(path.join(at, ".git", "config"), "utf8");
      return /^\s*(?:clean|smudge|process|textconv|command|program|fsmonitor|pager|editor|external|sshcommand|hookspath|path)\s*=/im.test(own);
    } catch {}
    if (path.dirname(at) === at) return false;
  }
}
// One command, taken apart. "" or null means that it isn't one of these.
function command(value, folder = "") {
  if (typeof value !== "string") return null;
  const line = value.trim().replace(/\s+/g, " ");
  if (!line || line.length > 240 || /[<>&^`;(){}$!\p{Cc}\p{Cf}]/u.test(line.replace(/%programfiles\(x86\)%/gi, ""))) return null;
  if (/%/.test(line.replace(/%([^%\s]{1,30})%/g, (all, k) => (variables[k.toLowerCase()] ? "" : all)))) return null;
  if ((line.match(/"/g) || []).length % 2) return null;
  const where = folder ? address(folder) : "";
  if (folder && !where) return null;
  const parts = line.split("|").map((x) => x.trim());
  const taken = [];
  for (const [i, part] of parts.entries()) {
    const [first, ...args] = (part.match(/"[^"]*"|[^\s"]+/g) || []).map((x) => x.replace(/^"|"$/g, ""));
    const name = String(first || "").toLowerCase().replace(/\.exe$/, "");
    if (!name || !/^[a-z0-9+-]+$/.test(name)) return null;
    if (i && !["find", "findstr", "sort", "more"].includes(name)) return null;
    if (args.some((x) => /^\\\\|^\/\//.test(x) || secret.test(expand(x)))) return null;
    if (!Object.hasOwn(reads, name) || !reads[name](args)) return null;
    if (name === "git" && where && startsOthers(where)) return null;
    taken.push({ name, args });
  }
  if (where && (secret.test(where) || where.includes("%"))) return null;
  return { line, folder: where, parts: taken };
}
// A site by its own name, or a search of the whole web. Nothing else of an address is taken: no sign-in, no port and no
// parts behind a question mark, which could carry something out of this computer.
const site = /^(?:https?:\/\/)?((?:[\p{L}\d](?:[\p{L}\d-]{0,40}[\p{L}\d])?\.){1,3}\p{L}{2,14})(\/[\p{L}\d._~/-]{0,60})?$/iu;
const FIND = "https://www.google.com/search?q=";
const web = (value) => {
  const s = String(value).trim();
  if (/^web\s+\S/iu.test(s)) {
    const words = s.slice(4).replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/gu, " ").trim();
    return words && words.length <= 120 ? { kind: "web", to: FIND + encodeURIComponent(words), name: words } : null;
  }
  const m = /^https?:\/\//iu.test(s) && site.exec(s);
  if (!m || m[2]?.includes("//") || /\.(?:exe|bat|cmd|ps1|vbs|msi|scr|lnk|dll|js|jar|zip|hta|reg)$/iu.test(m[2] || m[1])) return null;
  return { kind: "web", to: "https://" + m[1].toLowerCase() + (m[2] || "/"), name: m[1].toLowerCase() };
};
// What stands behind “open”: { kind: "folder" | "text" | "file" | "page" | "console", … } or null.
function parse(value) {
  if (typeof value !== "string") return null;
  const s = value.trim();
  if (/^(?:https?:\/\/|web\s)/iu.test(s)) return web(s);
  if (pages.test(s) || shells.test(s)) return { kind: "page", to: s };
  if (/^console(?:\s|$)/i.test(s)) {
    // "console", "console in D:/work", "console git status in D:/work"
    const there = /\s+in\s+([a-z]:[\\/].*|%[a-z]+%.*)$/i.exec(s),
      at = there?.[1],
      line = s.slice(7, there?.index).trim();
    if (!line) {
      const folder = at ? address(at) : "";
      return at && (!folder || secret.test(folder) || folder.includes("%")) ? null : { kind: "console", line: "", folder, parts: [] };
    }
    const c = command(line, at || "");
    // A sign between two commands would be read twice inside of quotation marks.
    return c && !(line.includes("|") && line.includes('"')) ? { ...c, kind: "console" } : null;
  }
  const to = address(s);
  if (!to || secret.test(to)) return null;
  let stat;
  try {
    stat = fs.statSync(to);
  } catch {
    return null;
  }
  if (stat.isDirectory()) return { kind: "folder", to };
  if (!stat.isFile()) return null;
  if (text.test(to)) return { kind: "text", to };
  return shown.test(to) ? { kind: "file", to } : null;
}
const is = (value) => typeof value === "string" && /^(?:[a-z]:(?:[\\/]|$)|%[a-z]+%|~[\\/]|ms-settings:|shell:|https?:\/\/|web\s|console(?:\s|$))/i.test(value.trim());
const said = (value) => {
  const p = parse(value);
  return !p ? "" : p.kind === "console" ? "cmd" : p.kind === "page" ? p.to : p.kind === "web" ? p.name : path.basename(p.to) || p.to;
};
const root = () => process.env.SystemRoot || "C:\\Windows";
async function open(value, run = spawn) {
  const p = parse(value);
  if (!p) throw Error("Unsupported app");
  const system = path.join(root(), "System32");
  const [exe, args, raw] =
    p.kind === "text"
      ? [path.join(system, "notepad.exe"), [p.to]]
      : p.kind === "console"
        ? // A window of its own. It stays open, so that the answer can be read.
          [path.join(system, "cmd.exe"), [`/d /s /c "start "OpenSky" /d "${p.folder || process.env.USERPROFILE || "C:\\"}" "${path.join(system, "cmd.exe")}" /d /s /k${p.line ? ` "${p.line}"` : ""}"`], true]
        : [path.join(root(), "explorer.exe"), [p.kind === "page" ? p.to : `"${p.to}"`], true];
  const child = run(exe, args, {
    detached: true,
    stdio: "ignore",
    shell: false,
    windowsHide: p.kind === "console",
    ...(raw && { windowsVerbatimArguments: true }),
    // A program that lies in the folder itself is not taken for one of Windows.
    ...(p.kind === "console" && { env: { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" } }),
  });
  await new Promise((resolve, reject) => {
    child.once("error", () => reject(Error("Could not open it.")));
    child.once("spawn", resolve);
  });
  child.unref();
}
module.exports = { parse, is, open, said, address, command, expand, secret, text, shown };
