"use strict";
// What is known by heart, what this PC is asked directly, and what may be opened by its address.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const know = require("../core/know.cjs"), local = require("../core/local.cjs"), places = require("../keyboard0914/app/places.js");
const { parse, requestFor, instruction, Fault } = require("../core/decision.cjs");
const windows = require("../core/windows.cjs"), finish = require("../core/finish.cjs"), { computer } = require("../core/computer.cjs");
const code = (f) => { try { f(); return ""; } catch (e) { assert(e instanceof Fault, String(e)); return e.code; } };
const root = fs.mkdtempSync(path.join(os.tmpdir(), "sky-knows-")), at = (...x) => path.join(root, ...x), put = (f, t) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), t); }, web = (s) => s.replaceAll("\\", "/");
put("모래시계/README.md", "# 모래시계\n"); put("모래시계/package.json", '{"main":"src/run.js"}'); put("모래시계/src/run.js", "const a = 1;\n// 다 떨어짐\n"); put("모래시계/.env", "API_KEY=abcdef123456\n"); put("모래시계/config.ini", "password = hunter2hunter2\nport = 80\n"); put("모래시계/id_rsa", "x"); put("모래시계/node_modules/deep/모래시계.js", "1"); put("실행.bat", "del x");
for (let i = 0; i < 260; i++) put(`많음/폴더${String(i).padStart(3, "0")}-이름이조금긴폴더/x.txt`, "");
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

