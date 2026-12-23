"use strict";
// Optional OCR of the same JPEG. One in-flight image, no desktop access, files,
// network connection, retry, permanent cache or out-of-band control requests.
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const path = require("node:path"),
  fs = require("node:fs");
const exe = path.join(__dirname, "ReadPixels.exe");
function hints(text) {
  return text
    .normalize("NFC")
    .split(/\r?\n/u)
    .map((line) => line.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, " ").trim())
    .filter(
      (line) =>
        (/[가-힣]/u.test(line) ||
          /^(?=.{1,55}$)[\d.,:+/%~ \-–]+(?:\s?(?:kWh|GB|MB|kg|km|cm|min|ms|[hmgw]|°C))?$/iu.test(
            line,
          )) &&
        line.length <= 160 &&
        !/(?:비밀\s*번호|인증\s*(?:번호|코드)|OTP|password|api\s*key|bearer|token|주민\s*번호|계좌\s*번호)|(?:^|\D)\d{6,8}(?:\D|$)/iu.test(
          line,
        ) &&
        !/@|https?:\/\/|(?:\d[- ]?){9}|[A-Za-z\d_+/-]{22}/iu.test(line),
    )
    .slice(0, 24)
    .join("\n")
    .slice(0, 480);
}
// Lines with these are never kept, not even to find a place on this computer.
const secret =
  /@|https?:\/\/|(?:\d[- ]?){9}|[A-Za-z\d_+/-]{22}|(?:^|\D)\d{6,8}(?:\D|$)|비밀\s*번호|인증\s*(?:번호|코드)|주민\s*번호|계좌\s*번호|OTP|password|api\s*key|bearer|token|private|secret|access key|credential/iu;
