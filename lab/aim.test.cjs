"use strict";
// Points beside small text, on lines as local reading reports them.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { aim, places, fold } = require("../core/aim.cjs");
const { placements } = require("../core/read.cjs");
const line = (v, x, y, w, h, ...words) => ({
  v, x, y, w, h,
  words: words.map(([l, width], i) => ({ v: v.split(" ")[i], l, w: width })),
});
// Tabs far apart that were read as one line, as search pages have them.
const tabs = line("전체 이미지 뉴스 동영상 쇼핑", 260, 120, 320, 12, [100, 24], [160, 36], [230, 24], [290, 36], [396, 24]);
const page = {
  items: [
    tabs,
    line("Mistral Small 4 공개", 300, 300, 180, 14, [210, 60], [275, 45], [325, 8], [340, 50]),
    line("볼륨 고르게", 250, 310, 90, 14, [205, 35], [250, 45]),
    line("자동 재생", 250, 215, 80, 14, [210, 35], [255, 35]),
    line("켜짐", 800, 215, 30, 12, [785, 30]),
    line("꺼짐", 800, 310, 30, 12, [785, 30]),
    line("자세히", 700, 500, 30, 12, [685, 30]),
    line("자세히", 700, 530, 30, 12, [685, 30]),
  ],
  context: { untrustedButtonRows: [["자동 재생", "켜짐", 800, 215], ["볼륨 고르게", "꺼짐", 800, 310]] },
};
const at = (label, x, y, action = "click") => aim(page, { label, x, y }, action);
test("a point a few pixels beside small text goes onto the named words", () => {
  assert.deepEqual(at("동영상 탭", 312, 132), { x: 308, y: 120 });
  assert.deepEqual(at("Mistral Small 4 공개", 310, 318), { x: 300, y: 300 });
  // On a neighbouring word of the same line.
  assert.deepEqual(at("동영상", 242, 121), { x: 308, y: 120 });
});
test("the right row is found when the point fell into the row below", () => {
  assert.deepEqual(at("자동 재생 켜짐 버튼", 800, 310), { x: 800, y: 215 });
  assert.equal(at("볼륨 고르게 꺼짐", 802, 312), null);
});
test("a point that already fits, an icon, a text box and unread words stay as chosen", () => {
  assert.equal(at("이미지", 178, 120), null);
  assert.equal(at("설정 아이콘", 900, 60), null);
  assert.equal(at("검색", 200, 120, "fill"), null);
  assert.equal(at("전혀 다른 말", 300, 300), null);
  // Far from the only match, on an empty place: it can be a picture button.
  assert.equal(at("뉴스", 900, 700), null);
  assert.equal(aim({ items: [] }, { label: "뉴스", x: 1, y: 1 }, "click"), null);
});
test("other words under the point and the named ones far away: ask, do not guess", () => {
  assert.match(at("뉴스", 700, 500).off, /"자세히"\. "뉴스" was read at x 242, y 120/);
});
test("two equal candidates are not decided by a small difference", () => {
  assert.equal(at("자세히", 640, 515), null);
  assert.deepEqual(at("자세히", 700, 508), { x: 700, y: 500 });
});
test("one misread letter still counts, another title does not", () => {
  assert.deepEqual(aim({ items: [line("공식 배포 안네", 300, 400, 100, 12, [250, 30], [285, 30], [320, 30])] }, { label: "공식 배포 안내", x: 300, y: 411 }, "click"), { x: 300, y: 400 });
  assert.equal(aim({ items: [line("지난 회의 기록", 300, 400, 100, 12, [250, 30], [285, 30], [320, 30])] }, { label: "공식 배포 안내", x: 300, y: 411 }, "click"), null);
});
test("word places come from the reader, broken ones are ignored", () => {
  const r = placements("93 53 55 31 0 길 찾기\t1:657:148,2:884:319\n200 60 94 20 0 Release notes\tx", true);
  assert.deepEqual(r.items[0].words, [{ v: "길", l: 65.7, w: 14.8 }, { v: "찾기", l: 88.4, w: 31.9 }]);
  assert.deepEqual(r.items[1].words, []);
  assert.equal(r.items[1].v, "Release notes");
});
test("the words of a row and its control lead to the right row of a table", () => {
  const items = [1, 2, 3].flatMap((n) => [
    line("월간 보고서 " + n, 200, 200 + n * 27, 120, 12, [140, 40], [185, 50], [240, 8]),
    line("내려받기 자세히 비교", 720, 200 + n * 27, 120, 12, [660, 40], [712, 28], [752, 20]),
  ]);
  const go = (label, x, y) => aim({ items, context: {} }, { label, x, y }, "click");
  assert.deepEqual(go("월간 보고서 2 자세히", 735, 285), { x: 726, y: 254 });
  assert.deepEqual(go("월간 보고서 3 비교 링크", 760, 230), { x: 762, y: 281 });
  assert.equal(go("월간 보고서 1 자세히", 726, 227), null);
  // The row is not named, so the nearest of three equal ones is as before.
  assert.equal(go("자세히", 726, 227), null);
  assert.equal(go("연간 계획 자세히", 726, 300), null);
});
test("the same switch in every row: the named row, or the one the note is about, decides", () => {
  const items = ["알림 소리", "자동 재생", "볼륨 고르게", "움직임 줄이기"].flatMap((v, i) => [
    line(v, 220, 168 + i * 48, 80, 14, [180, 35], [225, 35]),
    line("켜짐", 739, 168 + i * 48, 26, 12, [726, 26]),
  ]);
  const go = (more, x, y) => aim({ items, context: {} }, { label: "켜짐", x, y, ...more }, "click");
  assert.deepEqual(go({ row: "자동 재생" }, 739, 264), { x: 739, y: 216 });
  assert.deepEqual(go({ note: "자동 재생 끄기" }, 739, 264), { x: 739, y: 216 });
  assert.equal(go({ row: "자동 재생" }, 739, 217), null);
  // Two rows in the note, or none, say nothing about this press.
  assert.equal(go({ note: "알림 소리 확인, 다음은 자동 재생" }, 739, 264), null);
  assert.equal(go({}, 739, 264), null);
  // Only the note, and far away: keep the point.
  assert.equal(go({ note: "알림 소리 끄기" }, 300, 700), null);
});
// Exactly what the local reader gave for a settings page at the size the model gets.
const misread = [["고음질 재생", "꺼짐|"], ["자동 재생", "켜침"], ["이어 듣기", "켜장"], ["올•름 고르게", "켜장"]].flatMap(([v, on], i) => [
  line(v, 190, [168, 215, 263, 310][i], 38, 14, [171.3, 38]),
  line(on, 739, [168, 215, 263, 310][i], 15, 14, [731.9, 15]),
]);
test("a switch in the named row is found although its two syllables were misread", () => {
  const go = (more, x, y) => aim({ items: misread, context: {} }, { label: "켜짐", x, y, ...more }, "click");
  assert.deepEqual(go({ row: "자동 재생" }, 739, 310), { x: 739, y: 215 });
  assert.equal(go({ row: "자동 재생" }, 739, 216), null);
  // Read too differently to be sure, or really the other state: look again.
  assert.match(go({ row: "이어 듣기" }, 739, 310).off, /올•름 고르게.*이어 듣기" was read at y 263/);
  assert.match(go({ row: "고음질 재생" }, 739, 215).off, /자동 재생.*고음질 재생" was read at y 168/);
  // Another kind of thing above the point, as in cards, is no reason to doubt.
  const card = [line("3월 보고서", 300, 200, 60, 14, [270, 60]), line("2026-03-02", 739, 200, 50, 14, [714, 50]), line("멸기", 739, 260, 20, 14, [729, 20])];
  assert.equal(aim({ items: card, context: {} }, { label: "열기", row: "3월 보고서", x: 739, y: 260 }, "click"), null);
});
test("a different number is never taken for a misreading", () => {
  const items = [line("8월 보고서", 300, 200, 60, 14, [270, 60])];
  assert.deepEqual(places({ items }, fold("3월 보고서")), []);
});
test("a point in another row than the named one is asked about, also when the switch there could not be read", () => {
  const items = [line("알림 소리", 250, 264, 80, 14, [210, 35], [255, 35]), line("방해 금지 시간", 260, 357, 100, 14, [210, 30], [245, 30], [280, 30]), line("꺼짐", 739, 357, 30, 12, [724, 30])];
  const go = (x, y) => aim({ items, context: {} }, { label: "켜짐", row: "알림 소리", x, y }, "click");
  assert.match(go(739, 357).off, /방해 금지 시간.*알림 소리" was read at y 264/);
  assert.equal(go(739, 264), null);
});

test("a right point stays where it is, whatever else holds the same or similar words", () => {
  const line = (v, x, y, w = 8 * v.length) => ({ v, x, y, w, h: 13, words: v.split(" ").map((q, i, all) => ({ v: q, l: x - w / 2 + (w / all.length) * i, w: w / all.length - 3 })) });
  const go = (items, s) => aim({ items, context: {} }, { action: "click", ...s }, "click");
  const page = [line("사용기", 249, 31), line("번개 2.0 한 달 사용기", 235, 199, 150), line("자주 묻는 질문 사용기", 182, 155, 120)];
  // The model often gives a link as its own row.
  assert.equal(go(page, { label: "사용기", row: "사용기", x: 249, y: 31 }), null);
  assert.equal(go(page, { label: "사용기", x: 252, y: 33 }), null);
  // The row at the point was not read. The next one is another day, not a misreading.
  const days = [line("월요일 모임", 192, 199), line("•요", 160, 235, 14), line("금요일 모임", 192, 271)];
  assert.equal(go(days, { label: "수요일 모임", row: "수요일 모임", x: 192, y: 235 }), null);
  // Almost the named words at the point, in a named row that was not read.
  const rows = [line("켜침", 739, 251, 24), line("켜짐", 739, 298, 24)];
  assert.equal(go(rows, { label: "켜짐", row: "잎 닦기", x: 740, y: 251 }), null);
  // A real slip into the row below still goes back to the words.
  assert.deepEqual(go([line("월요일 모임", 192, 199), line("수요일 모임", 192, 235)], { label: "수요일 모임", x: 192, y: 205 }), { x: 192, y: 235 });
});
test("a name of one letter that was not read is found by where its column starts", () => {
  const list = [line("예약하기", 175, 194, 28, 12), line("내 예약", 173, 229, 24, 12), line("자주 묻는 말", 181, 300, 41, 12), line("보험 안 되는 것", 684, 265, 48, 12), line("값", 195, 31, 7, 12)];
  const on = (items, label, x, y) => aim({ items, sent: [], context: {} }, { label, x, y }, "click");
  const to = on(list, "값", 175, 265);
  assert.ok(to && to.x >= 161 && to.x <= 168 && to.y === 265, JSON.stringify(to));
  // On it already, a longer name, words under the point, or no column: as chosen.
  assert.equal(on(list, "값", 164, 265), null);
  assert.equal(on(list, "요금표", 175, 265), null);
  assert.equal(on([...list, line("값", 164, 265, 7, 12)], "값", 164, 265), null);
  assert.equal(on(list.slice(0, 1), "값", 175, 265), null);
  assert.equal(on(list, "+", 175, 265), null);
  assert.equal(on(list, "값", 420, 265), null);
});
test("the sign that turns a calendar is looked for level with the name of the month", () => {
  const it = (v, x, y, w = 5) => ({ v, x, y, w, h: 12 }), cols = [282, 309, 337, 364, 392, 419, 447], items = [it("날짜를 고르세요", 300, 165, 60), it("2027년 1월", 364, 209, 39), ..."일월화수목금토".split("").map((v, i) => it(v, cols[i], 241))];
  for (let d = 1; d <= 31; d++) items.push(it(String(d), cols[(d + 4) % 7], 271 + 35 * Math.floor((d + 4) / 7)));
  const at = (label, x, y, more = {}) => require("../core/aim.cjs").aim({ items, sent: [], marks: [], ...more }, { label, x, y }, "click");
  assert.deepEqual(at("다음 달", 458, 190), { x: 447, y: 209 }); assert.deepEqual(at("이전 달", 270, 225), { x: 282, y: 209 }); assert.deepEqual(at("다음 달", 420, 190), { x: 420 + (Math.abs(447 - 420) <= 33 ? 27 : 0), y: 209 });
  assert.equal(at("다음 달", 447, 208), null); assert.equal(at("다음 달", 300, 165), null); assert.equal(at("다음 달", 447, 500), null);
  assert.equal(at("다음 달", 458, 190, { sent: [{ action: "click", label: "다음 달", x: 447, y: 209, feedbackInfo: { visible: "none" } }] }), null);
  assert.equal(at("다음 달", 458, 190, { items: [...items, it("다음 달", 480, 212, 30)] })?.x !== 447, true);
});
test("a name of three syllables with one sound misread is found on its own line", () => {
  const items = [["어느 목록에 넣을까요?", 197, 152, 74], ["운돔할 때", 176, 194, 31], ["설거지할 때", 180, 264, 38], ["작잘때", 173, 229, 25], ["월요일", 173, 300, 25]].map(([v, x, y, w]) => ({ v, x, y, w, h: 14 }));
  const at = (label, x, y) => require("../core/aim.cjs").aim({ items, sent: [], marks: [] }, { label, x, y }, "click");
  assert.deepEqual(at("잠잘 때", 195, 230), { x: 173, y: 229 }); assert.equal(at("잠잘 때", 195, 262), null); assert.equal(at("수요일", 195, 300), null); assert.equal(at("잠잘 때", 260, 230), null);
});
test("Chinese letters among Korean ones are a misreading, the rest of the name tells which button it is", () => {
  const items = [["담아 두기", 156, 31, 32], ["맞충 케이크", 212, 31, 41], ["알림", 258, 31, 16], ["담아 두기", 176, 229, 30], ["昌卜죽 케이크", 180, 265, 40], ["漢字 케이스", 180, 300, 40]].map(([v, x, y, w]) => ({ v, x, y, w, h: 14 }));
  const at = (label, x, y) => require("../core/aim.cjs").aim({ items, sent: [], marks: [] }, { label, x, y }, "click");
  assert.deepEqual(at("맞춤 케이크", 200, 230), { x: 180, y: 265 }); assert.deepEqual(at("맞춤 케이크", 200, 240), { x: 180, y: 265 }); assert.equal(at("맞춤 케이크", 212, 31), null);
  assert.equal(at("담아 두기", 176, 229), null); assert.equal(at("맞춤 쿠키", 200, 240), null);
});
