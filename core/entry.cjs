"use strict";
// Text the model wants to type. Ordinary words pass, whatever they contain.
// Only what a computer could run, or an address with more than a site name, is
// held back, and the model is told why so that it can take another way.
// A plain site name is as ordinary as a search word, for any site. A longer
// address can carry data or start something, so the page is used instead.
const host =
  /^(?:https?:\/\/)?(?:[\p{L}\d](?:[\p{L}\d-]{0,40}[\p{L}\d])?\.){1,3}\p{L}{2,14}\/?$/iu;
const address = [
  /[a-z][a-z0-9+.-]*:\/\//iu,
  /(?:[\p{L}\d-]+\.)+[a-z]{2,14}(?::\d+|\/\S|\?\S)/iu,
  /(?:^|[^\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])/u,
  /(?:^|[^a-z\d])localhost(?![a-z])/iu,
];
const shells =
  "powershell|pwsh|cmd|bash|sh|zsh|wsl|curl|wget|regedit|reg|runas|mshta|wscript|cscript|rundll32|regsvr32|msiexec|certutil|bitsadmin|schtasks|taskkill|shutdown|sudo|python|py|node|npm|npx|explorer|iex";
const command = [
  // A program name with an option, or alone where a search would launch it.
  new RegExp(
    "(?:^|[\\s&|;(])(?:" + shells + ")(?:\\.exe)?(?:\\s+[-/]|\\s*$)",
    "iu",
  ),
  /^\s*[a-z][\w.-]*(?:\s+[\w.:-]+)*\s+(?:--?[a-z]|\/[a-z](?![a-z]))/iu,
  /[\p{L}\d_-]\.(?:exe|bat|cmd|ps1|psm1|vbs|vbe|wsf|msi|msc|scr|cpl|hta|reg|lnk|dll|sh|py|js(?=\s+-)|jar)(?![\p{L}\d])/iu,
  // word:something opens a program or a script. A time such as 10:30 does not.
  /(?:^|[^\p{L}\d])[a-z][a-z0-9+.-]*:(?=\S)/iu,
  /[\\\x60]|\$[({a-z_]|%[a-z_()\d]+%|&&|\|\||>>|<\(/iu,
  /;\s*[a-z]|\|\s*[a-z][\w.-]+/iu,
  />\s*\S*(?:[\\/]|\.[a-z])/iu,
  /<\s*[/!a-z]/iu,
  // A leading sign starts a formula, an option, a path or a mention.
  /^\s*(?:[-=+@!/]|#(?![\p{L}\d])|\.{1,2}\/|~\/)/u,
];
function risk(text) {
  const s = text.normalize("NFKC").trim();
  if (host.test(s) && !command[2].test(s)) return "";
  if (address.some((rx) => rx.test(s))) return "address";
  return command.some((rx) => rx.test(s)) ? "command" : "";
}
// The address of a search, written out by the model: the words it searches for. They are typed as words, the address never is.
const ENGINES = /^(?:google|naver|daum|bing|duckduckgo)$/iu;
function searched(v) {
  const m = /^(?:https?:\/\/)?(?:[\w-]+\.)*?([\w-]+)\.(?:com|net|org|io|co\.kr|kr|co\.jp|jp)\/[^?#\s]*search[^?#\s]*\?(?:[^#\s]*&)?(?:q|query|keyword|search_query)=([^&#\s]+)/iu.exec(String(v || "").trim());
  if (!m) return "";
  try {
    const words = decodeURIComponent(m[2].replace(/\+/gu, " ")).replace(/\s+/gu, " ").trim();
    return words ? (ENGINES.test(m[1]) ? words : m[1] + " " + words) : "";
  } catch {
    return "";
  }
}
module.exports = { risk, searched };