// Left edge and width of every word in a line, in the units of the line.
function wordsOf(text, spans) {
  const out = [];
  let from = 0;
  for (const span of (spans || "").split(",")) {
    const m = /^(\d{1,3}):(\d{1,5}):(\d{1,5})$/u.exec(span);
    if (!m) return [];
    const v = text.slice(from, from + Number(m[1]));
    from += Number(m[1]) + 1;
    if (v) out.push({ v, l: Number(m[2]) / 10, w: Number(m[3]) / 10 });
  }
  return out;
}
function placements(raw, bounds = false) {
  const targets = [],
    items = [],
    lines = [];
  for (const row of raw.split(/\r?\n/)) {
    const match = /^(\d{1,3}) (\d{1,3}) (\d{1,3}) (\d{1,3}) (.+)$/u.exec(row);
    if (!match) continue;
    const [x, y, w, h] = match.slice(1, 5).map(Number);
    if (
      !w ||
      !h ||
      !x ||
      !y ||
      x - w / 2 < -2 ||
      x + w / 2 > 1002 ||
      y - h / 2 < -2 ||
      y + h / 2 > 1002
    )
      continue;
    if (bounds && !/^[01] /.test(match[5])) continue;
    const framed = !bounds || match[5].startsWith("1 ");
    const [text, spans] = (bounds ? match[5].slice(2) : match[5]).split("\t");
    const v = text
      .normalize("NFC")
      .replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, " ")
      .trim();
    if (v && !secret.test(v))
      lines.push({ x, y, w, h, v, framed, words: wordsOf(text, spans) });
    if (
      !v ||
      (!hints(v) &&
        !(
          /^[A-Za-z][A-Za-z\d .-]{1,27}$/u.test(v) &&
          /[A-Za-z ]{3}/.test(v) &&
          !/(?:password|token|private|secret|access key|otp|credential|[a-z\d]{16})/iu.test(
            v,
          )
        ))
    )
      continue;
    items.push({ x, y, w, h, v, framed });
  }
  items.sort((a, b) => (Math.abs(a.y - b.y) < 6 ? a.x - b.x : a.y - b.y));
  const words = items
    .slice(0, 32)
    .map((t) => t.v)
    .join("\n")
    .slice(0, 560);
  const rank = (t) =>
    (t.y >= 90 && t.y <= 930 ? 3 : 0) +
    (t.x > 160 ? 2 : 0) +
    (t.w < 99 ? 1 : 0);
  for (const { x, y, v } of items
    .filter(
      (t) =>
        t.framed &&
        t.v.length <= 18 &&
        t.w <= 225 &&
        t.h <= 85 &&
        /[가-힣A-Za-z]/u.test(t.v),
    )
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, 16))
    targets.push([v, x, y]);
  const body = items.filter((t) => t.x > 125 && t.y >= 85 && t.y <= 942);
  const headings = body
    .filter((t) => t.v.length < 48)
    .sort((a, b) => b.h - a.h || a.y - b.y)
    .slice(0, 2);
  const values = body.filter((t) => /\d/.test(t.v));
  const focus = [
    ...new Set(
      [...headings, ...values, ...body.slice(0, 5), ...body.slice(-2)].map(
        (t) => t.v,
      ),
    ),
  ]
    .join("\n")
    .slice(0, 460);
  const rows = bounds ? require("./rows.cjs").groupRows(items, targets) : [];
  // Every line that was read, with its box. Only used to check a chosen point
  // against the words the model named, never sent to it.
  return { words, targets, focus, rows, items: lines };
}
function reader(env, layout = false, scale = 150) {
  const binary = layout ? path.join(__dirname, "ReadControls.exe") : exe;
  const hash = require("./local.cjs").built(path.basename(binary));
  if (
    !Number.isInteger(scale) ||
    scale < 100 ||
    scale > 200 ||
    createHash("sha256").update(fs.readFileSync(binary)).digest("hex") !== hash
  )
    throw Error("reader");
  let child,
    pending,
    closed = false;
  function end() {
    const p = child;
    child = undefined;
    pending?.resolve("");
    pending = undefined;
    if (p && p.exitCode === null && !p.killed) p.kill();
  }
  function attach() {
    const p = spawn(binary, layout ? [String(scale)] : [], {
      env,
      cwd: __dirname,
      windowsHide: true,
      shell: false,
      stdio: ["pipe", "pipe", "ignore"],
    });
    child = p;
    let buffer = "";
    const failed = () => {
      if (p === child) end();
    };
    p.on("error", failed);
    p.on("exit", failed);
    p.stdin.on("error", failed);
    p.stdout.on("error", failed);
    p.stdout.setEncoding("ascii");
    p.stdout.on("data", (s) => {
      if (p !== child) return;
      buffer += s;
      if (buffer.length > 65000 || !pending) return failed();
      if (!buffer.includes("\n")) return;
      if (!/^[A-Za-z0-9+/]*={0,2}\r?\n$/u.test(buffer)) return failed();
      const clean = (layout ? (s) => placements(s, true) : hints)(
        Buffer.from(buffer.trim(), "base64").toString("utf8"),
      );
      buffer = "";
      pending.resolve(clean);
    });
  }
  async function readWords(url, signal) {
    signal.throwIfAborted();
    if (
      closed ||
      pending ||
      !url.startsWith("data:image/jpeg;base64,") ||
      url.length > 5500000
    )
      return "";
    if (!child) attach();
    return new Promise((resolve) => {
      const t = setTimeout(end, 480);
      const expire = () => end();
      pending = {
        resolve: (value) => {
          pending = undefined;
          clearTimeout(t);
          signal.removeEventListener("abort", expire);
          resolve(value);
        },
      };
      signal.addEventListener("abort", expire, { once: true });
      child.stdin.write(url.slice(23) + "\n", "ascii");
    });
  }
  return {
    readWords,
    close() {
      closed = true;
      end();
    },
  };
}
const layoutReader = (env, scale) => reader(env, true, scale);
module.exports = { reader, hints, layoutReader, placements, secret };
