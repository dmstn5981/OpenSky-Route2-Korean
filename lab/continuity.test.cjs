"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const root = "../core/";
const { parse, deliver } = require(root + "decision.cjs");
const { addObservation, feedbackInfo } = require(root + "observations.cjs");
const { refuse } = require(root + "progress.cjs");
const observed =
  "도구 구성\n달력\n추가 기능 3개\n보기 선택\n날짜 줄\n항목 목록\n변경 적용";
const request = (x = 710, y = 350, label = "상태 바꾸기", action = "click") =>
  parse(JSON.stringify({ action, label, x, y, effect: "none" }));
function picture(
  sent = [],
  f = "a",
  words = observed,
  label = "포함",
  title = "날짜 줄",
) {
  const p = {
    context: { goal: "도구 표시 중 날짜와 시간을 추가하고 저장 전에 멈춰 줘." },
    sent,
    ids: [],
    frame: f,
    actions: ["click", "wait", "double_click"],
    readOnly: false,
  };
  addObservation(p, {
    words,
    focus: words,
    targets: [
      [label, 710, 350],
      ["포함", 710, 540],
      ["완료", 710, 730],
    ],
    rows: [
      [title, label, 710, 350],
      ["시간 줄", "포함", 710, 540],
    ],
  });
  return p;
}
const click = (p, d = request()) => {
  let saved;
  deliver(p, d, (_, rec) => {
    saved = rec;
  });
  return {
    ...saved.summary,
    control: saved.control,
    frame: saved.frame,
    words: saved.words,
    feedbackInfo: feedbackInfo("Executed. The screen changed."),
  };
};
test("a changed control is not a new page, even if the action label flips", () => {
  const first = click(picture());
  const b = picture([first], "b", observed + "\n항목 한 개 선택", "해제");
  for (const next of [
    request(710, 352, "해제"),
    request(711, 350, "다른 이름", "double_click"),
  ]) {
    assert(refuse(b, next));
    assert.throws(
      () => deliver(b, next, () => assert.fail("unapproved duplicate")),
      (e) => e.code === "pressed",
    );
  }
  assert.equal(refuse(b, request(710, 540, "다른 항목")), "");
  assert.match(JSON.stringify(b.context.untrustedChangedControls), /날짜 줄/);
  assert.doesNotMatch(
    JSON.stringify(b.context.untrustedChangedControls),
    /710|350/,
  );
});
test("wait cannot authorize reversing a toggle and toggling two controls must preserve both choices", () => {
  const a = click(picture());
  const second = click(
    picture([a], "b", observed, "해제"),
    request(710, 540, "시간 줄"),
  );
  const hold = {
    action: "wait",
    frame: "c",
    words: a.words,
    effect: "none",
    feedbackInfo: feedbackInfo("Waited"),
  };
  const after = picture([a, second, hold], "d", observed, "해제");
  assert(refuse(after, request(705, 347, "상태 원래대로")));
  assert(refuse(after, request(710, 540, "위젯 제거")));
  assert.equal(refuse(after, request(710, 730, "완료")), "");
});
test("changing to another document can reuse the position after a proven navigation", () => {
  const pre = click(picture());
  const after = picture(
    [pre],
    "b",
    "다음 문서\n금요일 회의\n기록 9개\n발표 자료\n개요\n도표",
    "읽기",
    "주간 회의",
  );
  assert.equal(refuse(after, request(710, 350, "표 열기")), "");
  assert(!after.context.untrustedChangedControls);
});
test("changed title on a new view blocks propagation of past control metadata", () => {
  const pre = click(picture());
  const after = picture(
    [pre],
    "b",
    observed.replace("도구 구성", "쪽지 보기"),
    "시작",
    "파란 메모",
  );
  assert(!after.context.untrustedChangedControls);
});
test("do not convert ambiguity or unchanged frame to evidence that the click happened", () => {
  const pre = click(picture());
  pre.feedbackInfo = feedbackInfo("No visible change near the click.");
  assert(
    !picture([pre], "a", observed, "해제").context.untrustedChangedControls,
  );
  assert(
    !picture([pre], "b", observed, "해제").context.untrustedChangedControls,
  );
});
