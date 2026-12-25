"use strict";
// What makes the assistant answer at once: the end of a sentence, words that are added right after it, and a
// screen that is read while somebody still speaks. No microphone, model or desktop.
const { test } = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const app = path.join(__dirname, "../keyboard0914/app");
const { Speech } = require(app + "/speech"), { finished } = require(app + "/complete"), Chat = require(app + "/chat-completions");
const block = (level) => { const b = Buffer.alloc(640); for (let i = 0; i < 640; i += 2) b.writeInt16LE((i / 2) % 2 ? level : -level, i); return b; };
const rest = (ms) => new Promise((o) => setTimeout(o, ms));
test("a whole sentence is told from words that go on", () => {
  for (const s of ["크롬 열어 줘", "크롬 열어 줘.", "제일 싼 자전거가 뭐고 한 시간에 얼마야?", "제일 싼 자전거가 얼마야", "다음 페이지 눌러", "이거 요약해 주세요", "내일 날씨 어때?", "거기에 뭐가 있어", "저장해", "그거 말고 옆에 있는 걸로 바꿔 줘요", "아까 그거 다시 할래", "메일 다 지웠다", "이거 맞죠", "파일이 없어", "유튜브로 들어가", "같이 해 보자", "여기로 갈까"])
    assert.equal(finished(s), true, s);
  for (const s of ["", "어", "음", "크롬 열고", "크롬을", "그리고", "크롬 열어서", "그 파일 이름이", "다음 페이지", "내가 어제 말한 거", "이게 안 되면", "주문을 하려는데", "비빔국수 두 그릇", "영어", "이미지", "숫자", "전기 자전거보다", "해야", "저장하고...", "열어 줘,", "chrome", "모두 다", "빨간 의자", "그러니까", "네 시까지", "동네"])
    assert.equal(finished(s), false, s);
});
// A speech reader that answers at once, or after the given time.
function talker(texts, { sentence = finished, wait = 0, took } = {}) {
  const log = [];
  let k = 0;
  const s = new Speech(() => log.push("start"), (audio, pending) => log.push(["submit", pending?.text, pending]), () => {}, 16000);
  s.useLocalTranscription(async () => { const t = texts[Math.min(k++, texts.length - 1)]; if (wait) await rest(wait); return t; }, (t) => log.push(["live", t]), () => false, () => {}, sentence);
  if (took) s.took = took;
  const say = async (level, times) => { for (let i = 0; i < times; i++) { s.push(block(level)); await null; await null; await null; await null; } };
  return { s, log, say, sent: () => log.filter((x) => x[0] === "submit") };
}
test("a finished sentence ends the request after a third of a second, anything else after the full pause", async () => {
  const a = talker(["크롬 열어 줘"]);
  await a.say(0, 20); await a.say(6000, 40); await a.say(0, 15); await rest(5);
  assert.equal(a.sent().length, 0);
  await a.say(0, 3); await rest(5); await a.say(0, 1);
  assert.equal(a.sent().length, 1);
  assert.equal(a.sent()[0][1], "크롬 열어 줘");
  const b = talker(["크롬 열고"]);
  await b.say(0, 20); await b.say(6000, 40); await b.say(0, 57); await rest(5);
  assert.equal(b.sent().length, 0);
  await b.say(0, 5);
  assert.equal(b.sent().length, 1);
});
test("a gap in the middle of a word does not end the reading along on a quick computer", async () => {
  const quick = talker(["크롬"], { took: 170, wait: 8 }), slow = talker(["크롬"], { took: 700, wait: 8 });
  for (const t of [quick, slow]) { await t.say(0, 20); for (let i = 0; i < 9; i++) { await t.say(6000, 4); await t.say(0, 1); } await rest(25); }
  assert(quick.log.some((x) => x[0] === "live"));
  assert(!slow.log.some((x) => x[0] === "live"));
});
function chat(over = {}) {
  const asked = [], told = [];
  const c = new Chat("", { tr: (t) => t, preferences: "", status: () => {}, cancel: () => {}, prepare: () => {}, arm: () => {}, done: (t) => told.push(t), error: (t) => told.push(["error", t]), partial: () => {}, workflow: () => undefined, frame: async () => "data:image/jpeg;base64,AAAA", zoom: async () => ({}), act: async () => "", alone: (t) => t === "그만", ...over }, async (_url, o) => { asked.push(JSON.parse(o.body)); return new Promise((_, no) => o.signal.addEventListener("abort", () => no(o.signal.reason))); });
  c.speech.useLocalTranscription(async () => "", () => {}, () => false);
  const heard = (text, from, to) => c.ask(null, "data:audio/wav;base64,AAAA", { controller: new AbortController(), text, result: Promise.resolve(text), settled: true, span: { from, to } });
  const goal = (b) => b.messages.at(-1).content[0].text;
  return { c, asked, told, heard, goal };
}
test("what is added right after a request belongs to it", async () => {
  const t = chat();
  void t.heard("크롬 열어 줘.", 0, 1000); await rest(20);
  t.c.interrupt();
  void t.heard("그리고 유튜브 들어가 줘", 1700, 2900); await rest(20);
  assert.equal(t.goal(t.asked[1]), "크롬 열어 줘. 그리고 유튜브 들어가 줘");
  // The first half is no request of its own any more.
  assert(!JSON.stringify(t.asked[1].messages).includes("interrupted this before"));
  t.c.interrupt();
  void t.heard("소리는 꺼 줘", 3400, 4100); await rest(20);
  assert.equal(t.goal(t.asked[2]), "크롬 열어 줘. 그리고 유튜브 들어가 줘 소리는 꺼 줘");
  t.c.interrupt();
});
test("later words, and words that mean something of their own, stay a request of their own", async () => {
  const late = chat();
  void late.heard("크롬 열어 줘.", 0, 1000); await rest(20); late.c.interrupt();
  void late.heard("메모장도 열어 줘", 3600, 4900); await rest(20);
  assert.equal(late.goal(late.asked[1]), "메모장도 열어 줘");
  assert(JSON.stringify(late.asked[1].messages).includes("interrupted this before"));
  late.c.interrupt();
  const stop = chat();
  void stop.heard("크롬 열어 줘.", 0, 1000); await rest(20); stop.c.interrupt();
  void stop.heard("그만", 1500, 1900); await rest(20);
  assert.equal(stop.goal(stop.asked[1]), "그만");
  stop.c.interrupt();
});
test("the bar is left out of the picture from the first look on, and what is read early is the sharp picture", () => {
  const main = fs.readFileSync(app + "/main.js", "utf8");
  assert.match(main, /veil\(\);\s+await gone\(\);\s+if \(token !== epoch \|\| !speaking\) return;\s+await askTyping\(\);\s+const frame = await media\("frame", \{ early: true, area: workPlace\(\) \}\);\s+if \(frame === early\) return;\s+early = camera\.told = frame;\s+glimpse\(frame, true, await sharper\(frame\)\);/);
  assert.match(main, /phase = \{ asked: true, area: workPlace\(\) \};/);
  assert.match(main, /veil\(\);\s+await gone\(\);\s+\} else \{\s+bare\(\);\s+prepare\(\);/);
  assert.match(main, /sentence: \(text\) => readsHere\(\) && finished\(text\),/);
});
test("what only blinks or ticks beside the work is still the same screen, everything else is not", () => {
  const { sameScreen, Glimpse } = require(app + "/screen-sample"), w = 640, h = 360, work = { x: 0, y: 0, w, h: 320 };
  const plain = new Uint32Array(w * h).fill(0xffffffff);
  const put = (x, y, cw, ch, c = 0xff202020) => { const b = plain.slice(); for (let j = y; j < y + ch; j++) for (let i = x; i < x + cw; i++) b[j * w + i] = c; return b; };
  for (const [name, b] of Object.entries({ nothing: plain.slice(), caret: put(200, 100, 2, 22), line: put(0, 60, w, 1), clock: put(600, 330, 30, 10), faint: put(50, 50, 200, 100, 0xfff8f8f8) })) assert.equal(sameScreen(plain, b, w, work), true, name);
  for (const [name, b] of Object.entries({ tick: put(200, 100, 9, 8), radio: put(200, 100, 5, 5), letter: put(200, 100, 7, 12), pointer: put(300, 200, 11, 17), shade: put(50, 50, 200, 100, 0xffe0e0e0) })) assert.equal(sameScreen(plain, b, w, work), false, name);
  // No small mark is overlooked because of where it stands.
  for (let x = 90; x < 124; x++) for (let y = 90; y < 124; y += 3) assert.equal(sameScreen(plain, put(x, y, 4, 4), w, work), false, x + "," + y);
  assert.equal(sameScreen(plain, new Uint32Array(9), w, work), false);
  // The same picture again as long as the screen is the same, then a new one.
  const page = (pixels) => ({ width: w, height: h, getContext: () => ({ getImageData: () => ({ data: { buffer: pixels.slice().buffer } }) }) });
  const g = new Glimpse(), area = { x: 0, y: 0, w: 1, h: 320 / 360 };
  assert.equal(g.again(page(plain), area), ""); g.keep("first");
  assert.equal(g.again(page(put(200, 100, 2, 22)), area), "first");
  assert.equal(g.again(page(put(200, 100, 9, 9)), area), ""); g.keep("second");
  assert.equal(g.again(page(put(200, 100, 9, 9)), area), "second");
  g.clear();
  assert.equal(g.again(page(put(200, 100, 9, 9)), area), "");
});
test("a click on the name itself does not wait for the notes, a button that stands in every row does", () => {
  const { aim } = require("../core/aim.cjs"), word = (v, x, y) => ({ v, x, y, w: 14 * v.length, h: 20, words: [] });
  const go = (items, s) => aim({ items, hasty: true, context: {} }, { action: "click", effect: "none", ...s }, "click");
  // The menu above and the list below both lead there.
  const page = [word("강바람 자전거", 70, 45), word("자전거", 121, 45), word("빌리기", 162, 45), word("자전거", 171, 260), word("빌리기", 171, 288)];
  assert.doesNotThrow(() => go(page, { label: "자전거", x: 171, y: 260 }));
  assert.doesNotThrow(() => go(page, { label: "자전거", x: 121, y: 45 }));
  // The notes still tell which row is meant.
  const rows = [word("1월 보고서", 100, 200), word("보기", 500, 200), word("2월 보고서", 100, 240), word("보기", 500, 240)];
  assert.throws(() => go(rows, { label: "보기", x: 500, y: 240 }), /unfinished/);
  // Cards beside each other are no different.
  const cards = [word("빨강", 100, 200), word("담기", 100, 260), word("파랑", 300, 200), word("담기", 300, 260)];
  assert.throws(() => go(cards, { label: "담기", x: 300, y: 260 }), /unfinished/);
});
test("only a word that sounds alike is offered as the one that was meant", () => {
  const { misheard } = require("../core/names.cjs"), maybe = (g, l, n = []) => misheard(g, n, l).map((h) => h.maybe);
  assert.deepEqual(maybe("제일 산 자전거가 뭐고 한 시간에 얼마야", ["짐 자전거 6,000원", "세발자전거"]), []);
  assert.deepEqual(maybe("산 자전거 빌려 줘", ["싼 자전거"]), ["싼 자전거"]);
  assert.deepEqual(maybe("중간 소리 안내 찾아 줘", ["층간 소리 안내"]), ["층간 소리 안내"]);
  assert.deepEqual(maybe("방 만들기 수업", ["빵 만들기 수업"]), ["빵 만들기 수업"]);
  // A known name may be further away.
  assert.deepEqual(maybe("멀리 팩토리 열어 줘", [], ["머리팩토리"]), ["머리팩토리"]);
});