test("the dictionary can be read, and only words of the request bring an entry", () => {
  const all = know.read(); assert(all.length > 50); for (const e of all) { assert(e.words.length && e.text.length > 20 && e.text.length < 700, e.words[0]); }
  const has = (goal, re) => assert(know.find(goal).some((t) => re.test(t)), goal), none = (goal) => assert.deepEqual(know.find(goal), [], goal);
  has("소리가 갑자기 안 나", /ms-settings:sound/); has("화면 글씨가 너무 작아", /ms-settings:display/); has("깃 상태 봐 줘", /git status/); has("3000번 포트 누가 써?", /netstat/); has("DB 연결 어디서 해?", /schema/);
  none("배송 알림 꺼 줘"); none("무선 키보드 제일 싼 거 찾아 줘"); none("돌려줄 날짜 하루 늦춰 줘"); none("고래 그림책 어디 있어?"); has("컴퓨터 시계가 안 맞아", /dateandtime/); has("엑셀 파일 어디에 저장됐어?", /find <part/); none("깃털 베개 주문해 줘"); none("feedback 남겨 줘"); none("테이블 예약해 줘"); none("맞춤 케이크 큰 걸로 주문해 줘"); none("");
  has("컴퓨터가 저절로 꺼져 버려", /powersleep/); has("화면이 자꾸 꺼진다", /powersleep/); has("파일 이름 한꺼번에 바꿔 줘", /./);
  assert(know.find("프로젝트 코드 깃 로그 폴더 열어 포트 오류").length <= know.MOST);
});
test("it says truly what it is, and may answer from what it knows", () => {
  assert.match(know.ABOUT, /Muse Glimmer 1\.5 30B/); assert.match(know.ABOUT, /not Claude, ChatGPT or Gemini/); assert.match(know.ABOUT, /0\.9\.14/); assert(instruction.includes(know.ABOUT)); assert.match(instruction, /answered AT ONCE/);
});
test.skip("entries stand in front of the picture, so they are read once for a request", () => {
  const p = { sent: [], url: "data:image/png;base64,AA==", canZoom: true, context: { thisComputer: "PC", goal: "소리가 안 나" } }, c = requestFor(p, "low").messages[1].content;
  assert.equal(c[1].type, "image_url"); assert.match(c[0].text, /ms-settings:sound/); assert.doesNotMatch(c[2].text, /ms-settings:sound/);
  const plain = requestFor({ ...p, context: { thisComputer: "PC", goal: "케이크 주문해 줘" } }, "low").messages; assert.equal(plain[1].content[0].type, "image_url"); assert.doesNotMatch(plain[1].content[1].text, /knowHow/);
  assert.match(plain[0].content, /\nthisComputer: PC$/);
});
test("a request that only wants a screen opened is told apart from one that goes on in it", () => {
  const { onlyOpens } = require("../core/finish.cjs");
  for (const g of ["헤드셋으로 소리가 안 나와. 소리 나오는 데 고르는 화면 띄워 줘.", "다운로드 폴더 열어 줘", "디 드라이브에 로컬에이아이 폴더 들어가 줘.", "디 드라이브에서 사진 폴더 열어 줘"]) assert(onlyOpens(g), g);
  for (const g of ["설정 열어서 헤드폰으로 바꿔 줘", "메모장 켜서 새 파일 열어 줘", "다운로드 폴더 열고 새 파일 열어 줘", "다크 모드 켜고 화면 밝게 해 줘", "소리 좀 줄여 줘", ""]) assert(!onlyOpens(g), g);
});
test("a folder and a file are read at once, keys and passwords never", async () => {
  const dir = await local.look("dir " + web(at("모래시계"))); assert.match(dir, /Begin with: .*README\.md/); assert.match(dir, /package\.json/); assert.doesNotMatch(dir, /\.env|id_rsa/);
  assert.match(await local.look("type " + web(at("모래시계/src/run.js"))), /2 \/\/ 다 떨어짐/); assert.match(await local.look("type src/run.js in " + web(at("모래시계"))), /const a/);
  assert.match(await local.look("type " + web(at("모래시계/.env"))), /secrets/); const ini = await local.look("type " + web(at("모래시계/config.ini"))); assert.match(ini, /port = 80/); assert.doesNotMatch(ini, /hunter2/);
  assert.match(await local.look("type " + web(at("모래시개"))), /does not exist.*모래시계/s);
});
test("something is found by a part of its name or by words inside, and generated folders are passed over", async () => {
  const found = await local.look("find 모래시계 in " + web(root)); assert.match(found, /모래시계\/$/m); assert.doesNotMatch(found, /node_modules\/deep/); assert.match(found, /src\\ \(run\.js\)/);
  assert.match(await local.look("findstr 다 떨어짐 in " + web(root)), /run\.js:2/); assert.match(await local.look("find 모래시개 in " + web(root)), /little like it: .*모래시계/);
});
test("a long folder is read in parts until its end", async () => {
  const seen = new Set(); let ask = "dir " + web(at("많음"));
  for (let i = 0; i < 20 && ask; i++) { const r = await local.look(ask); assert(r.length < 1950, String(r.length)); for (const m of r.matchAll(/폴더\d{3}/gu)) seen.add(m[0]); ask = /read on with: (dir .+)$/mu.exec(r)?.[1]; }
  assert.equal(seen.size, 260);
});
test("a way through menus may stand in an answer", () => {
  for (const t of ["설정 > 소리 화면이 열려 있어 출력 장치를 고를 수 있습니다.", "설정 > 시스템 > 디스플레이에서 배율을 바꿀 수 있습니다."]) assert.equal(parse(t).a, "result", t);
  for (const t of ["<div>소리 화면을 열었습니다.</div>", "소리 화면을 열겠습니다 > 다음", "> 소리 화면을 열었습니다."]) assert.throws(() => parse(t), undefined, t);
});
test("the running programs are told at once, all together, one by its number, or by a part of the name", async () => {
  const t = Date.now(); assert.match(await local.look("tasklist"), /node\.exe/); assert.match(await local.look(`tasklist /fi "PID eq ${process.pid}"`), new RegExp("^node\\.exe PID " + process.pid + ", ")); assert.match(await local.look("tasklist | findstr node"), /^node\.exe PID/m); assert.equal(await local.look('tasklist /fi "IMAGENAME eq gibtsnicht.exe"'), "No such program is running.");
  assert(Date.now() - t < 15000);
});
test("several questions in one, with one folder for all of them", () => {
  assert.deepEqual(local.apart("type README.md | type package.json | dir logs in D:/work"), ["type README.md in D:/work", "type package.json in D:/work", "dir logs in D:/work"]);
  assert.deepEqual(local.apart("dir D:/a | tasklist | findstr sky"), ["dir D:/a", "tasklist | findstr sky"]); assert.deepEqual(local.apart("netstat -ano | findstr :80"), ["netstat -ano | findstr :80"]);
  assert.equal(parse(JSON.stringify({ action: "look", text: Array(5).fill("type D:/a/" + "b".repeat(200) + ".md").join(" | "), effect: "none" })).a, "look");
});
test("what was read stays readable, and asking for it again shows it again", () => {
  const big = (n) => ({ asked: "type " + n, found: n + "\n" + "x".repeat(1800) }), list = [big("a"), big("b"), big("c"), big("d")], s = local.shown(list);
  assert(s[0].found.length < 200 && s[1].found.length < 200 && s[2].found.length > 1500 && s[3].found.length > 1500); assert.equal(local.before(list, "type a"), 1); assert.equal(local.before(list, "TYPE  d"), 2); assert.equal(local.before(list, "type e"), 0);
  assert(local.shown([{ asked: "1", found: "a" }, { asked: "2", found: "b" }, { asked: "3", found: "c" }, { asked: "4", found: "d" }]).every((o) => o.found.length === 1));
});
test("the words of PowerShell for the same question are understood, nothing else of it", async () => {
  assert.match(await local.look(`powershell -NoProfile -Command "Get-ChildItem -Path ${web(at("모래시계"))} | Select-Object -ExpandProperty Name"`), /README\.md/);
  assert.match(await local.look(`powershell -Command "Get-ChildItem -Path ${web(root)} -Recurse | Where-Object { $_.Name -like '*모래시계*' }"`), /모래시계\//);
  assert.equal(await local.look('powershell -Command "Remove-Item x"'), "");
});
test("a console command that changes, starts, joins or leaves this PC is none", () => {
  for (const c of ["tasklist", "ipconfig /all", "netstat -ano | findstr :3000", "git log --oneline -5", "git diff", "where python", "nvidia-smi", "systeminfo", "python --version", 'tasklist /fi "PID eq 12"', "schtasks /query", "sc query wuauserv"]) assert(places.command(c), c);
  for (const c of ["del a", "rmdir /s x", "format d:", "ipconfig /release", "ipconfig /flushdns", "git push", "git commit -m x", "git checkout .", "git -c core.pager=calc log", "git diff --output=x", "npm install", "npm start", "node a.js", "python a.py", "python -c 1", "powershell x", "cmd /c x", "dir & del x", "dir > x", "dir || x", "type a^", "type \\\\server\\x", "tasklist /s other", "curl x", "start x", "shutdown /s", "reg query HKLM", "schtasks /create", "sc stop x", "type .env", "type %SECRET%", "for x", "set", "find", "findstr /g:x y"]) assert.equal(places.command(c), null, c);
});
test("git is not asked where the project names programs that git would start", () => {
  put("repo/.git/config", "[core]\n\tbare = false\n"); assert(places.command("git status", at("repo"))); put("repo/.git/config", "[core]\n\tfsmonitor = calc.exe\n"); assert.equal(places.command("git status", at("repo")), null);
});
test("an address opens a folder, a text, a page of the settings or a reading console, never a program or a key", () => {
  const kind = (t) => places.parse(t)?.kind || "";
  assert.equal(kind(web(at("모래시계"))), "folder"); assert.equal(kind(at("모래시계/src/run.js")), "text"); assert.equal(kind("ms-settings:display"), "page"); assert.equal(kind("console"), "console"); assert.equal(kind("console ipconfig in " + web(root)), "console");
  for (const t of [at("실행.bat"), "C:/Windows/System32/cmd.exe", at("모래시계/.env"), at("없는것"), "\\\\server\\x", "console del x", 'console tasklist | findstr "a"', "https://a.b", "ms-settings:a b"]) { const p = places.parse(t); assert(!p || p.kind === "text", t); }
  assert.equal(places.is("설정"), false); assert.equal(places.is("window 3 front"), false);
});
test("what is started for an address carries only that address", async () => {
  const ran = [], run = (exe, args, o) => { ran.push([path.win32.basename(exe), args.join(" "), o]); return { once: (e, f) => e === "spawn" && f(), unref() {} }; };
  await places.open(at("모래시계"), run); await places.open(at("모래시계/src/run.js"), run); await places.open("console ipconfig /all", run);
  assert.deepEqual(ran.map((r) => r[0]), ["explorer.exe", "notepad.exe", "cmd.exe"]); assert.equal(ran[0][1], `"${at("모래시계")}"`); assert.match(ran[2][1], /\/k "ipconfig \/all""$/); assert.equal(ran[2][2].env.NoDefaultCurrentDirectoryInExePath, "1"); assert(ran.every((r) => r[2].shell === false));
  await assert.rejects(places.open(at("실행.bat").replace(".bat", ".exe"), run));
});
test("the model's words for it: strokes of a path are kept, a wrong address is told", () => {
  const d = parse('{"action":"look","text":"dir D:\\temp\\new","effect":"none","left":"x"}'); assert.equal(d.a, "look"); assert.equal(d.text, "dir D:\\temp\\new"); assert.equal(d.steps, undefined);
  assert.equal(parse('{"action":"look","text":"dir D:\\\\temp"}').text, "dir D:\\temp"); assert.equal(parse(JSON.stringify({ action: "open", text: at("모래시계"), effect: "none" })).steps[0].text, at("모래시계"));
  assert.equal(parse('{"action":"open","text":"명령 프롬프트","effect":"none"}').steps[0].text, "console"); assert.equal(code(() => parse(JSON.stringify({ action: "open", text: web(at("실행.bat")).replace("실행", "없음"), effect: "none" }))), "no_address"); assert.equal(code(() => parse('{"action":"look","text":"dir","effect":"send"}')), "entry");
});
test("what was read here is not typed into a page unless the person said so", () => {
  const p = (goal) => ({ looks: [{ asked: "type x", found: "customer list of the spring order, not for others" }], context: { goal } });
  assert.equal(local.leaks(p("왜 안 켜지는지 봐 줘"), "customer list of the spring order"), true); assert.equal(local.leaks(p("이거 게시판에 올려 줘"), "customer list of the spring order"), false); assert.equal(local.leaks(p("왜 안 켜지는지 봐 줘"), "ENOENT error node"), false);
});
test("an opened address is recognised by the window in front", () => {
  const p = (app, title, console) => ({ windows: [{ id: 1, app, title, console, box: [0, 0, 1000, 1000] }] });
  assert(windows.shows(p("explorer", "모래시계 - 파일 탐색기"), at("모래시계"))); assert(!windows.shows(p("chrome", "딴 것"), at("모래시계"))); assert(windows.shows(p("cmd", "x", true), "console")); assert(windows.shows(p("ApplicationFrameHost", "설정"), "ms-settings:sound"));
});
test("known by heart or read here is an answer, a search that was asked for is still done", () => {
  const say = (goal, more = {}) => finish.tooEarly({ context: { goal }, sent: [], items: [], actions: ["click", "wait"], pushes: 0, ...more }, { a: "result", text: "가상 환경은 프로젝트마다 따로 두는 공간입니다." });
  assert.notEqual(say("가상 환경이 뭔지 설명해 줘."), "only_top"); assert.equal(say("이 글 요약해 줘."), "only_top"); assert.equal(say("가상 환경에 대해 검색해서 알려 줘."), "only_read"); assert.notEqual(say("왜 안 켜지는지 알아봐 줘.", { looks: [{ asked: "a", found: "b" }] }), "only_read");
});
test("the facts about this PC name the person's own folders", () => assert.match(computer({ run: () => "", disks: ["C:\\"] }), /Own folders [A-Z]:\//));
